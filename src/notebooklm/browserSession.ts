import fs from 'fs';
import path from 'path';

export interface PlaywrightCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

export interface CookieDiagnosis {
  valid: boolean;
  presentKeys: string[];
  missingKeys: string[];
  format: 'json' | 'header' | 'empty' | 'invalid';
  issues: string[];
}

export const ESSENTIAL_GOOGLE_COOKIE_KEYS = [
  'SID',
  'HSID',
  'SSID',
  'APISID',
  'SAPISID',
  '__Secure-1PSID',
  '__Secure-3PSID',
  '__Secure-1PAPISID',
  '__Secure-3PAPISID',
];

export const PRIMARY_AUTH_KEYS = [
  '__Secure-1PSID',
  '__Secure-3PSID',
  'SID',
  'SAPISID',
];

function normalizeCookieArray(arr: unknown[], defaultDomain: string): PlaywrightCookie[] {
  const result: PlaywrightCookie[] = [];

  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const name = String(c.name || '').trim();
    const value = String(c.value || '').trim();
    if (!name) continue;

    let domain = String(c.domain || defaultDomain).trim();
    if (!domain.includes('.')) {
      domain = defaultDomain;
    }

    let sameSite: 'Strict' | 'Lax' | 'None' = 'None';
    if (c.sameSite) {
      const ss = String(c.sameSite).toLowerCase();
      if (ss === 'strict') sameSite = 'Strict';
      else if (ss === 'lax') sameSite = 'Lax';
      else sameSite = 'None';
    }

    result.push({
      name,
      value,
      domain,
      path: String(c.path || '/'),
      expires: typeof c.expires === 'number' ? c.expires : (typeof c.expirationDate === 'number' ? c.expirationDate : undefined),
      httpOnly: typeof c.httpOnly === 'boolean' ? c.httpOnly : true,
      secure: typeof c.secure === 'boolean' ? c.secure : true,
      sameSite,
    });
  }

  return result;
}

export function parseCookieString(
  input: string | unknown,
  defaultDomain = '.google.com'
): PlaywrightCookie[] {
  if (!input) return [];

  if (Array.isArray(input)) {
    return normalizeCookieArray(input, defaultDomain);
  }

  if (typeof input !== 'string') return [];
  const trimmed = input.trim();
  if (!trimmed) return [];

  // 1. Try parsing as JSON (from extensions like Cookie-Editor / EditThisCookie or storageState)
  if (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return normalizeCookieArray(parsed, defaultDomain);
      }
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.cookies)) {
        return normalizeCookieArray(parsed.cookies, defaultDomain);
      }
    } catch {
      // Fall through to header parsing
    }
  }

  // 2. Parse as standard HTTP Cookie header string
  const cookies: PlaywrightCookie[] = [];
  const parts = trimmed.split(/[\r\n;]+/);

  for (const part of parts) {
    const segment = part.trim();
    if (!segment) continue;

    const cleanSegment = segment.replace(/^cookie:\s*/i, '');
    const eqIdx = cleanSegment.indexOf('=');
    if (eqIdx === -1) continue;

    const name = cleanSegment.substring(0, eqIdx).trim();
    const value = cleanSegment.substring(eqIdx + 1).trim();

    if (name) {
      cookies.push({
        name,
        value,
        domain: defaultDomain,
        path: '/',
        secure: true,
        httpOnly: true,
      });
    }
  }

  return cookies;
}

export function validateGoogleCookies(cookieInput: string | unknown): boolean {
  if (!cookieInput) return false;

  const cookies = typeof cookieInput === 'string'
    ? parseCookieString(cookieInput)
    : (Array.isArray(cookieInput) ? normalizeCookieArray(cookieInput, '.google.com') : []);

  if (cookies.length === 0) return false;

  const cookieMap = new Map(cookies.map((c) => [c.name, c.value]));

  return PRIMARY_AUTH_KEYS.some((key) => {
    const val = cookieMap.get(key);
    return typeof val === 'string' && val.length > 5;
  });
}

