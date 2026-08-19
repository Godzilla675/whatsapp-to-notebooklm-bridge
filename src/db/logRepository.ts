import type Database from 'better-sqlite3';
import { SystemLog } from '../types.js';

export class LogRepository {
  constructor(private db: Database.Database) {}

  public log(
    level: SystemLog['level'],
    category: SystemLog['category'],
    message: string,
    details?: string | null
  ): void {
    const stmt = this.db.prepare(`
      INSERT INTO logs (level, category, message, details, timestamp)
      VALUES (?, ?, ?, ?, datetime('now'))
    `);
    stmt.run(level, category, message, details ?? null);
  }

  public getRecent(limit = 100): SystemLog[] {
    const stmt = this.db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?');
    return stmt.all(limit) as SystemLog[];
  }

  public clear(): void {
    this.db.prepare('DELETE FROM logs').run();
  }
}
