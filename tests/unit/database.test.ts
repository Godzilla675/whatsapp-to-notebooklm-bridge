import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { DatabaseManager } from '../../src/db/database.js';
import { MappingRepository } from '../../src/db/mappingRepository.js';
import { UploadRepository } from '../../src/db/uploadRepository.js';
import { SettingsRepository } from '../../src/db/settingsRepository.js';

const TEST_DB_PATH = path.resolve(process.cwd(), './data/test_bridge.db');

describe('Database & Repositories (TDD)', () => {
  let dbManager: DatabaseManager;
  let mappingRepo: MappingRepository;
  let uploadRepo: UploadRepository;
  let settingsRepo: SettingsRepository;

  beforeEach(() => {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
    const testDir = path.dirname(TEST_DB_PATH);
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    }

    dbManager = new DatabaseManager(TEST_DB_PATH);
    dbManager.init();
    const db = dbManager.getDb();

    mappingRepo = new MappingRepository(db);
    uploadRepo = new UploadRepository(db);
    settingsRepo = new SettingsRepository(db);
  });

  afterEach(() => {
    dbManager.close();
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  describe('MappingRepository', () => {
    it('should create and retrieve a group mapping', () => {
      const mapping = mappingRepo.create({
        whatsapp_group_id: '12345678@g.us',
        whatsapp_group_name: 'CS 101 Study Group',
        notebook_id: 'nb-abc-123',
        notebook_name: 'Computer Science Notes',
        is_active: 1,
        auto_upload: 1,
        filename_filter: '.*\\.pdf',
      });

      expect(mapping.id).toBeDefined();
      expect(mapping.whatsapp_group_id).toBe('12345678@g.us');

      const found = mappingRepo.findByGroupId('12345678@g.us');
      expect(found).toBeDefined();
      expect(found?.notebook_id).toBe('nb-abc-123');
    });

    it('should update mapping status and details', () => {
      const mapping = mappingRepo.create({
        whatsapp_group_id: '8888@g.us',
        whatsapp_group_name: 'Physics',
        notebook_id: 'nb-phys-1',
        notebook_name: 'Physics Notebook',
        is_active: 1,
        auto_upload: 1,
      });

      mappingRepo.update(mapping.id, {
        is_active: 0,
        notebook_name: 'Updated Physics Notebook',
      });

      const updated = mappingRepo.findById(mapping.id);
      expect(updated?.is_active).toBe(0);
      expect(updated?.notebook_name).toBe('Updated Physics Notebook');
    });

    it('should delete a mapping', () => {
      const mapping = mappingRepo.create({
        whatsapp_group_id: 'delete-me@g.us',
        whatsapp_group_name: 'Temporary',
        notebook_id: 'nb-tmp',
        notebook_name: 'Temp',
        is_active: 1,
        auto_upload: 1,
      });

      mappingRepo.delete(mapping.id);
      const found = mappingRepo.findById(mapping.id);
      expect(found).toBeNull();
    });
  });

  describe('UploadRepository', () => {
    it('should create an upload record and track status transitions', () => {
      const upload = uploadRepo.create({
        file_name: 'Lecture1.pdf',
        file_hash: 'hash-abc-123',
        file_size: 102400,
        source_group_id: 'group1@g.us',
        source_group_name: 'Group 1',
        sender_name: 'Alice',
        target_notebook_id: 'nb-123',
        file_path: '/tmp/Lecture1.pdf',
      });

      expect(upload.id).toBeDefined();
      expect(upload.status).toBe('queued');

      // Update to uploading
      uploadRepo.updateStatus(upload.id, 'uploading');
      let current = uploadRepo.findById(upload.id);
      expect(current?.status).toBe('uploading');

      // Update to completed
      uploadRepo.updateStatus(upload.id, 'completed');
      current = uploadRepo.findById(upload.id);
      expect(current?.status).toBe('completed');
      expect(current?.completed_at).toBeDefined();
    });

    it('should detect duplicate uploads via file hash', () => {
      uploadRepo.create({
        file_name: 'Duplicate.pdf',
        file_hash: 'same-hash-999',
        file_size: 5000,
        source_group_id: 'group1@g.us',
        source_group_name: 'Group 1',
        target_notebook_id: 'nb-123',
        file_path: '/tmp/Duplicate.pdf',
      });

      const duplicate = uploadRepo.findByHashAndGroup('same-hash-999', 'group1@g.us');
      expect(duplicate).toBeDefined();
      expect(duplicate?.file_name).toBe('Duplicate.pdf');
    });

    it('should compute queue statistics accurately', () => {
      uploadRepo.create({
        file_name: 'f1.pdf',
        file_hash: 'h1',
        file_size: 100,
        source_group_id: 'g1@g.us',
        source_group_name: 'G1',
        target_notebook_id: 'nb1',
        file_path: '/f1.pdf',
      });

      const u2 = uploadRepo.create({
        file_name: 'f2.pdf',
        file_hash: 'h2',
        file_size: 200,
        source_group_id: 'g1@g.us',
        source_group_name: 'G1',
        target_notebook_id: 'nb1',
        file_path: '/f2.pdf',
      });
      uploadRepo.updateStatus(u2.id, 'completed');

      const u3 = uploadRepo.create({
        file_name: 'f3.pdf',
        file_hash: 'h3',
        file_size: 300,
        source_group_id: 'g1@g.us',
        source_group_name: 'G1',
        target_notebook_id: 'nb1',
        file_path: '/f3.pdf',
      });
      uploadRepo.updateStatus(u3.id, 'failed', 'Network timeout');

      const stats = uploadRepo.getStats();
      expect(stats.queuedCount).toBe(1);
      expect(stats.completedCount).toBe(1);
      expect(stats.failedCount).toBe(1);
      expect(stats.totalProcessed).toBe(3);
    });
  });

  describe('SettingsRepository', () => {
    it('should set and get settings key-values', () => {
      settingsRepo.set('google_cookies', 'SID=test_cookie; HSID=test;');
      const value = settingsRepo.get('google_cookies');
      expect(value).toBe('SID=test_cookie; HSID=test;');

      const all = settingsRepo.getAll();
      expect(all.google_cookies).toBe('SID=test_cookie; HSID=test;');
    });
  });
});
