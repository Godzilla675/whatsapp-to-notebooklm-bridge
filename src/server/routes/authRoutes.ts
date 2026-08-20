import { Router } from 'express';
import { AuthRepository } from '../../db/authRepository.js';
import { extractToken } from '../middleware/authMiddleware.js';

export function createAuthRoutes(deps: { authRepo: AuthRepository }): Router {
  const router = Router();

  router.post('/login', (req, res) => {
    try {
      const { password, deviceName } = req.body;
      if (!password) {
        return res.status(400).json({ success: false, error: 'Password is required' });
      }

      const isValid = deps.authRepo.verifyPassword(password);
      if (!isValid) {
        return res.status(401).json({
          success: false,
          error: 'Incorrect device passcode. Please enter valid password.',
        });
      }

      const ip = req.ip || req.socket.remoteAddress || '';
      const userAgent = req.headers['user-agent'] || 'Web Browser';
      const resolvedDevice = deviceName || userAgent.substring(0, 40);

      const session = deps.authRepo.createSession(resolvedDevice, ip);

      // Set cookie for convenience in addition to returning token in JSON
      res.cookie('bridge_auth_token', session.token, {
        httpOnly: false, // Accessible to client JavaScript for localStorage sync
        maxAge: 365 * 24 * 60 * 60 * 1000, // 1 year persistence
        sameSite: 'lax',
      });

      res.json({
        success: true,
        token: session.token,
        session,
        message: 'Device authenticated successfully and remembered permanently.',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  });

  router.get('/check', (req, res) => {
    try {
      const token = extractToken(req);
      if (!token || !deps.authRepo.validateToken(token)) {
        return res.json({ authenticated: false });
      }

      const session = deps.authRepo.getSession(token);
      res.json({ authenticated: true, session });
    } catch (err) {
      res.status(500).json({ authenticated: false, error: (err as Error).message });
    }
  });

  router.post('/logout', (req, res) => {
    try {
      const token = extractToken(req);
      if (token) {
        deps.authRepo.revokeSession(token);
      }
      res.clearCookie('bridge_auth_token');
      res.json({ success: true, message: 'Device session revoked' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/sessions', (_req, res) => {
    try {
      const sessions = deps.authRepo.listSessions();
      res.json(sessions);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/sessions/revoke-all', (_req, res) => {
    try {
      deps.authRepo.revokeAllSessions();
      res.clearCookie('bridge_auth_token');
      res.json({ success: true, message: 'All active device sessions revoked' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.delete('/sessions', (_req, res) => {
    try {
      deps.authRepo.revokeAllSessions();
      res.clearCookie('bridge_auth_token');
      res.json({ success: true, message: 'All active device sessions revoked' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.delete('/sessions/:token', (req, res) => {
    try {
      const { token } = req.params;
      const revoked = deps.authRepo.revokeSession(token);
      res.json({ success: revoked, message: revoked ? 'Session revoked' : 'Session not found' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
