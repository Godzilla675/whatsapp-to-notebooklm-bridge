import fs from 'fs';
import path from 'path';

export interface PlaywrightCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

export function parseCookieString(cookieString: string, defaultDomain = '.google.com'): PlaywrightCookie[] {
  if (!cookieString || typeof cookieString !== 'string') return [];

  const cookies: PlaywrightCookie[] = [];
  const parts = cookieString.split(';');

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;

    const name = trimmed.substring(0, eqIdx).trim();
    const value = trimmed.substring(eqIdx + 1).trim();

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

export function validateGoogleCookies(cookieString: string): boolean {
  if (!cookieString || typeof cookieString !== 'string') return false;

  const essentialKeys = [
    'SID',
    'HSID',
    'SSID',
    'APISID',
    'SAPISID',
    '__Secure-1PSID',
    '__Secure-3PSID',
  ];

  return essentialKeys.some((key) => {
    const regex = new RegExp(`(?:^|;\\s*)${key}=([^;]+)`, 'i');
    return regex.test(cookieString);
  });
}

export class BrowserSessionManager {
  private storageStatePath: string;

  constructor(storageStatePath: string) {
    this.storageStatePath = storageStatePath;
  }

  public hasSession(): boolean {
    return fs.existsSync(this.storageStatePath);
  }

  public saveCookiesAsStorageState(cookieString: string): void {
    const cookies = parseCookieString(cookieString);
    const storageState = {
      cookies,
      origins: [
        {
          origin: 'https://notebooklm.google.com',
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

  public clearSession(): void {
    if (this.hasSession()) {
      fs.unlinkSync(this.storageStatePath);
    }
  }
}
