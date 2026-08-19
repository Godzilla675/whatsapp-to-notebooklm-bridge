import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, Browser, Page } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import EventEmitter from 'events';
import { createApp } from '../../src/server/app.js';
import { DatabaseManager } from '../../src/db/database.js';
import { MappingRepository } from '../../src/db/mappingRepository.js';
import { UploadRepository } from '../../src/db/uploadRepository.js';
import { SettingsRepository } from '../../src/db/settingsRepository.js';
import { LogRepository } from '../../src/db/logRepository.js';
import { AuthRepository } from '../../src/db/authRepository.js';
import { BridgeController } from '../../src/bridge/bridgeController.js';
import type { WhatsAppClient } from '../../src/whatsapp/client.js';
import type { QueueWorker } from '../../src/notebooklm/queueWorker.js';
import type { NotebookLmUploader } from '../../src/notebooklm/uploader.js';

const E2E_AUTH_DB = path.resolve(process.cwd(), './data/e2e_auth_test.db');
const PORT = 3089;

describe('E2E Device Passcode & Permanent Remember Flow Tests', () => {
  let server: http.Server;
  let browser: Browser;
  let page: Page;
  let dbManager: DatabaseManager;

  beforeAll(async () => {
    if (fs.existsSync(E2E_AUTH_DB)) fs.unlinkSync(E2E_AUTH_DB);

    dbManager = new DatabaseManager(E2E_AUTH_DB);
    dbManager.init();
    const db = dbManager.getDb();

    const mappingRepo = new MappingRepository(db);
    const uploadRepo = new UploadRepository(db);
    const settingsRepo = new SettingsRepository(db);
    const logRepo = new LogRepository(db);
    const authRepo = new AuthRepository(db, '159357258654');

    const mockWhatsAppClient = Object.assign(new EventEmitter(), {
      getStatus: () => ({ state: 'connected', user: { id: '123:0@s.whatsapp.net', phone: '+123456789' } }),
      getGroups: () => [],
      syncGroups: async () => [],
      connect: async () => {},
      disconnect: async () => {},
      requestPairingCode: async () => '1234-5678',
    }) as unknown as WhatsAppClient & EventEmitter;

    const mockQueueWorker = Object.assign(new EventEmitter(), {
      start: () => {},
      stop: () => {},
      trigger: () => {},
    }) as unknown as QueueWorker & EventEmitter;

    const mockUploader = {
      verifySession: async () => ({ authenticated: true }),
      uploadPdf: async () => ({ success: true, sourceTitle: 'Test' }),
      getSessionManager: () => ({
        hasSession: () => true,
        saveCookiesAsStorageState: () => {},
        getStorageStatePath: () => '/fake/path',
        clearSession: () => {},
      }),
    } as unknown as NotebookLmUploader;

    const bridge = new BridgeController({
      mappingRepo,
      uploadRepo,
      settingsRepo,
      logRepo,
      whatsappClient: mockWhatsAppClient,
      queueWorker: mockQueueWorker,
    });

    const app = createApp({
      mappingRepo,
      uploadRepo,
      settingsRepo,
      logRepo,
      authRepo,
      whatsappClient: mockWhatsAppClient,
      queueWorker: mockQueueWorker,
      uploader: mockUploader,
      bridge,
    });

    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(PORT, '127.0.0.1', resolve));

    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const context = await browser.newContext();
    page = await context.newPage();
  });

  afterAll(async () => {
    if (page) await page.close();
    if (browser) await browser.close();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (dbManager) dbManager.close();
    if (fs.existsSync(E2E_AUTH_DB)) fs.unlinkSync(E2E_AUTH_DB);
  });

  it('should present LockScreen on initial visit from new device', async () => {
    await page.goto(`http://127.0.0.1:${PORT}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);

    const bodyText = await page.textContent('body');
    expect(bodyText).toContain('Device Verification');
    expect(bodyText).toContain('Enter device passcode');
  });

  it('should display error message when wrong passcode is entered', async () => {
    await page.fill('input[type="password"]', '000000');
    await page.click('button[type="submit"]:has-text("Unlock")');
    await page.waitForTimeout(500);

    const bodyText = await page.textContent('body');
    expect(bodyText).toContain('Incorrect device passcode');
  });

  it('should authenticate successfully when entering 159357258654 and unlock dashboard', async () => {
    await page.fill('input[type="password"]', '159357258654');
    await page.click('button[type="submit"]:has-text("Unlock")');
    await page.waitForTimeout(1000);

    const bodyText = await page.textContent('body');
    expect(bodyText).toContain('Processed PDFs');
    expect(bodyText).toContain('NOTEBOOKLM');
    expect(bodyText).not.toContain('Device Verification');
  });

  it('should permanently remember device on page reload without asking for passcode again', async () => {
    // Reload page
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);

    const bodyText = await page.textContent('body');
    // Still authenticated
    expect(bodyText).toContain('Processed PDFs');
    expect(bodyText).not.toContain('Device Verification');
  });
});
