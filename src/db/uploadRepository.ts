import type Database from 'better-sqlite3';
import { UploadRecord, UploadStatus } from '../types.js';

export class UploadRepository {
  constructor(private db: Database.Database) {}

  public create(data: {
    file_name: string;
    file_hash: string;
    file_size: number;
    source_group_id: string;
    source_group_name: string;
    sender_name?: string;
    target_notebook_id: string;
    file_path: string;
  }): UploadRecord {
    const stmt = this.db.prepare(`
      INSERT INTO uploads (
        file_name,
        file_hash,
        file_size,
        source_group_id,
        source_group_name,
        sender_name,
        target_notebook_id,
        status,
        file_path,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, datetime('now'))
    `);

    const result = stmt.run(
      data.file_name,
      data.file_hash,
      data.file_size,
      data.source_group_id,
      data.source_group_name,
      data.sender_name ?? null,
      data.target_notebook_id,
      data.file_path
    );

    return this.findById(Number(result.lastInsertRowid))!;
  }

  public findById(id: number): UploadRecord | null {
    const stmt = this.db.prepare('SELECT * FROM uploads WHERE id = ?');
    return (stmt.get(id) as UploadRecord) || null;
  }

  public findByHashAndGroup(hash: string, groupId: string): UploadRecord | null {
    const stmt = this.db.prepare('SELECT * FROM uploads WHERE file_hash = ? AND source_group_id = ? LIMIT 1');
    return (stmt.get(hash, groupId) as UploadRecord) || null;
  }

  public updateStatus(id: number, status: UploadStatus, errorMessage?: string | null): UploadRecord | null {
    if (status === 'completed') {
      const stmt = this.db.prepare(`
        UPDATE uploads 
        SET status = ?, completed_at = datetime('now'), error_message = NULL 
        WHERE id = ?
      `);
      stmt.run(status, id);
    } else if (status === 'failed') {
      const stmt = this.db.prepare(`
        UPDATE uploads 
        SET status = ?, error_message = ? 
        WHERE id = ?
      `);
      stmt.run(status, errorMessage ?? 'Unknown upload failure', id);
    } else if (status === 'uploading') {
      const stmt = this.db.prepare(`
        UPDATE uploads 
        SET status = ?, attempts = attempts + 1 
        WHERE id = ?
      `);
      stmt.run(status, id);
    } else {
      const stmt = this.db.prepare(`UPDATE uploads SET status = ? WHERE id = ?`);
      stmt.run(status, id);
    }

    return this.findById(id);
  }

  public list(options?: {
    status?: UploadStatus;
    groupId?: string;
    limit?: number;
    offset?: number;
  }): { items: UploadRecord[]; total: number } {
    const limit = options?.limit ?? 50;
    const offset = options?.offset ?? 0;
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (options?.status) {
      conditions.push('status = ?');
      values.push(options.status);
    }
    if (options?.groupId) {
      conditions.push('source_group_id = ?');
      values.push(options.groupId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    
    const countStmt = this.db.prepare(`SELECT COUNT(*) as count FROM uploads ${whereClause}`);
    const totalResult = countStmt.get(...values) as { count: number };
    const total = totalResult ? totalResult.count : 0;

    const listStmt = this.db.prepare(`
      SELECT * FROM uploads 
      ${whereClause} 
      ORDER BY created_at DESC 
      LIMIT ? OFFSET ?
    `);
    const items = listStmt.all(...values, limit, offset) as UploadRecord[];

    return { items, total };
  }

  public getNextQueued(): UploadRecord | null {
    const stmt = this.db.prepare(`
      SELECT * FROM uploads 
      WHERE status = 'queued' 
      ORDER BY created_at ASC 
      LIMIT 1
    `);
    return (stmt.get() as UploadRecord) || null;
  }

  public claimNextQueued(): UploadRecord | null {
    const selectStmt = this.db.prepare(`
      SELECT id FROM uploads 
      WHERE status = 'queued' 
      ORDER BY created_at ASC 
      LIMIT 1
    `);
    
    const updateStmt = this.db.prepare(`
      UPDATE uploads 
      SET status = 'uploading', attempts = attempts + 1 
      WHERE id = ? AND status = 'queued'
    `);

    const claimTx = this.db.transaction(() => {
      const row = selectStmt.get() as { id: number } | undefined;
      if (!row) return null;
      const res = updateStmt.run(row.id);
      if (res.changes === 0) return null;
      return this.findById(row.id);
    });

    return claimTx();
  }

  public getStats(): {
    queuedCount: number;
    uploadingCount: number;
    completedCount: number;
    failedCount: number;
    totalProcessed: number;
  } {
    const stmt = this.db.prepare(`
      SELECT 
        SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) as queuedCount,
        SUM(CASE WHEN status = 'uploading' THEN 1 ELSE 0 END) as uploadingCount,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completedCount,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failedCount,
        COUNT(*) as totalProcessed
      FROM uploads
    `);

    const result = stmt.get() as Record<string, number | null>;
    return {
      queuedCount: result?.queuedCount ?? 0,
      uploadingCount: result?.uploadingCount ?? 0,
      completedCount: result?.completedCount ?? 0,
      failedCount: result?.failedCount ?? 0,
      totalProcessed: result?.totalProcessed ?? 0,
    };
  }

  public retry(id: number): UploadRecord | null {
    const stmt = this.db.prepare(`
      UPDATE uploads 
      SET status = 'queued', error_message = NULL 
      WHERE id = ?
    `);
    stmt.run(id);
    return this.findById(id);
  }
}
