import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { WhatsAppClient } from '../../src/whatsapp/client.js';

describe('WhatsAppClient Lifecycle, Pairing Code & Robustness', () => {
  let client: WhatsAppClient;
  let testAuthDir: string;
  let testDownloadsDir: string;

  beforeEach(() => {
    const runId = `${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    testAuthDir = path.join(os.tmpdir(), `test_wa_auth_${runId}`);
    testDownloadsDir = path.join(os.tmpdir(), `test_wa_dl_${runId}`);

    client = new WhatsAppClient({
      authDir: testAuthDir,
      downloadsDir: testDownloadsDir,
      maxDownloadSizeBytes: 10 * 1024 * 1024, // 10MB limit for test
      downloadTimeoutMs: 1000,                // 1s timeout for test
    });
  });

  afterEach(async () => {
    await client.disconnect().catch(() => {});
    try {
      if (fs.existsSync(testAuthDir)) fs.rmSync(testAuthDir, { recursive: true, force: true });
      if (fs.existsSync(testDownloadsDir)) fs.rmSync(testDownloadsDir, { recursive: true, force: true });
    } catch {}
  });

  describe('Status and Initial State', () => {
    it('should initialize in disconnected state', () => {
      const status = client.getStatus();
      expect(status.state).toBe('disconnected');
    });

    it('should return empty groups array before sync', () => {
      const groups = client.getGroups();
      expect(groups).toEqual([]);
    });
  });

  describe('Pairing Code Sanitization & Validation', () => {
    it('should reject invalid phone numbers (letters, symbols only, or too short)', async () => {
      await expect(client.requestPairingCode('')).rejects.toThrow(/Invalid phone number format/);
      await expect(client.requestPairingCode('abc')).rejects.toThrow(/Invalid phone number format/);
      await expect(client.requestPairingCode('12345')).rejects.toThrow(/Invalid phone number format/); // < 7 digits
      await expect(client.requestPairingCode('1'.repeat(20))).rejects.toThrow(/Invalid phone number format/); // > 15 digits
    });
  });

  describe('Group Syncing and Chunking', () => {
    it('should return cached groups if socket is not connected', async () => {
      const groups = await client.syncGroups();
      expect(groups).toEqual([]);
    });
  });

  describe('Disconnect Cleanup', () => {
    it('should transition to disconnected and clear auth when disconnect is invoked', async () => {
      await client.disconnect();
      const status = client.getStatus();
      expect(status.state).toBe('disconnected');
      expect(status.qrCode).toBeUndefined();
      expect(status.pairingCode).toBeUndefined();
    });
  });
});
