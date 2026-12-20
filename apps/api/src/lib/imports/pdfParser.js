// ============================================================================
// Pure-JS PDF Statement Parser (Zero Paid OCR / Zero External APIs)
// Validates %PDF- magic header, extracts spatial coordinates via pdfjs-dist,
// reconstructs tabular trade lines, and normalizes rows for journal preview.
// ============================================================================

import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { HttpError } from '../../middleware/error.js';

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export function decodeAndValidatePdfBase64(base64Data) {
  const raw = String(base64Data || '').trim();
  const stripped = raw.replace(/^data:application\/pdf;base64,/i, '');
  if (!stripped) {
    throw new HttpError(400, 'Uploaded PDF payload is empty.');
  }

  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length < 8) {
    throw new HttpError(400, 'File is too small to be a valid PDF document.');
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw new HttpError(413, 'PDF statement exceeds the 10MB file size limit.');
  }

  // Strict %PDF- magic header verification on first 5 bytes
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new HttpError(400, 'Invalid PDF file: missing %PDF- header signature.');
  }

  return new Uint8Array(buffer);
}

function parseAccountingNumber(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$,\s]/g, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

function normalizeDateToken(token) {
  const s = String(token || '').trim();
  let m = s.match(/^(\d{4})[-./](\d{2})[-./](\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const mm = m[1].padStart(2, '0');
    const dd = m[2].padStart(2, '0');
    return `${m[3]}-${mm}-${dd}`;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})$/);
  if (m) {
    const mm = m[1].padStart(2, '0');
    const dd = m[2].padStart(2, '0');
    return `20${m[3]}-${mm}-${dd}`;
  }
  return null;
}

