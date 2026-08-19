import { Router } from 'express';
import { SettingsRepository } from '../../db/settingsRepository.js';
import { NotebookLmUploader } from '../../notebooklm/uploader.js';
import { validateGoogleCookies } from '../../notebooklm/browserSession.js';

export function createSettingsRoutes(deps: {
  settingsRepo: SettingsRepository;
  uploader: NotebookLmUploader;
}): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    try {
      const all = deps.settingsRepo.getAll();
      // Mask cookies slightly for safe display
      const cookies = all.google_cookies || '';
      res.json({
        ...all,
        google_cookies_configured: cookies.length > 0,
        google_cookies_valid: validateGoogleCookies(cookies),
        has_storage_session: deps.uploader.getSessionManager().hasSession(),
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/', async (req, res) => {
    try {
      const { google_cookies, auto_purge_days, webhook_url, playwright_headless } = req.body;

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

      res.json({ success: true, settings: deps.settingsRepo.getAll() });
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
