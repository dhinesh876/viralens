import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export const COOKIE = 'vl_token';

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.JWT_SECRET, { expiresIn: '7d' });
}

export function setAuthCookie(res: Response, userId: string) {
  res.cookie(COOKIE, signToken(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    maxAge: 7 * 24 * 3600 * 1000,
    path: '/',
  });
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next(new HttpError(401, 'Sign in to continue.', 'unauthorized'));
  try {
    const p = jwt.verify(token, config.JWT_SECRET) as { sub?: string };
    if (!p.sub) throw new Error('no sub');
    req.userId = p.sub;
    next();
  } catch {
    next(new HttpError(401, 'Your session expired. Sign in again.', 'unauthorized'));
  }
}

/** Block cross-site writes: mutating requests must come from our own web origin (or have no Origin, e.g. curl). */
export function originCheck(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && origin !== config.WEB_ORIGIN) return next(new HttpError(403, 'Cross-origin request blocked.', 'forbidden'));
  next();
}

export const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 30,
  keyGenerator: (req) => req.userId ?? 'anon',
});
export const chatLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  keyGenerator: (req) => req.userId ?? 'anon',
});
