import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { sendBugReportEmail } from '../lib/mailer.js';

const VALID_CATEGORIES = ['bug', 'feature', 'performance', 'other'];
const VALID_SEVERITIES = ['low', 'medium', 'high', 'critical'];

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;
const MAX_PAGE_URL = 1000;
const MAX_USER_AGENT = 500;

// Image limits: 4 MB raw binary (~5.4 MB after base64).
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_BASE64_LEN = 6 * 1024 * 1024;
const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;

function trimOrNull(value, max) {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, max);
}

function validatePageUrl(raw) {
  const trimmed = trimOrNull(raw, MAX_PAGE_URL);
  if (!trimmed) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HttpError(400, 'pageUrl must be a valid http(s) URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(400, 'pageUrl must use http or https.');
  }
  return parsed.toString().slice(0, MAX_PAGE_URL);
}

function hasValidImageMagic(buf, ext) {
  if (!buf || buf.length < 12) return false;
  if (ext === '.png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (ext === '.webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function validateImageAttachment(rawImage) {
  if (!rawImage || typeof rawImage !== 'object' || !rawImage.base64) return null;

  let b64 = String(rawImage.base64).trim();
  if (b64.startsWith('data:')) {
    const comma = b64.indexOf(',');
    if (comma === -1) throw new HttpError(400, 'Invalid screenshot data.');
    const meta = b64.slice(5, comma).toLowerCase();
    if (!/^image\/(png|jpeg|jpg|gif|webp);base64$/.test(meta)) {
      throw new HttpError(400, 'Unsupported screenshot format.');
    }
    b64 = b64.slice(comma + 1);
  }

  if (b64.length > MAX_IMAGE_BASE64_LEN) {
    throw new HttpError(400, 'Screenshot too large. Please keep it under 4 MB.');
  }

  const compact = b64.replace(/\s+/g, '');
  if (!compact || compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    throw new HttpError(400, 'Invalid base64 screenshot payload.');
  }

  const buf = Buffer.from(compact, 'base64');
  if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
    throw new HttpError(400, 'Screenshot must be between 1 byte and 4 MB.');
  }

  const name = String(rawImage.name || 'screenshot.png').slice(0, 120);
  if (!/^[a-z0-9_\-. ]+$/i.test(name)) {
    throw new HttpError(400, 'Invalid screenshot filename.');
  }
  const extMatch = name.match(ALLOWED_IMAGE_EXT);
  if (!extMatch) {
    throw new HttpError(400, 'Screenshot must be PNG, JPEG, GIF, or WebP.');
  }

  const ext = extMatch[0].toLowerCase();
  if (!hasValidImageMagic(buf, ext)) {
    throw new HttpError(400, 'Screenshot contents do not match an allowed image format.');
  }

  return { base64: compact, name };
}

function serialize(report) {
  return {
    id: report.id,
    userId: report.userId,
    title: report.title,
    description: report.description,
    category: report.category,
    severity: report.severity,
    status: report.status,
    pageUrl: report.pageUrl,
    userAgent: report.userAgent,
    adminNote: report.adminNote,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  };
}

export async function createReport(userId, payload, req) {
  const raw = payload || {};

  const title = String(raw.title || '').trim();
  const description = String(raw.description || '').trim();

  if (title.length < 3) {
    throw new HttpError(400, 'Title must be at least 3 characters.');
  }
  if (title.length > MAX_TITLE) {
    throw new HttpError(400, `Title must be ${MAX_TITLE} characters or fewer.`);
  }
  if (description.length < 10) {
    throw new HttpError(400, 'Description must be at least 10 characters.');
  }
  if (description.length > MAX_DESCRIPTION) {
    throw new HttpError(400, `Description must be ${MAX_DESCRIPTION} characters or fewer.`);
  }

  let category = String(raw.category || 'bug').trim().toLowerCase();
  if (!VALID_CATEGORIES.includes(category)) category = 'bug';

  let severity = String(raw.severity || 'medium').trim().toLowerCase();
  if (!VALID_SEVERITIES.includes(severity)) severity = 'medium';

  const pageUrl = validatePageUrl(raw.pageUrl);

  const userAgent =
    trimOrNull(req?.headers?.['user-agent'], MAX_USER_AGENT) ||
    trimOrNull(raw.userAgent, MAX_USER_AGENT);

  // Optional image — validated (extension + base64 + magic bytes) and NEVER persisted.
  const image = validateImageAttachment(raw.image);

  const report = await prisma.bugReport.create({
    data: {
      userId,
      title,
      description,
      category,
      severity,
      status: 'open',
      pageUrl,
      userAgent,
    },
  });

  // Fetch the user for the email envelope
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, firstName: true, lastName: true, role: true },
  });

  // Fire-and-forget the email. Persist the report regardless of email outcome.
  sendBugReportEmail({
    user,
    report,
    image,
    pageUrl,
    userAgent,
  }).catch((err) => {
    console.error('[bug-report] email failed:', err?.message || err);
  });

  return serialize(report);
}