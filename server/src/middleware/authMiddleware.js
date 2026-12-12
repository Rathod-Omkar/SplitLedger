import jwt from 'jsonwebtoken';
import { AppError } from './errorHandler.js';

export const AUTH_COOKIE_NAME = 'token';

export function authMiddleware(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) {
    return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub, email: payload.email };
    return next();
  } catch {
    return next(new AppError('Invalid or expired session', 401, 'UNAUTHORIZED'));
  }
}
