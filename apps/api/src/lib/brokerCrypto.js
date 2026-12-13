// ============================================================================
// AES-256-GCM credential vault & webhook token hashing for Broker Auto Sync.
// ============================================================================

import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getMasterKeyBuffer() {
  const configured = env.brokerSync?.encryptionKey;
  if (configured) {
    if (!/^[0-9a-fA-F]{64}$/.test(configured)) {
      throw new Error(
        '[broker-vault] BROKER_CREDENTIALS_ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes).'
      );
    }
    return Buffer.from(configured, 'hex');
  }

  if (env.isProd) {
    throw new Error(
      '[broker-vault] BROKER_CREDENTIALS_ENCRYPTION_KEY is required in production.'
    );
  }

  // Deterministic development/test fallback derived from JWT_ACCESS_SECRET.
  return crypto
    .createHmac('sha256', env.jwt.accessSecret)
    .update('mavrix:broker-vault:dev-v1')
    .digest();
}

export function encryptCredentials(credentialsObj) {
  const plaintext = JSON.stringify(credentialsObj ?? {});
  const key = getMasterKeyBuffer();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();
  return {
    encrypted,
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
  };
}

export function decryptCredentials({ encrypted, iv, tag }) {
  if (!encrypted || !iv || !tag) {
    throw new Error('[broker-vault] Cannot decrypt — missing ciphertext, IV, or tag');
  }
  const key = getMasterKeyBuffer();
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(iv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  let plaintext = decipher.update(encrypted, 'hex', 'utf8');
  plaintext += decipher.final('utf8');
  return JSON.parse(plaintext);
}

export function generateWebhookSecret() {
  const token = `mvx_brk_${crypto.randomBytes(24).toString('base64url')}`;
  return {
    token,
    hash: hashWebhookToken(token),
    prefix: token.slice(0, 14),
  };
}

export function hashWebhookToken(rawToken) {
  return crypto
    .createHash('sha256')
    .update(String(rawToken || ''))
    .digest('hex');
}
