import fs from 'fs';
import path from 'path';
import type { AuthenticationCreds, AuthenticationState, SignalDataTypeMap } from '@whiskeysockets/baileys';
import { initAuthCreds, proto, BufferJSON } from '@whiskeysockets/baileys';

/**
 * Robust WhatsApp Multi-File Auth State Manager.
 * Features:
 * - Safe JSON parsing (handles corrupted / 0-byte files without crashing)
 * - Atomic write operations (prevents file corruption on abrupt restart)
 * - Windows-safe retry logic for file locking (EBUSY / EPERM)
 * - Session verification and self-healing key store
 */

const MAX_FILE_RETRIES = 5;
const RETRY_DELAY_MS = 50;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Safe file read with JSON parsing using Baileys BufferJSON reviver
 */
export async function safeReadJsonFile<T = unknown>(filePath: string): Promise<T | null> {
  if (!fs.existsSync(filePath)) {
    return null;
  }

  for (let attempt = 1; attempt <= MAX_FILE_RETRIES; attempt++) {
    try {
      const content = await fs.promises.readFile(filePath, { encoding: 'utf-8' });
      if (!content || !content.trim()) {
        return null;
      }
      return JSON.parse(content, BufferJSON.reviver) as T;
    } catch (err: any) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM') && attempt < MAX_FILE_RETRIES) {
        await delay(RETRY_DELAY_MS * attempt);
        continue;
      }
      if (err instanceof SyntaxError) {
        console.warn(`[AuthState] Corrupted JSON file detected at ${filePath}. Ignoring invalid file.`);
        return null;
      }
      console.warn(`[AuthState] Failed to read ${filePath}: ${err.message}`);
      return null;
    }
  }
  return null;
}

/**
 * Safe atomic file write with retries for Windows locks
 */
export async function safeWriteJsonFile(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    await fs.promises.mkdir(dir, { recursive: true });
  }

  const jsonString = JSON.stringify(data, BufferJSON.replacer, 2);
  const tempPath = `${filePath}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;

  for (let attempt = 1; attempt <= MAX_FILE_RETRIES; attempt++) {
    try {
      await fs.promises.writeFile(tempPath, jsonString, { encoding: 'utf-8' });
      await fs.promises.rename(tempPath, filePath);
      return;
    } catch (err: any) {
      try {
        if (fs.existsSync(tempPath)) {
          await fs.promises.unlink(tempPath);
        }
      } catch {}

      if ((err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EEXIST') && attempt < MAX_FILE_RETRIES) {
        await delay(RETRY_DELAY_MS * attempt);
        continue;
      }

      try {
        await fs.promises.writeFile(filePath, jsonString, { encoding: 'utf-8' });
        return;
      } catch (fallbackErr: any) {
        if (attempt === MAX_FILE_RETRIES) {
          console.error(`[AuthState] Failed to write file ${filePath} after ${MAX_FILE_RETRIES} attempts:`, fallbackErr.message);
          throw fallbackErr;
        }
        await delay(RETRY_DELAY_MS * attempt);
      }
    }
  }
}

/**
 * Safe file deletion with retries
 */
export async function safeDeleteFile(filePath: string): Promise<void> {
  if (!fs.existsSync(filePath)) return;

  for (let attempt = 1; attempt <= MAX_FILE_RETRIES; attempt++) {
    try {
      await fs.promises.unlink(filePath);
      return;
    } catch (err: any) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM') && attempt < MAX_FILE_RETRIES) {
        await delay(RETRY_DELAY_MS * attempt);
        continue;
      }
      return;
    }
  }
}

/**
 * Safe directory cleanup with retry
 */
export async function safeClearAuthDir(dirPath: string): Promise<void> {
  if (!fs.existsSync(dirPath)) return;

  for (let attempt = 1; attempt <= MAX_FILE_RETRIES; attempt++) {
    try {
      const files = await fs.promises.readdir(dirPath);
      for (const file of files) {
        const fullPath = path.join(dirPath, file);
        try {
          const stat = await fs.promises.stat(fullPath);
          if (stat.isDirectory()) {
            await safeClearAuthDir(fullPath);
          } else {
            await safeDeleteFile(fullPath);
          }
        } catch {}
      }
      return;
    } catch (err: any) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM') && attempt < MAX_FILE_RETRIES) {
        await delay(RETRY_DELAY_MS * attempt);
        continue;
      }
      console.warn(`[AuthState] Warning during auth dir cleanup (${dirPath}): ${err.message}`);
      return;
    }
  }
}

/**
 * Fix key filename formatting for cross-platform filesystems
 */
function fixFileName(name: string): string {
  return name.replace(/\//g, '__').replace(/:/g, '-');
}

/**
 * Check whether a valid credentials file exists in auth directory
 */
export function hasExistingAuth(authDir: string): boolean {
  try {
    const credsPath = path.join(authDir, 'creds.json');
    if (!fs.existsSync(credsPath)) return false;
    const stat = fs.statSync(credsPath);
    return stat.size > 10;
  } catch {
    return false;
  }
}

/**
 * Robust WhatsApp Multi-File Auth State Provider
 */
export async function useSafeAuthState(authDir: string): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  clearAuth: () => Promise<void>;
}> {
  if (!fs.existsSync(authDir)) {
    fs.mkdirSync(authDir, { recursive: true });
  }

  const credsPath = path.join(authDir, 'creds.json');

  let creds: AuthenticationCreds = (await safeReadJsonFile<AuthenticationCreds>(credsPath)) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
          const data: { [id: string]: any } = {};
          for (const id of ids) {
            const fileName = fixFileName(`${type}-${id}.json`);
            const filePath = path.join(authDir, fileName);
            const value = await safeReadJsonFile<any>(filePath);
            if (value) {
              if (type === 'app-state-sync-key' && value) {
                data[id] = proto.Message.AppStateSyncKeyData.fromObject(value) as any;
              } else {
                data[id] = value;
              }
            }
          }
          return data as { [id: string]: SignalDataTypeMap[T] };
        },
        set: async (data: any) => {
          const writePromises: Promise<void>[] = [];
          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              const fileName = fixFileName(`${category}-${id}.json`);
              const filePath = path.join(authDir, fileName);

              if (value) {
                writePromises.push(safeWriteJsonFile(filePath, value));
              } else {
                writePromises.push(safeDeleteFile(filePath));
              }
            }
          }
          await Promise.all(writePromises);
        },
      },
    },
    saveCreds: async () => {
      await safeWriteJsonFile(credsPath, creds);
    },
    clearAuth: async () => {
      await safeClearAuthDir(authDir);
    },
  };
}
