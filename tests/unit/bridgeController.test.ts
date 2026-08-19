import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import EventEmitter from 'events';
import { DatabaseManager } from '../../src/db/database.js';
import { MappingRepository } from '../../src/db/mappingRepository.js';
import { UploadRepository } from '../../src/db/uploadRepository.js';
import { SettingsRepository } from '../../src/db/settingsRepository.js';
import { LogRepository } from '../../src/db/logRepository.js';
import { BridgeController } from '../../src/bridge/bridgeController.js';
import type { WhatsAppClient } from '../../src/whatsapp/client.js';
import type { QueueWorker } from '../../src/notebooklm/queueWorker.js';

const TEST_DB = path.resolve(process.cwd(), './data/test_bridge_ctrl.db');

describe('BridgeController (TDD)', () => {
  let dbManager: DatabaseManager;
  let mappingRepo: MappingRepository;
  let uploadRepo: UploadRepository;
  let settingsRepo: SettingsRepository;
  let logRepo: LogRepository;
  let mockWhatsAppClient: WhatsAppClient & EventEmitter;
  let mockQueueWorker: QueueWorker & EventEmitter;
  let bridge: BridgeController;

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

    mockWhatsAppClient = Object.assign(new EventEmitter(), {
      getStatus: vi.fn().mockReturnValue({ state: 'connected' }),
      getGroups: vi.fn().mockReturnValue([]),
      connect: vi.fn(),
      disconnect: vi.fn(),
    }) as unknown as WhatsAppClient & EventEmitter;

    mockQueueWorker = Object.assign(new EventEmitter(), {
      start: vi.fn(),
      stop: vi.fn(),
      trigger: vi.fn(),
    }) as unknown as QueueWorker & EventEmitter;

    bridge = new BridgeController({
      mappingRepo,
      uploadRepo,
      settingsRepo,
      logRepo,
      whatsappClient: mockWhatsAppClient,
      queueWorker: mockQueueWorker,
    });
  });

  afterEach(() => {
    bridge.destroy();
    dbManager.close();
    if (fs.existsSync(TEST_DB)) {
      fs.unlinkSync(TEST_DB);
    }
  });

  it('should automatically queue incoming PDF if active mapping exists for the group', async () => {
    // 1. Create mapping
    mappingRepo.create({
      whatsapp_group_id: 'group123@g.us',
      whatsapp_group_name: 'Biology 101',
      notebook_id: 'nb-bio-456',
      notebook_name: 'Bio Notebook',
      is_active: 1,
      auto_upload: 1,
    });

    const pdfBuffer = Buffer.from('Mock PDF Content');
    const fakeFilePath = '/tmp/BioLecture.pdf';

    // 2. Simulate WhatsApp incoming PDF event
    mockWhatsAppClient.emit('pdf_received', {
      metadata: {
        messageId: 'msg_001',
        groupId: 'group123@g.us',
        senderName: 'Prof Smith',
        fileName: 'BioLecture.pdf',
        fileSize: pdfBuffer.length,
        mimetype: 'application/pdf',
        timestamp: Date.now(),
        filePath: fakeFilePath,
      },
      buffer: pdfBuffer,
      groupName: 'Biology 101',
    });

    // Verify record queued in DB
    const list = uploadRepo.list();
    expect(list.total).toBe(1);
    expect(list.items[0].file_name).toBe('BioLecture.pdf');
    expect(list.items[0].target_notebook_id).toBe('nb-bio-456');
    expect(list.items[0].status).toBe('queued');
    expect(mockQueueWorker.trigger).toHaveBeenCalled();
  });

  it('should ignore incoming PDF if group is not mapped or mapping is disabled', async () => {
    mappingRepo.create({
      whatsapp_group_id: 'inactive_group@g.us',
      whatsapp_group_name: 'Inactive',
      notebook_id: 'nb-none',
      notebook_name: 'None',
      is_active: 0, // Disabled
      auto_upload: 1,
    });

    mockWhatsAppClient.emit('pdf_received', {
      metadata: {
        messageId: 'msg_002',
        groupId: 'unmapped@g.us',
        fileName: 'Ignored.pdf',
        fileSize: 100,
        mimetype: 'application/pdf',
        timestamp: Date.now(),
        filePath: '/tmp/Ignored.pdf',
      },
      buffer: Buffer.from('PDF'),
      groupName: 'Unmapped Group',
    });

    const list = uploadRepo.list();
    expect(list.total).toBe(0);
    expect(mockQueueWorker.trigger).not.toHaveBeenCalled();
  });

  it('should ignore duplicate files when deduplication matches', async () => {
    mappingRepo.create({
      whatsapp_group_id: 'group_dup@g.us',
      whatsapp_group_name: 'Dup Group',
      notebook_id: 'nb-dup',
      notebook_name: 'Dup NB',
      is_active: 1,
      auto_upload: 1,
    });

    const buffer = Buffer.from('Identical Content');

    // First event
    mockWhatsAppClient.emit('pdf_received', {
      metadata: {
        messageId: 'm1',
        groupId: 'group_dup@g.us',
        fileName: 'First.pdf',
        fileSize: buffer.length,
        mimetype: 'application/pdf',
        timestamp: Date.now(),
        filePath: '/tmp/First.pdf',
      },
      buffer,
      groupName: 'Dup Group',
    });

    // Second event with same content/hash
    mockWhatsAppClient.emit('pdf_received', {
      metadata: {
        messageId: 'm2',
        groupId: 'group_dup@g.us',
        fileName: 'Second.pdf',
        fileSize: buffer.length,
        mimetype: 'application/pdf',
        timestamp: Date.now(),
        filePath: '/tmp/Second.pdf',
      },
      buffer,
      groupName: 'Dup Group',
    });

    const list = uploadRepo.list();
    expect(list.total).toBe(1); // Only 1 record created
  });
});