export function diagnoseGoogleCookies(cookieInput: string | unknown): CookieDiagnosis {
  if (!cookieInput || (typeof cookieInput === 'string' && !cookieInput.trim())) {
    return {
      valid: false,
      presentKeys: [],
      missingKeys: [...PRIMARY_AUTH_KEYS],
      format: 'empty',
      issues: ['No cookies provided. Google authentication cookies are required.'],
    };
  }

  let format: 'json' | 'header' | 'invalid' = 'header';
  if (typeof cookieInput === 'string') {
    const trimmed = cookieInput.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        JSON.parse(trimmed);
        format = 'json';
      } catch {
        format = 'invalid';
      }
    }
  } else if (Array.isArray(cookieInput)) {
    format = 'json';
  }

  const cookies = parseCookieString(cookieInput);
  if (cookies.length === 0) {
    return {
      valid: false,
      presentKeys: [],
      missingKeys: [...PRIMARY_AUTH_KEYS],
      format: 'invalid',
      issues: ['Failed to parse any cookies from the input string or JSON.'],
    };
  }

  const cookieNames = new Set(cookies.map((c) => c.name));
  const presentKeys = ESSENTIAL_GOOGLE_COOKIE_KEYS.filter((k) => cookieNames.has(k));
  const missingKeys = PRIMARY_AUTH_KEYS.filter((k) => !cookieNames.has(k));
  const issues: string[] = [];

  const hasPrimaryAuth = PRIMARY_AUTH_KEYS.some((k) => cookieNames.has(k));
  if (!hasPrimaryAuth) {
    issues.push(
      'Missing core Google auth cookies (need at least __Secure-1PSID, __Secure-3PSID, SID, or SAPISID).'
    );
  }

  if (cookies.length < 3) {
    issues.push('Very few cookies detected. Ensure you copied all Google session cookies.');
  }

  return {
    valid: hasPrimaryAuth,
    presentKeys,
    missingKeys,
    format,
    issues,
  };
}

export class BrowserSessionManager {
  private storageStatePath: string;

  constructor(storageStatePath: string) {
    this.storageStatePath = storageStatePath;
  }

  public hasSession(): boolean {
    return fs.existsSync(this.storageStatePath);
  }

  public saveCookiesAsStorageState(cookieInput: string | PlaywrightCookie[]): void {
    const cookies = typeof cookieInput === 'string'
      ? parseCookieString(cookieInput)
      : normalizeCookieArray(cookieInput, '.google.com');

    const enrichedCookies: PlaywrightCookie[] = [];
    for (const c of cookies) {
      enrichedCookies.push(c);
      if (c.domain === '.google.com') {
        enrichedCookies.push({
          ...c,
          domain: 'notebooklm.google.com',
        });
      }
    }

    const storageState = {
      cookies: enrichedCookies,
      origins: [
        {
          origin: 'https://notebooklm.google.com',
          localStorage: [],
        },
        {
          origin: 'https://accounts.google.com',
          localStorage: [],
        },
      ],
    };

    const dir = path.dirname(this.storageStatePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(this.storageStatePath, JSON.stringify(storageState, null, 2), 'utf-8');
  }

  public getStorageStatePath(): string | null {
    if (this.hasSession()) {
      return this.storageStatePath;
    }
    return null;
  }

  public getStoredCookies(): PlaywrightCookie[] {
    if (!this.hasSession()) return [];
    try {
      const data = JSON.parse(fs.readFileSync(this.storageStatePath, 'utf-8'));
      return Array.isArray(data.cookies) ? data.cookies : [];
    } catch {
      return [];
    }
  }

  public clearSession(): void {
    if (this.hasSession()) {
      try {
        fs.unlinkSync(this.storageStatePath);
      } catch (err) {
        console.error('Failed to unlink storageState file:', err);
      }
    }
  }
}
