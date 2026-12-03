import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export interface AuthUserPayload {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'operator';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
    }
  }
}

export function signJwtToken(payload: AuthUserPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyJwtToken(token: string): AuthUserPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET) as AuthUserPayload;
  if (!decoded?.id || !decoded?.email) {
    throw new UnauthorizedError('Invalid token payload');
  }
  return decoded;
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing or invalid Authorization header'));
  }
  const token = authHeader.slice(7).trim();
  try {
    req.user = verifyJwtToken(token);
    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired session token'));
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    return next(new UnauthorizedError());
  }
  if (req.user.role !== 'admin') {
    return next(new ForbiddenError('Administrator privileges required'));
  }
  next();
}
