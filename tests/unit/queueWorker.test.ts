import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { parseCookieString, validateGoogleCookies } from '../../src/notebooklm/browserSession.js';
import { DatabaseManager } from '../../src/db/database.js';
import { UploadRepository } from '../../src/db/uploadRepository.js';
import { SettingsRepository } from '../../src/db/settingsRepository.js';
import { QueueWorker } from '../../src/notebooklm/queueWorker.js';
import type { NotebookLmUploader } from '../../src/notebooklm/uploader.js';

const TEST_DB = path.resolve(process.cwd(), './data/test_queue.db');

describe('NotebookLM Session & Queue Worker (TDD)', () => {
  describe('browserSession cookie parser', () => {
    it('should parse cookie string into Playwright cookie objects', () => {
      const cookieStr = 'SID=abc12345; HSID=xyz987; __Secure-1PSID=sec_token';
      const cookies = parseCookieString(cookieStr, '.google.com');

      expect(cookies.length).toBe(3);
      expect(cookies[0]).toEqual({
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
      if (fs.existsSync(TEST_DB)) {
        fs.unlinkSync(TEST_DB);
      }
      dbManager = new DatabaseManager(TEST_DB);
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
      if (fs.existsSync(TEST_DB)) {
        fs.unlinkSync(TEST_DB);
      }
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
  });
});
