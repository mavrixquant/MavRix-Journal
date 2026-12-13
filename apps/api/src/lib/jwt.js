import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const signAccessToken = (payload) =>
  jwt.sign(
    { ...payload, purpose: 'access' },
    env.jwt.accessSecret,
    { expiresIn: env.jwt.accessTtl }
  );

export const signRefreshToken = (payload) =>
  jwt.sign(
    { ...payload, purpose: 'refresh' },
    env.jwt.refreshSecret,
    { expiresIn: env.jwt.refreshTtl }
  );

export const verifyAccessToken = (token, { ignoreExpiration = false } = {}) => {
  const payload = jwt.verify(token, env.jwt.accessSecret, { ignoreExpiration });
  if (payload?.purpose !== 'access') {
    throw new Error('Invalid access token purpose');
  }
  return payload;
};

export const verifyRefreshToken = (token) => {
  const payload = jwt.verify(token, env.jwt.refreshSecret);
  if (payload?.purpose !== 'refresh') {
    throw new Error('Invalid refresh token purpose');
  }
  return payload;
};

// --- 2FA session token (short-lived, purpose-bound, isolated secret) ------
export const signTwoFactorSession = (payload) =>
  jwt.sign(
    { ...payload, purpose: '2fa' },
    env.jwt.twoFactorSecret,
    { expiresIn: env.twoFactor.sessionTtl }
  );

export const verifyTwoFactorSession = (token) => {
  const payload = jwt.verify(token, env.jwt.twoFactorSecret);
  if (payload?.purpose !== '2fa') {
    throw new Error('Invalid 2FA token purpose');
  }
  return payload;
};