function normalizeTimeToken(token) {
  const m = String(token || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

export function detectStatementFormat(fullText) {
  const lower = String(fullText || '').toLowerCase();
  if (lower.includes('interactive brokers') || lower.includes('activity statement') || lower.includes('flex query')) {
    return 'ibkr';
  }
  if (lower.includes('charles schwab') || lower.includes('thinkorswim') || lower.includes('schwab one')) {
    return 'schwab';
  }
  if (lower.includes('tradovate') || lower.includes('topstep') || lower.includes('apex trader')) {
    return 'tradovate_performance';
  }
  if (lower.includes('metatrader') || lower.includes('ftmo') || lower.includes('trade history report')) {
    return 'mt5_statement';
  }
  return 'generic';
}

function parseOptionContractToken(line) {
  // Match common option descriptors: e.g. "SPY 2026-12-18 600 C" or "NVDA 12/18/26 140.00 CALL"
  const m = line.match(
    /\b([A-Z]{1,6})\s+(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\s+(\d+(?:\.\d+)?)\s*(C|P|CALL|PUT)\b/i
  );
  if (!m) return null;
  const expiration = normalizeDateToken(m[2]) || m[2];
  const strike = Number(m[3]);
  const optionType = m[4].toUpperCase().startsWith('P') ? 'put' : 'call';
  if (!Number.isFinite(strike) || strike <= 0) return null;
  return {
    underlying: m[1].toUpperCase(),
    expiration,
    strike,
    optionType,
  };
}

function looksLikeHeaderOrFooter(line) {
  const l = line.toLowerCase();
  return (
    l.startsWith('page ') ||
    l.includes('account summary') ||
    l.includes('symbol qty') ||
    l.includes('entry price') ||
    l.includes('total realized') ||
    l.includes('net liquidity') ||
    l.includes('statement period')
  );
}

export function parseStatementLines(lines, fileName = 'statement.pdf') {
  const fullText = lines.join('\n');
  const formatDetected = detectStatementFormat(fullText);
  const trades = [];
  const warnings = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = String(lines[idx] || '').trim();
    if (!rawLine || rawLine.length < 12 || looksLikeHeaderOrFooter(rawLine)) continue;

    // Extract date(s) & time(s)
    const dateMatches = rawLine.match(/\b(?:\d{4}[-./]\d{2}[-./]\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/g) || [];
    const timeMatches = rawLine.match(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g) || [];
    const date = dateMatches.length > 0 ? normalizeDateToken(dateMatches[0]) : null;
    if (!date) continue;

    const optionInfo = parseOptionContractToken(rawLine);

    // Direction detection
    let direction = null;
    if (/\b(SHORT|SELL|SLD|STC|STO)\b/i.test(rawLine)) direction = 'Short';
    else if (/\b(LONG|BUY|BOT|BTO|BTC)\b/i.test(rawLine)) direction = 'Long';

    // Symbol token detection
    let symbol = optionInfo?.underlying || '';
    if (!symbol) {
      const tokens = rawLine
        .replace(/[,|$]/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
      for (const tok of tokens) {
        const clean = tok.toUpperCase();
        if (
          /^[A-Z]{2,10}[0-9]{0,2}$/.test(clean) &&
          !['LONG', 'SHORT', 'BUY', 'SELL', 'BOT', 'SLD', 'USD', 'EUR', 'GBP', 'CALL', 'PUT', 'OPEN', 'CLOSE', 'CLOSED'].includes(clean)
        ) {
          symbol = clean;
          break;
        }
      }
    }
    if (!symbol) continue;

    // Extract all numeric values (skipping dates/times)
    const strippedLine = rawLine
      .replace(/\b(?:\d{4}[-./]\d{2}[-./]\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ');

    const numTokens = strippedLine.match(/(?:\([+-]?\$?\d[\d,]*(?:\.\d+)?\)|[+-]?\$?\d[\d,]*(?:\.\d+)?)/g) || [];
    const nums = numTokens.map(parseAccountingNumber).filter((n) => n !== null);
    if (nums.length < 2) continue;

    // Heuristic column mapping when broker statement includes qty, entry, exit, [comm], pnl
    let quantity = 1;
    let entryPrice;
    let exitPrice = null;
    let commission = 0;
    let pnl;

    if (nums.length >= 5) {
      quantity = Math.abs(nums[0]) || 1;
      entryPrice = nums[1];
      exitPrice = nums[2];
      commission = Math.abs(nums[nums.length - 2]);
      pnl = nums[nums.length - 1];
    } else if (nums.length === 4) {
      quantity = Math.abs(nums[0]) || 1;
      entryPrice = nums[1];
      exitPrice = nums[2];
      pnl = nums[3];
    } else if (nums.length === 3) {
      quantity = Math.abs(nums[0]) || 1;
      entryPrice = nums[1];
      pnl = nums[2];
    } else {
      entryPrice = nums[0];
      pnl = nums[1];
    }

    if (!direction) {
      if (entryPrice != null && exitPrice != null && entryPrice !== exitPrice && pnl !== 0) {
        const diff = exitPrice - entryPrice;
        direction = (diff > 0 && pnl > 0) || (diff < 0 && pnl < 0) ? 'Long' : 'Short';
      } else {
        direction = 'Long';
      }
    }

    const entryTime = normalizeTimeToken(timeMatches[0]) || '09:30';
    const exitTime = normalizeTimeToken(timeMatches[1] || timeMatches[0]) || entryTime;

    const tradeRow = {
      date,
      entryTime,
      exitTime,
      direction,
      symbol,
      quantity: Number(quantity.toFixed(4)),
      entryPrice: entryPrice != null ? Number(entryPrice.toFixed(6)) : null,
      exitPrice: exitPrice != null ? Number(exitPrice.toFixed(6)) : null,
      commission: commission > 0 ? Number(commission.toFixed(2)) : 0,
      pnl: Number(pnl.toFixed(2)),
      source: 'pdf_import',
      notes: `Imported from ${fileName}`,
      ...(optionInfo
        ? {
            optionsDetails: [
              {
                legIndex: 0,
                strategyType: 'single',
                optionType: optionInfo.optionType,
                side: direction === 'Long' ? 'long' : 'short',
                strike: optionInfo.strike,
                expiration: optionInfo.expiration,
                contracts: Math.max(1, Math.round(quantity)),
                entryPremium: entryPrice,
                exitPremium: exitPrice,
                status: 'closed',
              },
            ],
          }
        : {}),
    };

    trades.push(tradeRow);
  }

  if (trades.length === 0) {
    warnings.push(
      'No structured trade rows matched automatically. Ensure the PDF contains selectable text (not a scanned image) or try exporting CSV directly.'
    );
  }

  return {
    formatDetected,
    rawLinesCount: lines.length,
    trades,
    warnings,
  };
}

export async function parsePdfStatementBuffer({ base64Data, fileName = 'statement.pdf' }) {
  const uint8 = decodeAndValidatePdfBase64(base64Data);

  let doc;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: uint8,
      disableWorker: true,
      isEvalSupported: false,
      verbosity: 0,
    });
    doc = await loadingTask.promise;
  } catch (err) {
    throw new HttpError(400, `Could not read PDF document: ${err?.message || 'Corrupted or encrypted PDF'}`);
  }

  const allLines = [];
  const pageCount = Math.min(doc.numPages || 0, 60);

  for (let p = 1; p <= pageCount; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const rowBuckets = new Map();

    for (const item of content.items || []) {
      const str = String(item?.str || '').trim();
      if (!str) continue;
      const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
      const x = Number(transform[4] || 0);
      const y = Math.round(Number(transform[5] || 0) / 3) * 3;
      if (!rowBuckets.has(y)) rowBuckets.set(y, []);
      rowBuckets.get(y).push({ x, str });
    }

    const sortedYs = [...rowBuckets.keys()].sort((a, b) => b - a);
    for (const y of sortedYs) {
      const items = rowBuckets.get(y).sort((a, b) => a.x - b.x);
      const lineText = items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
      if (lineText) allLines.push(lineText);
    }
  }

  const parsed = parseStatementLines(allLines, fileName);
  return {
    ...parsed,
    pageCount,
  };
}
