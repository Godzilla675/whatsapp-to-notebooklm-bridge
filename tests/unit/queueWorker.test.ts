import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { parseCookieString, validateGoogleCookies } from '../../src/notebooklm/browserSession.js';
import { DatabaseManager } from '../../src/db/database.js';
import { UploadRepository } from '../../src/db/uploadRepository.js';
import { SettingsRepository } from '../../src/db/settingsRepository.js';
import { QueueWorker } from '../../src/notebooklm/queueWorker.js';
import type { NotebookLmUploader } from '../../src/notebooklm/uploader.js';

describe('NotebookLM Session & Queue Worker (TDD)', () => {
  describe('browserSession cookie parser', () => {
    it('should parse cookie string into Playwright cookie objects', () => {
      const cookieStr = 'SID=abc12345; HSID=xyz987; __Secure-1PSID=sec_token';
      const cookies = parseCookieString(cookieStr, '.google.com');

      expect(cookies.length).toBe(3);
      expect(cookies[0]).toMatchObject({
        name: 'SID',
        value: 'abc12345',
        domain: '.google.com',
        path: '/',
        secure: true,
        httpOnly: true,
      });
      expect(cookies[2].name).toBe('__Secure-1PSID');
    });

    it('should validate presence of essential Google auth cookies', () => {
      expect(validateGoogleCookies('SID=valid_sid; HSID=valid_hsid; SSID=valid_ssid')).toBe(true);
      expect(validateGoogleCookies('__Secure-1PSID=valid_psid')).toBe(true);
      expect(validateGoogleCookies('random_cookie=123')).toBe(false);
      expect(validateGoogleCookies('')).toBe(false);
    });
  });

  describe('QueueWorker', () => {
    let dbManager: DatabaseManager;
    let uploadRepo: UploadRepository;
    let settingsRepo: SettingsRepository;
    let mockUploader: NotebookLmUploader;
    let queueWorker: QueueWorker;

    beforeEach(() => {
      dbManager = new DatabaseManager(':memory:');
      dbManager.init();
      const db = dbManager.getDb();
      uploadRepo = new UploadRepository(db);
      settingsRepo = new SettingsRepository(db);

      mockUploader = {
        uploadPdf: vi.fn().mockResolvedValue({ success: true, sourceTitle: 'Doc 1' }),
        verifySession: vi.fn().mockResolvedValue({ authenticated: true }),
      } as unknown as NotebookLmUploader;

      queueWorker = new QueueWorker({
        uploadRepo,
        settingsRepo,
        uploader: mockUploader,
        maxRetries: 2,
        concurrency: 1,
      });
    });

    afterEach(() => {
      queueWorker.stop();
      dbManager.close();
    });

    it('should pick up queued item, upload via uploader, and mark completed', async () => {
      const record = uploadRepo.create({
        file_name: 'test.pdf',
        file_hash: 'hash-1',
        file_size: 1024,
        source_group_id: 'grp1@g.us',
        source_group_name: 'Grp 1',
        target_notebook_id: 'nb-test-123',
        file_path: '/fake/path/test.pdf',
      });

      expect(record.status).toBe('queued');

      await queueWorker.processNext();

      expect(mockUploader.uploadPdf).toHaveBeenCalledWith(
        'nb-test-123',
        '/fake/path/test.pdf',
        'test.pdf'
      );

      const updated = uploadRepo.findById(record.id);
      expect(updated?.status).toBe('completed');
    });

    it('should retry on failure and mark failed when max retries exceeded', async () => {
      mockUploader.uploadPdf = vi.fn().mockRejectedValue(new Error('Google upload timeout'));

      const record = uploadRepo.create({
        file_name: 'fail.pdf',
        file_hash: 'hash-fail',
        file_size: 2048,
        source_group_id: 'grp1@g.us',
        source_group_name: 'Grp 1',
        target_notebook_id: 'nb-fail',
        file_path: '/fake/path/fail.pdf',
      });

      // Attempt 1: retry
      await queueWorker.processNext();
      let current = uploadRepo.findById(record.id);
      expect(current?.attempts).toBe(1);
      expect(current?.status).toBe('queued');

      // Attempt 2: max retries reached -> failed
      await queueWorker.processNext();
      current = uploadRepo.findById(record.id);
      expect(current?.attempts).toBe(2);
      expect(current?.status).toBe('failed');
      expect(current?.error_message).toContain('Google upload timeout');
    });

    it('should prevent race conditions when multiple jobs arrive simultaneously', async () => {
      // Create 3 queued records
      const r1 = uploadRepo.create({
        file_name: 'doc1.pdf',
        file_hash: 'hash-11',
        file_size: 100,
        source_group_id: 'grp1@g.us',
        source_group_name: 'Grp 1',
        target_notebook_id: 'nb-1',
        file_path: '/fake/doc1.pdf',
      });
      const r2 = uploadRepo.create({
        file_name: 'doc2.pdf',
        file_hash: 'hash-22',
        file_size: 200,
        source_group_id: 'grp1@g.us',
        source_group_name: 'Grp 1',
        target_notebook_id: 'nb-2',
        file_path: '/fake/doc2.pdf',
      });

      // Trigger multiple concurrent processNext calls
      const results = await Promise.all([
        queueWorker.processNext(),
        queueWorker.processNext(),
      ]);

      // With concurrency = 1, exactly one call should have successfully claimed and processed a job
      const successCount = results.filter(Boolean).length;
      expect(successCount).toBe(1);

      // Verify that the second item is still in queue or ready for next turn
      const u1 = uploadRepo.findById(r1.id);
      const u2 = uploadRepo.findById(r2.id);
      expect(u1?.status).toBe('completed');
      expect(u2?.status).toBe('queued');
    });

    it('should clean up temporary file on successful upload when enabled', async () => {
      const tempPdfDir = path.resolve(process.cwd(), './data/temp_test');
      if (!fs.existsSync(tempPdfDir)) fs.mkdirSync(tempPdfDir, { recursive: true });
      const tempPdfFile = path.join(tempPdfDir, `temp_${Date.now()}.pdf`);
      fs.writeFileSync(tempPdfFile, 'dummy pdf content');

      expect(fs.existsSync(tempPdfFile)).toBe(true);

      const record = uploadRepo.create({
        file_name: 'cleanup_test.pdf',
        file_hash: 'hash-clean',
        file_size: 50,
        source_group_id: 'grp1@g.us',
        source_group_name: 'Grp 1',
        target_notebook_id: 'nb-clean',
        file_path: tempPdfFile,
      });

      await queueWorker.processNext();

      const updated = uploadRepo.findById(record.id);
      expect(updated?.status).toBe('completed');
      // Temporary file should be deleted automatically
      expect(fs.existsSync(tempPdfFile)).toBe(false);

      // Clean up directory
      if (fs.existsSync(tempPdfDir)) fs.rmdirSync(tempPdfDir);
    });

    it('should preserve temporary file during retry attempts', async () => {
      const tempPdfDir = path.resolve(process.cwd(), './data/temp_test_retry');
      if (!fs.existsSync(tempPdfDir)) fs.mkdirSync(tempPdfDir, { recursive: true });
      const tempPdfFile = path.join(tempPdfDir, `temp_retry_${Date.now()}.pdf`);
      fs.writeFileSync(tempPdfFile, 'dummy retry pdf content');

      mockUploader.uploadPdf = vi.fn().mockRejectedValue(new Error('Network transient glitch'));

      const record = uploadRepo.create({
        file_name: 'retry_keep.pdf',
        file_hash: 'hash-keep',
        file_size: 50,
        source_group_id: 'grp1@g.us',
        source_group_name: 'Grp 1',
        target_notebook_id: 'nb-retry',
        file_path: tempPdfFile,
      });

      // Attempt 1 fails -> status queued for retry
      await queueWorker.processNext();

      const updated = uploadRepo.findById(record.id);
      expect(updated?.status).toBe('queued');
      // Temporary file MUST still exist for retry!
      expect(fs.existsSync(tempPdfFile)).toBe(true);

      // Clean up
      if (fs.existsSync(tempPdfFile)) fs.unlinkSync(tempPdfFile);
      if (fs.existsSync(tempPdfDir)) fs.rmdirSync(tempPdfDir);
    });
  });
});
