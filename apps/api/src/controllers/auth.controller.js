import * as authService from '../services/auth.service.js';
import { prisma } from '../lib/prisma.js';
import { invalidateSvCache } from '../lib/session.js';
import { verifyAccessToken, verifyRefreshToken } from '../lib/jwt.js';

const REFRESH_COOKIE = 'refreshToken';
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

const isProd = process.env.NODE_ENV === 'production';

const cookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: isProd ? 'none' : 'lax',
  path: '/api/auth',
  maxAge: REFRESH_MAX_AGE,
};

const setRefreshCookie = (res, token) =>
  res.cookie(REFRESH_COOKIE, token, cookieOptions);

const clearRefreshCookie = (res) =>
  res.clearCookie(REFRESH_COOKIE, { ...cookieOptions, maxAge: 0 });

export async function signup(req, res, next) {
  try {
    const { user, accessToken, refreshToken } = await authService.signup(req.body);
    setRefreshCookie(res, refreshToken);
    res.status(201).json({ user, accessToken });
  } catch (e) { next(e); }
}

export async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    if (result.requiresTwoFactor) {
      // Do NOT set the refresh cookie yet.
      return res.status(200).json(result);
    }
    setRefreshCookie(res, result.refreshToken);
    res.json({ user: result.user, accessToken: result.accessToken });
  } catch (e) { next(e); }
}

export async function refresh(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE];
    const result = await authService.refresh(token);
    if (result.requiresTwoFactor) {
      // Do NOT rotate the cookie yet — the current one is still valid
      // once the user passes the 2FA challenge.
      return res.status(200).json(result);
    }
    setRefreshCookie(res, result.refreshToken);
    res.json({ user: result.user, accessToken: result.accessToken });
  } catch (e) { next(e); }
}

function resolveLogoutUserId(req) {
  if (req.userId) return req.userId;

  const authHeader = req.headers?.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const payload = verifyAccessToken(token, { ignoreExpiration: true });
        if (payload?.sub) return payload.sub;
      } catch {
        // Fall through to refresh cookie
      }
    }
  }

  const refreshToken = req.cookies?.[REFRESH_COOKIE];
  if (refreshToken) {
    try {
      const payload = verifyRefreshToken(refreshToken);
      if (payload?.sub) return payload.sub;
    } catch {
      // Invalid or expired refresh cookie
    }
  }

  return null;
}

export async function logout(req, res) {
  clearRefreshCookie(res);

  const userId = resolveLogoutUserId(req);
  if (userId) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
      });
    } catch {
      // Ignore if user record no longer exists
    }
    await invalidateSvCache(userId);
  }

  res.status(204).end();
}

export async function me(req, res, next) {
  try {
    const user = await authService.getMe(req.userId);
    res.json({ user });
  } catch (e) { next(e); }
}

export async function verifyEmail(req, res, next) {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token required' });
    const result = await authService.verifyEmail(token);
    res.json(result);
  } catch (e) { next(e); }
}

export async function resendVerification(req, res, next) {
  try {
    const result = await authService.resendVerification(req.userId);
    res.json(result);
  } catch (e) { next(e); }
}


export async function googleLogin(req, res, next) {
  try {
    const { accessToken } = req.body;
    if (!accessToken) return res.status(400).json({ error: 'accessToken required' });
    const result = await authService.loginWithGoogle(accessToken);
    if (result.requiresTwoFactor) {
      return res.status(200).json({
        requiresTwoFactor: true,
        sessionToken: result.sessionToken,
        methods: result.methods,
        reason: result.reason,
      });
    }
    setRefreshCookie(res, result.refreshToken);
    res.json({ user: result.user, accessToken: result.accessToken });
  } catch (e) { next(e); }
}

export async function googleLink(req, res, next) {
  try {
    const { accessToken } = req.body;
    if (!accessToken) return res.status(400).json({ error: 'accessToken required' });
    const user = await authService.linkGoogleAccount(req.userId, accessToken);
    res.json({ user });
  } catch (e) { next(e); }
}

export async function googleUnlink(req, res, next) {
  try {
    const user = await authService.unlinkGoogleAccount(req.userId);
    res.json({ user });
  } catch (e) { next(e); }
}


export async function requestPasswordReset(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const result = await authService.requestPasswordReset(String(email).toLowerCase().trim());
    res.json(result);
  } catch (e) { next(e); }
}

export async function resetPassword(req, res, next) {
  try {
    const { email, otp, newPassword } = req.body;
    const result = await authService.confirmPasswordReset(email, otp, newPassword);
    res.json(result);
  } catch (e) { next(e); }
}

export async function setUsername(req, res, next) {
  try {
    const { username } = req.body;
    const user = await authService.setUsername(req.userId, username);
    res.json({ user });
  } catch (e) { next(e); }
}


export async function setPassword(req, res, next) {
  try {
    const { password } = req.body;
    const result = await authService.setPassword(req.userId, password);
    if (result.refreshToken) setRefreshCookie(res, result.refreshToken);
    res.json({ user: result.user, accessToken: result.accessToken });
  } catch (e) { next(e); }
}

export async function changePassword(req, res, next) {
  try {
    const { oldPassword, newPassword } = req.body;
    const result = await authService.changePassword(req.userId, oldPassword, newPassword);
    if (result.refreshToken) setRefreshCookie(res, result.refreshToken);
    res.json({ user: result.user, accessToken: result.accessToken });
  } catch (e) { next(e); }
}


export async function verifyResetOtp(req, res, next) {
  try {
    const { email, otp } = req.body;
    const result = await authService.verifyResetOtp(email, otp);
    res.json(result);
  } catch (e) { next(e); }
}
export async function updateProfile(req, res, next) {
  try {
    const user = await authService.updateProfile(req.userId, req.body);
    res.json({ user });
  } catch (e) { next(e); }
}