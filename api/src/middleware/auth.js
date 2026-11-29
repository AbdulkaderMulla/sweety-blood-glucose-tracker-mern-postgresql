import jwt from 'jsonwebtoken';
import { HttpError } from '../lib/errors.js';

export function requireAuth(req, _res, next) {
  const token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return next(new HttpError(401, 'Please log in to continue.', 'AUTH_REQUIRED'));

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub, name: payload.name, email: payload.email };
    return next();
  } catch {
    return next(new HttpError(401, 'Your session has expired. Please log in again.', 'INVALID_TOKEN'));
  }
}
