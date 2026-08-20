import { Router } from 'express';
import { SettingsRepository } from '../../db/settingsRepository.js';
import { NotebookLmUploader } from '../../notebooklm/uploader.js';
import { validateGoogleCookies, diagnoseGoogleCookies } from '../../notebooklm/browserSession.js';
import { TunnelManager } from '../../tunnel/tunnelManager.js';

export function createSettingsRoutes(deps: {
  settingsRepo: SettingsRepository;
  uploader: NotebookLmUploader;
  tunnelManager?: TunnelManager;
}): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    try {
      const all = deps.settingsRepo.getAll();
      const cookies = all.google_cookies || '';
      const tunnelUrl = deps.tunnelManager?.getPublicUrl() || all.public_tunnel_url || null;

      res.json({
        ...all,
        app_password_configured: !!all.app_password,
        google_cookies_configured: cookies.length > 0,
        google_cookies_valid: validateGoogleCookies(cookies),
        google_cookies_diagnosis: diagnoseGoogleCookies(cookies),
        has_storage_session: deps.uploader.getSessionManager().hasSession(),
        public_tunnel_url: tunnelUrl,
        tunnel_active: deps.tunnelManager?.isRunning() ?? !!tunnelUrl,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/', async (req, res) => {
    try {
      const {
        google_cookies,
        auto_purge_days,
        webhook_url,
        playwright_headless,
        app_password,
        enable_tunnel,
      } = req.body;

      if (google_cookies !== undefined) {
        deps.settingsRepo.set('google_cookies', google_cookies.trim());
        if (google_cookies.trim()) {
          deps.uploader.getSessionManager().saveCookiesAsStorageState(google_cookies.trim());
        } else {
          deps.uploader.getSessionManager().clearSession();
        }
      }

      if (auto_purge_days !== undefined) {
        deps.settingsRepo.set('auto_purge_days', String(auto_purge_days));
      }

      if (webhook_url !== undefined) {
        deps.settingsRepo.set('webhook_url', webhook_url.trim());
      }

      if (playwright_headless !== undefined) {
        deps.settingsRepo.set('playwright_headless', String(playwright_headless));
      }

      if (app_password !== undefined && app_password.trim()) {
        deps.settingsRepo.set('app_password', app_password.trim());
      }

      if (enable_tunnel !== undefined && deps.tunnelManager) {
        if (enable_tunnel === true || enable_tunnel === 'true') {
          deps.tunnelManager.start();
        } else {
          deps.tunnelManager.stop();
        }
      }

      res.json({ success: true, settings: deps.settingsRepo.getAll() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/tunnel/toggle', async (req, res) => {
    try {
      if (!deps.tunnelManager) {
        return res.status(400).json({ error: 'Tunnel manager not initialized' });
      }

      const { enable } = req.body;
      if (enable) {
        const url = await deps.tunnelManager.start();
        res.json({ active: true, publicUrl: url });
      } else {
        deps.tunnelManager.stop();
        res.json({ active: false, publicUrl: null });
      }
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/verify-google', async (req, res) => {
    try {
      const cookieInput = req.body?.google_cookies || deps.settingsRepo.get('google_cookies');
      const result = await deps.uploader.verifySession(cookieInput || undefined);

      deps.settingsRepo.set('google_last_tested', new Date().toISOString());
      deps.settingsRepo.set('google_test_success', String(result.authenticated));
      if (result.error) {
        deps.settingsRepo.set('google_test_error', result.error);
      } else {
        deps.settingsRepo.delete('google_test_error');
      }

      res.json(result);
    } catch (err) {
      res.status(500).json({ authenticated: false, error: (err as Error).message });
    }
  });

  return router;
}
