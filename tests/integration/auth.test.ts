import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import EventEmitter from 'events';
import { DatabaseManager } from '../../src/db/database.js';
import { MappingRepository } from '../../src/db/mappingRepository.js';
import { UploadRepository } from '../../src/db/uploadRepository.js';
import { SettingsRepository } from '../../src/db/settingsRepository.js';
import { LogRepository } from '../../src/db/logRepository.js';
import { AuthRepository } from '../../src/db/authRepository.js';
import { BridgeController } from '../../src/bridge/bridgeController.js';
import { createApp } from '../../src/server/app.js';
import type { WhatsAppClient } from '../../src/whatsapp/client.js';
import type { QueueWorker } from '../../src/notebooklm/queueWorker.js';
import type { NotebookLmUploader } from '../../src/notebooklm/uploader.js';
import type { Express } from 'express';

describe('Auth REST Endpoints & Protection (TDD)', () => {
  let dbManager: DatabaseManager;
  let authRepo: AuthRepository;
  let app: Express;
  let bridge: BridgeController;

  beforeEach(() => {
    dbManager = new DatabaseManager(':memory:');
    dbManager.init();
    const db = dbManager.getDb();

    const mappingRepo = new MappingRepository(db);
    const uploadRepo = new UploadRepository(db);
    const settingsRepo = new SettingsRepository(db);
    const logRepo = new LogRepository(db);
    authRepo = new AuthRepository(db, '159357258654');

    const mockWhatsAppClient = Object.assign(new EventEmitter(), {
      getStatus: () => ({ state: 'connected' }),
      getGroups: () => [],
      syncGroups: async () => [],
      connect: async () => {},
      disconnect: async () => {},
      requestPairingCode: async () => '1234',
    }) as unknown as WhatsAppClient & EventEmitter;

    const mockQueueWorker = Object.assign(new EventEmitter(), {
      start: () => {},
      stop: () => {},
      trigger: () => {},
    }) as unknown as QueueWorker & EventEmitter;

    const mockUploader = {
      verifySession: async () => ({ authenticated: true }),
      uploadPdf: async () => ({ success: true, sourceTitle: 'Doc' }),
      getSessionManager: () => ({
        hasSession: () => true,
        saveCookiesAsStorageState: () => {},
        getStorageStatePath: () => '/path',
        clearSession: () => {},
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
      authRepo,
      whatsappClient: mockWhatsAppClient,
      queueWorker: mockQueueWorker,
      uploader: mockUploader,
      bridge,
    });
  });

  afterEach(() => {
    bridge.destroy();
    dbManager.close();
  });

  it('POST /api/auth/login - rejects wrong password with 401', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ password: 'wrongpassword' });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/auth/login - accepts correct passcode 159357258654 and returns persistent token', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ password: '159357258654', deviceName: 'Android Pixel 8' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeDefined();
    expect(res.body.token.length).toBeGreaterThan(20);
  });

  it('Protected routes reject requests without token with 401', async () => {
    const res = await request(app).get('/api/status');
    expect(res.status).toBe(401);
    expect(res.body.authenticated).toBe(false);
  });

  it('Protected routes allow requests with valid Bearer token', async () => {
    // 1. Login to get token
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ password: '159357258654', deviceName: 'Laptop' });
    const token = loginRes.body.token;

    // 2. Call protected route
    const res = await request(app)
      .get('/api/status')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.whatsapp).toBeDefined();
  });

  it('GET /api/auth/check - validates existing token status', async () => {
    const session = authRepo.createSession('Test Device');
    const res = await request(app)
      .get('/api/auth/check')
      .set('Authorization', `Bearer ${session.token}`);
    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(true);
  });

  it('POST /api/auth/sessions/revoke-all - revokes all sessions', async () => {
    const s1 = authRepo.createSession('Device 1');
    const s2 = authRepo.createSession('Device 2');
    expect(authRepo.validateToken(s1.token)).toBe(true);
    expect(authRepo.validateToken(s2.token)).toBe(true);

    const res = await request(app)
      .post('/api/auth/sessions/revoke-all')
      .set('Authorization', `Bearer ${s1.token}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    expect(authRepo.validateToken(s1.token)).toBe(false);
    expect(authRepo.validateToken(s2.token)).toBe(false);
  });

  it('DELETE /api/auth/sessions/:token - revokes specific session', async () => {
    const s1 = authRepo.createSession('Device 1');
    const s2 = authRepo.createSession('Device 2');

    const res = await request(app)
      .delete(`/api/auth/sessions/${s2.token}`)
      .set('Authorization', `Bearer ${s1.token}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    expect(authRepo.validateToken(s1.token)).toBe(true);
    expect(authRepo.validateToken(s2.token)).toBe(false);
  });

  it('Responses include standard security headers', async () => {
    const res = await request(app).get('/api/auth/check');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });
});
