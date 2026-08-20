import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  safeReadJsonFile,
  safeWriteJsonFile,
  safeDeleteFile,
  safeClearAuthDir,
  hasExistingAuth,
  useSafeAuthState,
} from '../../src/whatsapp/authState.js';

describe('WhatsApp AuthState Manager (Robustness & Resilience)', () => {
  let testAuthDir: string;

  beforeEach(() => {
    testAuthDir = path.join(os.tmpdir(), `baileys_auth_test_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    if (!fs.existsSync(testAuthDir)) {
      fs.mkdirSync(testAuthDir, { recursive: true });
    }
  });

  afterEach(async () => {
    await safeClearAuthDir(testAuthDir);
    try {
      if (fs.existsSync(testAuthDir)) {
        fs.rmSync(testAuthDir, { recursive: true, force: true });
      }
    } catch {}
  });

  it('should safely write and read JSON files', async () => {
    const filePath = path.join(testAuthDir, 'test.json');
    const data = { foo: 'bar', timestamp: 123456789, buffer: Buffer.from('hello') };

    await safeWriteJsonFile(filePath, data);
    expect(fs.existsSync(filePath)).toBe(true);

    const readData = await safeReadJsonFile<typeof data>(filePath);
    expect(readData).not.toBeNull();
    expect(readData?.foo).toBe('bar');
    expect(readData?.timestamp).toBe(123456789);
  });

  it('should handle corrupted or 0-byte JSON files gracefully without throwing', async () => {
    const emptyFilePath = path.join(testAuthDir, 'empty.json');
    fs.writeFileSync(emptyFilePath, '');

    const corruptFilePath = path.join(testAuthDir, 'corrupt.json');
    fs.writeFileSync(corruptFilePath, '{ invalid json string %%%');

    const emptyRes = await safeReadJsonFile(emptyFilePath);
    expect(emptyRes).toBeNull();

    const corruptRes = await safeReadJsonFile(corruptFilePath);
    expect(corruptRes).toBeNull();
  });

  it('should correctly detect if existing valid auth exists', async () => {
    expect(hasExistingAuth(testAuthDir)).toBe(false);

    const credsPath = path.join(testAuthDir, 'creds.json');
    fs.writeFileSync(credsPath, JSON.stringify({ registrationId: 12345 }));

    expect(hasExistingAuth(testAuthDir)).toBe(true);
  });

  it('should initialize useSafeAuthState and persist/retrieve keys', async () => {
    const { state, saveCreds, clearAuth } = await useSafeAuthState(testAuthDir);

    expect(state.creds).toBeDefined();
    expect(state.creds.registrationId).toBeDefined();

    // Save creds
    await saveCreds();
    expect(fs.existsSync(path.join(testAuthDir, 'creds.json'))).toBe(true);

    // Set signal key
    await state.keys.set({
      'pre-key': {
        '1': { keyPair: { public: Buffer.from('pub'), private: Buffer.from('priv') }, keyId: 1 },
      },
    });

    // Get signal key
    const retrieved = await state.keys.get('pre-key', ['1']);
    expect(retrieved['1']).toBeDefined();

    // Clear auth
    await clearAuth();
    expect(fs.existsSync(path.join(testAuthDir, 'creds.json'))).toBe(false);
  });
});
