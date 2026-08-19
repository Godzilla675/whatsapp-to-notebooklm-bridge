import { Router } from 'express';
import { LogRepository } from '../../db/logRepository.js';

export function createLogRoutes(deps: { logRepo: LogRepository }): Router {
  const router = Router();

  router.get('/', (req, res) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 100;
      const logs = deps.logRepo.getRecent(limit);
      res.json(logs);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.delete('/', (_req, res) => {
    try {
      deps.logRepo.clear();
      res.json({ success: true, message: 'Logs cleared' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
