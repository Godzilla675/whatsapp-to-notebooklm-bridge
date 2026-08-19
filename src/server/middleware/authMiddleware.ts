import { Request, Response, NextFunction } from 'express';
import { AuthRepository, SessionRecord } from '../../db/authRepository.js';

declare global {
  namespace Express {
    interface Request {
      session?: SessionRecord;
    }
  }
}

export function extractToken(req: Request): string | null {
  // 1. Authorization header: "Bearer <token>"
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }

  // 2. Custom header: "X-Auth-Token"
  const customHeader = req.headers['x-auth-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }

  // 3. Query param: "?token=<token>"
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }

  // 4. Cookie header: "bridge_auth_token=<token>"
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)bridge_auth_token=([^;]+)/);
    if (match && match[1]) {
      return match[1].trim();
    }
  }

  return null;
}

export function createAuthMiddleware(authRepo: AuthRepository) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Public paths that do not require authentication
    const publicPaths = [
      '/api/auth/login',
      '/api/auth/check',
    ];

    if (publicPaths.includes(req.path)) {
      return next();
    }

    // Static assets or non-API routes do not require API auth token
    if (!req.path.startsWith('/api')) {
      return next();
    }

    const token = extractToken(req);
    if (!token || !authRepo.validateToken(token)) {
      return res.status(401).json({
        success: false,
        authenticated: false,
        error: 'Unauthorized: Passcode authentication required',
      });
    }

    req.session = authRepo.getSession(token) || undefined;
    return next();
  };
}
