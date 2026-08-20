import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  parseCookieString,
  validateGoogleCookies,
  diagnoseGoogleCookies,
  BrowserSessionManager,
} from '../../src/notebooklm/browserSession.js';

const TEST_STORAGE_PATH = path.resolve(process.cwd(), './data/test_storage_state.json');

describe('BrowserSession & Cookie Management', () => {
  afterEach(() => {
    if (fs.existsSync(TEST_STORAGE_PATH)) {
      fs.unlinkSync(TEST_STORAGE_PATH);
    }
  });

  describe('parseCookieString', () => {
    it('should parse Cookie header string', () => {
      const headerStr = 'Cookie: SID=sid_12345; __Secure-1PSID=psid_secure; HSID=hsid_val';
      const cookies = parseCookieString(headerStr);
      expect(cookies.length).toBe(3);
      expect(cookies.find((c) => c.name === 'SID')?.value).toBe('sid_12345');
      expect(cookies.find((c) => c.name === '__Secure-1PSID')?.value).toBe('psid_secure');
    });

    it('should parse JSON array string from Cookie-Editor / EditThisCookie', () => {
      const jsonArr = JSON.stringify([
        {
          name: 'SID',
          value: 'sid_json_val',
          domain: '.google.com',
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'lax',
        },
        {
          name: '__Secure-1PSID',
          value: 'psid_json_val',
          domain: 'notebooklm.google.com',
          path: '/',
          secure: true,
          httpOnly: true,
        },
      ]);

      const cookies = parseCookieString(jsonArr);
      expect(cookies.length).toBe(2);
      expect(cookies[0].name).toBe('SID');
      expect(cookies[0].value).toBe('sid_json_val');
      expect(cookies[0].sameSite).toBe('Lax');
      expect(cookies[1].name).toBe('__Secure-1PSID');
      expect(cookies[1].domain).toBe('notebooklm.google.com');
    });

    it('should parse Playwright storageState JSON string', () => {
      const storageState = JSON.stringify({
        cookies: [
          {
            name: 'SAPISID',
            value: 'sapisid_token',
            domain: '.google.com',
            path: '/',
            secure: true,
            httpOnly: false,
          },
        ],
        origins: [],
      });

      const cookies = parseCookieString(storageState);
      expect(cookies.length).toBe(1);
      expect(cookies[0].name).toBe('SAPISID');
      expect(cookies[0].value).toBe('sapisid_token');
    });

    it('should return empty array for empty or invalid input', () => {
      expect(parseCookieString('')).toEqual([]);
      expect(parseCookieString('   ')).toEqual([]);
      expect(parseCookieString(null as unknown as string)).toEqual([]);
    });
  });

  describe('validateGoogleCookies', () => {
    it('should return true when primary Google auth tokens exist', () => {
      expect(validateGoogleCookies('SID=12345678; HSID=abcdefgh')).toBe(true);
      expect(validateGoogleCookies('__Secure-1PSID=secure_token_12345')).toBe(true);
      expect(validateGoogleCookies('SAPISID=sapisid_valid_token')).toBe(true);
    });

    it('should return false for invalid or missing tokens', () => {
      expect(validateGoogleCookies('')).toBe(false);
      expect(validateGoogleCookies('other_cookie=xyz')).toBe(false);
      expect(validateGoogleCookies('SID=1')).toBe(false); // too short
    });
  });

  describe('diagnoseGoogleCookies', () => {
    it('should diagnose valid cookies with present keys', () => {
      const diag = diagnoseGoogleCookies('SID=abcdef123456; __Secure-1PSID=sec_token_999; HSID=hsid_val');
      expect(diag.valid).toBe(true);
      expect(diag.format).toBe('header');
      expect(diag.presentKeys).toContain('SID');
      expect(diag.presentKeys).toContain('__Secure-1PSID');
      expect(diag.issues.length).toBe(0);
    });

    it('should report missing core keys when invalid cookies supplied', () => {
      const diag = diagnoseGoogleCookies('some_random_cookie=value12345');
      expect(diag.valid).toBe(false);
      expect(diag.issues.length).toBeGreaterThan(0);
      expect(diag.issues[0]).toContain('Missing core Google auth cookies');
    });

    it('should handle empty input diagnosis', () => {
      const diag = diagnoseGoogleCookies('');
      expect(diag.valid).toBe(false);
      expect(diag.format).toBe('empty');
      expect(diag.issues[0]).toContain('No cookies provided');
    });
  });

  describe('BrowserSessionManager', () => {
    let sessionManager: BrowserSessionManager;

    beforeEach(() => {
      sessionManager = new BrowserSessionManager(TEST_STORAGE_PATH);
    });

    it('should save cookies and duplicate for notebooklm domain', () => {
      sessionManager.saveCookiesAsStorageState('SID=test_sid_val_123; __Secure-1PSID=test_psid_val');
      expect(sessionManager.hasSession()).toBe(true);

      const stored = sessionManager.getStoredCookies();
      expect(stored.length).toBeGreaterThanOrEqual(2);

      const notebookLmCookie = stored.find((c) => c.domain === 'notebooklm.google.com' && c.name === 'SID');
      expect(notebookLmCookie).toBeDefined();

      const rawFile = JSON.parse(fs.readFileSync(TEST_STORAGE_PATH, 'utf-8'));
      expect(rawFile.origins.length).toBe(2);
      expect(rawFile.origins[0].origin).toBe('https://notebooklm.google.com');
    });

    it('should clear session properly', () => {
      sessionManager.saveCookiesAsStorageState('SID=test_sid');
      expect(sessionManager.hasSession()).toBe(true);

      sessionManager.clearSession();
      expect(sessionManager.hasSession()).toBe(false);
      expect(sessionManager.getStorageStatePath()).toBeNull();
    });
  });
});
