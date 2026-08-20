import type Database from 'better-sqlite3';
import crypto from 'crypto';

export interface SessionRecord {
  token: string;
  device_name?: string | null;
  ip_address?: string | null;
  created_at: string;
  last_seen_at: string;
}

export class AuthRepository {
  private masterPassword: string;

  constructor(private db: Database.Database, defaultPassword = '159357258654') {
    this.masterPassword = defaultPassword;
  }

  public verifyPassword(inputPassword: string): boolean {
    if (!inputPassword || typeof inputPassword !== 'string') return false;

    // Check against DB override if configured, else default master password
    const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
    const row = stmt.get('app_password') as { value: string } | undefined;
    const expected = row ? row.value : this.masterPassword;

    // Fixed-length SHA-256 digest comparison to prevent timing & length enumeration attacks
    const inputHash = crypto.createHash('sha256').update(inputPassword, 'utf8').digest();
    const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();

    return crypto.timingSafeEqual(inputHash, expectedHash);
  }

  public createSession(deviceName = 'Unknown Device', ipAddress = ''): SessionRecord {
    const token = crypto.randomBytes(32).toString('hex');

    const stmt = this.db.prepare(`
      INSERT INTO sessions (token, device_name, ip_address, created_at, last_seen_at)
      VALUES (?, ?, ?, datetime('now'), datetime('now'))
    `);

    stmt.run(token, deviceName, ipAddress);

    return this.getSession(token)!;
  }

  public validateToken(token: string): boolean {
    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      return false;
    }

    const stmt = this.db.prepare('SELECT * FROM sessions WHERE token = ?');
    const session = stmt.get(token) as SessionRecord | undefined;

    if (!session) {
      return false;
    }

    // Touch last_seen_at
    this.db.prepare("UPDATE sessions SET last_seen_at = datetime('now') WHERE token = ?").run(token);
    return true;
  }

  public getSession(token: string): SessionRecord | null {
    const stmt = this.db.prepare('SELECT * FROM sessions WHERE token = ?');
    return (stmt.get(token) as SessionRecord) || null;
  }

  public listSessions(): SessionRecord[] {
    const stmt = this.db.prepare('SELECT * FROM sessions ORDER BY last_seen_at DESC');
    return stmt.all() as SessionRecord[];
  }

  public revokeSession(token: string): boolean {
    const stmt = this.db.prepare('DELETE FROM sessions WHERE token = ?');
    const res = stmt.run(token);
    return res.changes > 0;
  }

  public revokeAllSessions(): void {
    this.db.prepare('DELETE FROM sessions').run();
  }
}
