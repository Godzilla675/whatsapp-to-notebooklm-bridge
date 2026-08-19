import { Router } from 'express';
import { WhatsAppClient } from '../../whatsapp/client.js';
import { UploadRepository } from '../../db/uploadRepository.js';
import { SettingsRepository } from '../../db/settingsRepository.js';
import { NotebookLmUploader } from '../../notebooklm/uploader.js';
import { TunnelManager } from '../../tunnel/tunnelManager.js';
import { SystemStatus } from '../../types.js';

export function createStatusRoutes(deps: {
  whatsappClient: WhatsAppClient;
  uploadRepo: UploadRepository;
  settingsRepo: SettingsRepository;
  uploader: NotebookLmUploader;
  tunnelManager?: TunnelManager;
}): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      const waStatus = deps.whatsappClient.getStatus();
      const queueStats = deps.uploadRepo.getStats();
      const sessionManager = deps.uploader.getSessionManager();
      const cookies = deps.settingsRepo.get('google_cookies');
      const hasStorage = sessionManager.hasSession();

      const memory = process.memoryUsage();
      const memoryUsageMb = Math.round(memory.heapUsed / 1024 / 1024);

      const publicTunnelUrl = deps.tunnelManager?.getPublicUrl() || deps.settingsRepo.get('public_tunnel_url') || null;

      const statusPayload: SystemStatus = {
        whatsapp: waStatus,
        notebookLM: {
          authenticated: hasStorage,
          cookieConfigured: !!cookies && cookies.trim().length > 0,
          storageStateExists: hasStorage,
          lastTested: deps.settingsRepo.get('google_last_tested') || undefined,
          testSuccess: deps.settingsRepo.get('google_test_success') === 'true',
          testError: deps.settingsRepo.get('google_test_error') || undefined,
        },
        tunnel: {
          active: !!publicTunnelUrl && (deps.tunnelManager?.isRunning() ?? true),
          publicUrl: publicTunnelUrl,
        },
        queue: queueStats,
        system: {
          uptime: Math.floor(process.uptime()),
          memoryUsageMb,
          storageUsedMb: 0,
          nodeVersion: process.version,
        },
      };

      res.json(statusPayload);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
