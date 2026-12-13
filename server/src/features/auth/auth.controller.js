import { AUTH_COOKIE_NAME } from '../../middleware/authMiddleware.js';
import * as authService from './auth.service.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SEVEN_DAYS_MS,
    path: '/',
  };
}

export async function register(req, res, next) {
  try {
    const { user, token } = await authService.register(req.body, req.app.locals.db);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { user, token } = await authService.login(req.body, req.app.locals.db);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function googleLogin(req, res, next) {
  try {
    const { user, token, created } = await authService.loginWithGoogle(
      req.body,
      req.app.locals.db,
      req.app.locals.verifyGoogleIdToken
    );
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
    res.status(created ? 201 : 200).json({ user });
  } catch (err) {
    next(err);
  }
}

export function logout(req, res) {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
  res.status(200).json({ ok: true });
}

export async function me(req, res, next) {
  try {
    const user = await authService.getCurrentUser(req.user.id, req.app.locals.db);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req, res, next) {
  try {
    const user = await authService.updateProfile(
      { userId: req.user.id, name: req.body?.name },
      req.app.locals.db
    );
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    const result = await authService.changePassword(
      {
        userId: req.user.id,
        currentPassword: req.body?.currentPassword,
        newPassword: req.body?.newPassword,
        confirmPassword: req.body?.confirmPassword,
      },
      req.app.locals.db
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
