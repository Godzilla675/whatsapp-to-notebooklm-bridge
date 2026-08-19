import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { DatabaseManager } from '../../src/db/database.js';
import { AuthRepository } from '../../src/db/authRepository.js';

const TEST_DB = path.resolve(process.cwd(), './data/test_auth.db');

describe('AuthRepository (TDD)', () => {
  let dbManager: DatabaseManager;
  let authRepo: AuthRepository;

  beforeEach(() => {
    if (fs.existsSync(TEST_DB)) {
      fs.unlinkSync(TEST_DB);
    }
    dbManager = new DatabaseManager(TEST_DB);
    dbManager.init();
    const db = dbManager.getDb();
    authRepo = new AuthRepository(db, '159357258654');
  });

  afterEach(() => {
    dbManager.close();
    if (fs.existsSync(TEST_DB)) {
      fs.unlinkSync(TEST_DB);
    }
  });

  it('should verify password correctly against master password', () => {
    expect(authRepo.verifyPassword('159357258654')).toBe(true);
    expect(authRepo.verifyPassword('wrong_password')).toBe(false);
    expect(authRepo.verifyPassword('')).toBe(false);
  });

  it('should create persistent session token for authenticated device', () => {
    const session = authRepo.createSession('Chrome on Android Phone', '192.168.1.50');
    expect(session.token).toBeDefined();
    expect(session.token.length).toBeGreaterThan(20);
    expect(session.device_name).toBe('Chrome on Android Phone');

    const isValid = authRepo.validateToken(session.token);
    expect(isValid).toBe(true);
  });

  it('should return false for non-existent or invalid token', () => {
    expect(authRepo.validateToken('invalid_token_12345')).toBe(false);
    expect(authRepo.validateToken('')).toBe(false);
  });

  it('should update last_seen_at timestamp when validating token', () => {
    const session = authRepo.createSession('iPhone 15', '10.0.0.1');
    const valid = authRepo.validateToken(session.token);
    expect(valid).toBe(true);

    const retrieved = authRepo.getSession(session.token);
    expect(retrieved?.last_seen_at).toBeDefined();
  });

  it('should revoke session token on logout', () => {
    const session = authRepo.createSession('MacBook Pro', '127.0.0.1');
    expect(authRepo.validateToken(session.token)).toBe(true);

    const revoked = authRepo.revokeSession(session.token);
    expect(revoked).toBe(true);
    expect(authRepo.validateToken(session.token)).toBe(false);
  });
});
