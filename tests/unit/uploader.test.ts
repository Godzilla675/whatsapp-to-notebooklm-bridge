import { describe, it, expect } from 'vitest';
import path from 'path';
import {
  NotebookLmUploader,
  CHROMIUM_STEALTH_ARGS,
  DESKTOP_USER_AGENT,
} from '../../src/notebooklm/uploader.js';

describe('NotebookLmUploader (Unit & Stealth)', () => {
  it('should define critical stealth flags for Chromium on Cloud VMs', () => {
    expect(CHROMIUM_STEALTH_ARGS).toContain('--no-sandbox');
    expect(CHROMIUM_STEALTH_ARGS).toContain('--disable-setuid-sandbox');
    expect(CHROMIUM_STEALTH_ARGS).toContain('--disable-dev-shm-usage');
    expect(CHROMIUM_STEALTH_ARGS).toContain('--disable-blink-features=AutomationControlled');
    expect(CHROMIUM_STEALTH_ARGS).toContain('--window-size=1920,1080');
  });

  it('should define a real desktop Chrome user agent', () => {
    expect(DESKTOP_USER_AGENT).toContain('Mozilla/5.0');
    expect(DESKTOP_USER_AGENT).toContain('Chrome/');
    expect(DESKTOP_USER_AGENT).not.toContain('HeadlessChrome');
  });

  it('should return error when verifying session without cookies or storage state', async () => {
    const dummyPath = path.resolve(process.cwd(), './data/non_existent_session.json');
    const uploader = new NotebookLmUploader({
      storageStatePath: dummyPath,
      headless: true,
    });

    const result = await uploader.verifySession();
    expect(result.authenticated).toBe(false);
    expect(result.error).toContain('No Google session cookies configured');
  });

  it('should reject uploading if local PDF does not exist', async () => {
    const uploader = new NotebookLmUploader({
      storageStatePath: './data/fake_storage.json',
    });

    await expect(
      uploader.uploadPdf('nb-123', '/non/existent/file.pdf', 'file.pdf')
    ).rejects.toThrow('PDF file not found at path');
  });
});
