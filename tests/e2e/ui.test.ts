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

const E2E_DB = path.resolve(process.cwd(), './data/e2e_test.db');
const PORT = 3088;

describe('E2E Mono UI Browser & User Flow Tests', () => {
  let server: http.Server;
  let browser: Browser;
  let page: Page;
  let dbManager: DatabaseManager;

  beforeAll(async () => {
    if (fs.existsSync(E2E_DB)) fs.unlinkSync(E2E_DB);

    dbManager = new DatabaseManager(E2E_DB);
    dbManager.init();
    const db = dbManager.getDb();

    const mappingRepo = new MappingRepository(db);
    const uploadRepo = new UploadRepository(db);
    const settingsRepo = new SettingsRepository(db);
    const logRepo = new LogRepository(db);
    const authRepo = new AuthRepository(db, '159357258654');

    const mockWhatsAppClient = Object.assign(new EventEmitter(), {
      getStatus: () => ({ state: 'qr_ready', qrCode: 'data:image/png;base64,mockqr' }),
      getGroups: () => [
        { id: '120363001@g.us', name: 'MIT Biology 2026' },
        { id: '120363002@g.us', name: 'Physics Mechanics' },
      ],
      syncGroups: async () => [
        { id: '120363001@g.us', name: 'MIT Biology 2026' },
        { id: '120363002@g.us', name: 'Physics Mechanics' },
      ],
      connect: async () => {},
      disconnect: async () => {},
      requestPairingCode: async () => '9988-7766',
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
    page = await browser.newPage();
  });

  afterAll(async () => {
    if (page) await page.close();
    if (browser) await browser.close();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (dbManager) dbManager.close();
    if (fs.existsSync(E2E_DB)) fs.unlinkSync(E2E_DB);
  });

  it('should authenticate with passcode 159357258654, unlock, and render Mono UI dashboard', async () => {
    await page.goto(`http://127.0.0.1:${PORT}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);

    // Initial lock screen
    expect(await page.textContent('body')).toContain('Device Verification');

    // Enter passcode
    await page.fill('input[type="password"]', '159357258654');
    await page.click('button[type="submit"]:has-text("Unlock")');
    await page.waitForTimeout(1500);

    const title = await page.textContent('body');
    expect(title).toContain('NOTEBOOKLM');
    expect(title).toContain('WHATSAPP');
    expect(title).toContain('Processed PDFs');
  });

  it('should navigate to Group Mappings and create a new mapping via modal', async () => {
    // Click Group Mappings tab
    await page.click('text="Group Mappings"');
    await page.waitForTimeout(500);

    // Click Add Mapping button
    await page.click('text="Add Mapping"');
    await page.waitForTimeout(500);

    // Fill form
    await page.fill('input[placeholder*="CS 101"]', 'Automated E2E Group');
    await page.fill('input[placeholder*="427a14ec"]', 'nb-e2e-999');
    await page.fill('input[placeholder*="Biology Research"]', 'E2E Test Notebook');

    // Submit form
    await page.click('button[type="submit"]:has-text("Create Mapping")');
    await page.waitForTimeout(1000);

    // Verify mapping appears in table
    const tableText = await page.textContent('body');
    expect(tableText).toContain('nb-e2e-999');
    expect(tableText).toContain('E2E Test Notebook');
  });

  it('should navigate to Settings and test Google connection trigger', async () => {
    await page.click('text="Settings"');
    await page.waitForTimeout(500);

    expect(await page.textContent('body')).toContain('Google Account Cookies');
    expect(await page.textContent('body')).toContain('Auto-Purge Download Cache');
  });

  it('should navigate to Terminal Logs and render log viewer', async () => {
    await page.click('text="Terminal Logs"');
    await page.waitForTimeout(500);

    expect(await page.textContent('body')).toContain('System & Bridge Daemon Logs');
  });
});
