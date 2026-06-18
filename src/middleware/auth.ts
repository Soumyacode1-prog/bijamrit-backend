import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../lib/tokens';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** Require a valid access token. Used to gate cart writes, orders, etc. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Login required to continue' });
    return;
  }
  try {
    const { sub } = verifyAccessToken(header.slice(7));
    req.userId = sub;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please refresh or log in again' });
  }
}
