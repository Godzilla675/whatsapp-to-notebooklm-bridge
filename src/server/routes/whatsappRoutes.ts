import { Router } from 'express';
import { WhatsAppClient } from '../../whatsapp/client.js';

export function createWhatsAppRoutes(deps: { whatsappClient: WhatsAppClient }): Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.json(deps.whatsappClient.getStatus());
  });

  router.get('/groups', async (_req, res) => {
    try {
      let groups = deps.whatsappClient.getGroups();
      if (groups.length === 0 && deps.whatsappClient.getStatus().state === 'connected') {
        groups = await deps.whatsappClient.syncGroups();
      }
      res.json(groups);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/connect', async (_req, res) => {
    try {
      await deps.whatsappClient.connect();
      res.json({ success: true, status: deps.whatsappClient.getStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/pair-code', async (req, res) => {
    try {
      const { phoneNumber } = req.body;
      if (!phoneNumber) {
        return res.status(400).json({ error: 'Phone number is required' });
      }

      const code = await deps.whatsappClient.requestPairingCode(phoneNumber);
      res.json({ success: true, pairingCode: code });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/disconnect', async (_req, res) => {
    try {
      await deps.whatsappClient.disconnect();
      res.json({ success: true, message: 'WhatsApp disconnected and credentials reset' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
