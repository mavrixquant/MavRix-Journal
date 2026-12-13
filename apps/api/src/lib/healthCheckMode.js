import crypto from 'node:crypto';

// ============================================================================
// Health-check safety flag + per-run unguessable maintenance bypass secret.
//
// While at least one health-check run is active, `isHealthCheckActive()` returns
// true. The mailer and notifications service short-circuit on it so a test can
// never send a real email or create a persistent notification for any user.
//
// Each run also receives an unguessable 256-bit token from `begin(run.id)`
// that the internal runner sends in `X-Health-Check-Token` alongside
// `X-Health-Check-Run` so external callers cannot forge the bypass header.
// ============================================================================

const activeRunTokens = new Map();

export function begin(runId) {
  const token = crypto.randomBytes(32).toString('hex');
  activeRunTokens.set(String(runId), token);
  return token;
}

export function end(runId) {
  activeRunTokens.delete(String(runId));
}

export const isHealthCheckActive = () => activeRunTokens.size > 0;

export function isValidHealthCheckRun(runId, token) {
  if (!runId || !token || typeof runId !== 'string' || typeof token !== 'string') {
    return false;
  }
  const expected = activeRunTokens.get(runId);
  if (!expected) return false;
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}