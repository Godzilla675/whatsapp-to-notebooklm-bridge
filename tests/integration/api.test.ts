import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import EventEmitter from 'events';
import { DatabaseManager } from '../../src/db/database.js';
import { MappingRepository } from '../../src/db/mappingRepository.js';
import { UploadRepository } from '../../src/db/uploadRepository.js';
import { SettingsRepository } from '../../src/db/settingsRepository.js';
import { LogRepository } from '../../src/db/logRepository.js';
import { BridgeController } from '../../src/bridge/bridgeController.js';
import { createApp } from '../../src/server/app.js';
import type { WhatsAppClient } from '../../src/whatsapp/client.js';
import type { QueueWorker } from '../../src/notebooklm/queueWorker.js';
import type { NotebookLmUploader } from '../../src/notebooklm/uploader.js';
import type { Express } from 'express';

const TEST_DB = path.resolve(process.cwd(), './data/test_api.db');

describe('REST API Endpoints (TDD)', () => {
  let dbManager: DatabaseManager;
  let mappingRepo: MappingRepository;
  let uploadRepo: UploadRepository;
  let settingsRepo: SettingsRepository;
  let logRepo: LogRepository;
  let mockWhatsAppClient: WhatsAppClient & EventEmitter;
  let mockQueueWorker: QueueWorker & EventEmitter;
  let mockUploader: NotebookLmUploader;
  let bridge: BridgeController;
  let app: Express;

  beforeEach(() => {
    if (fs.existsSync(TEST_DB)) {
      fs.unlinkSync(TEST_DB);
    }
    dbManager = new DatabaseManager(TEST_DB);
    dbManager.init();
    const db = dbManager.getDb();

    mappingRepo = new MappingRepository(db);
    uploadRepo = new UploadRepository(db);
    settingsRepo = new SettingsRepository(db);
    logRepo = new LogRepository(db);

    const mockGroups = [
      { id: '111@g.us', name: 'Group Alpha' },
      { id: '222@g.us', name: 'Group Beta' },
    ];

    mockWhatsAppClient = Object.assign(new EventEmitter(), {
      getStatus: vi.fn().mockReturnValue({ state: 'connected', user: { id: '12345:0@s.whatsapp.net', phone: '12345' } }),
      getGroups: vi.fn().mockReturnValue(mockGroups),
      syncGroups: vi.fn().mockResolvedValue(mockGroups),
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      requestPairingCode: vi.fn().mockResolvedValue('1234-5678'),
    }) as unknown as WhatsAppClient & EventEmitter;

    mockQueueWorker = Object.assign(new EventEmitter(), {
      start: vi.fn(),
      stop: vi.fn(),
      trigger: vi.fn(),
    }) as unknown as QueueWorker & EventEmitter;

    mockUploader = {
      verifySession: vi.fn().mockResolvedValue({ authenticated: true }),
      uploadPdf: vi.fn().mockResolvedValue({ success: true, sourceTitle: 'Test' }),
      getSessionManager: vi.fn().mockReturnValue({
        hasSession: vi.fn().mockReturnValue(true),
        saveCookiesAsStorageState: vi.fn(),
        getStorageStatePath: vi.fn().mockReturnValue('/fake/storage.json'),
        clearSession: vi.fn(),
      }),
    } as unknown as NotebookLmUploader;

    bridge = new BridgeController({
      mappingRepo,
      uploadRepo,
      settingsRepo,
      logRepo,
      whatsappClient: mockWhatsAppClient,
      queueWorker: mockQueueWorker,
    });

    app = createApp({
      mappingRepo,
      uploadRepo,
      settingsRepo,
      logRepo,
      whatsappClient: mockWhatsAppClient,
      queueWorker: mockQueueWorker,
      uploader: mockUploader,
      bridge,
    });
  });

  afterEach(() => {
    bridge.destroy();
    dbManager.close();
    if (fs.existsSync(TEST_DB)) {
      fs.unlinkSync(TEST_DB);
    }
  });

  it('GET /api/status - returns comprehensive system health', async () => {
    const res = await request(app).get('/api/status');
    expect(res.status).toBe(200);
    expect(res.body.whatsapp.state).toBe('connected');
    expect(res.body.queue).toBeDefined();
    expect(res.body.system).toBeDefined();
  });

  it('GET /api/whatsapp/groups - returns synced groups', async () => {
    const res = await request(app).get('/api/whatsapp/groups');
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(2);
    expect(res.body[0].name).toBe('Group Alpha');
  });

  it('POST /api/whatsapp/pair-code - requests 8-digit pairing code', async () => {
    const res = await request(app)
      .post('/api/whatsapp/pair-code')
      .send({ phoneNumber: '+1234567890' });
    expect(res.status).toBe(200);
    expect(res.body.pairingCode).toBe('1234-5678');
  });

  it('CRUD /api/mappings - creates, reads, updates, and deletes group mappings', async () => {
    // 1. Create mapping
    const createRes = await request(app)
      .post('/api/mappings')
      .send({
        whatsapp_group_id: '111@g.us',
        whatsapp_group_name: 'Group Alpha',
        notebook_id: 'nb-alpha-001',
        notebook_name: 'Alpha Notebook',
        auto_upload: 1,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.id).toBeDefined();
    const mappingId = createRes.body.id;

    // 2. List mappings
    const listRes = await request(app).get('/api/mappings');
    expect(listRes.status).toBe(200);
    expect(listRes.body.length).toBe(1);

    // 3. Update mapping
    const updateRes = await request(app)
      .put(`/api/mappings/${mappingId}`)
      .send({ notebook_name: 'Updated Alpha Notebook' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.notebook_name).toBe('Updated Alpha Notebook');

    // 4. Delete mapping
    const delRes = await request(app).delete(`/api/mappings/${mappingId}`);
    expect(delRes.status).toBe(200);

    const emptyList = await request(app).get('/api/mappings');
    expect(emptyList.body.length).toBe(0);
  });

  it('POST /api/settings - updates settings and Google cookies', async () => {
    const res = await request(app)
      .post('/api/settings')
      .send({
        google_cookies: 'SID=valid_sid; HSID=valid_hsid;',
        auto_purge_days: '14',
      });
    expect(res.status).toBe(200);
    expect(settingsRepo.get('google_cookies')).toBe('SID=valid_sid; HSID=valid_hsid;');
  });

  it('POST /api/settings/verify-google - tests Google NotebookLM connection', async () => {
    const res = await request(app).post('/api/settings/verify-google');
    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(true);
  });
});
