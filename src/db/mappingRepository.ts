import type Database from 'better-sqlite3';
import { GroupMapping } from '../types.js';

export class MappingRepository {
  constructor(private db: Database.Database) {}

  public create(data: {
    whatsapp_group_id: string;
    whatsapp_group_name: string;
    notebook_id: string;
    notebook_name: string;
    is_active?: number;
    auto_upload?: number;
    filename_filter?: string | null;
  }): GroupMapping {
    const stmt = this.db.prepare(`
      INSERT INTO mappings (
        whatsapp_group_id,
        whatsapp_group_name,
        notebook_id,
        notebook_name,
        is_active,
        auto_upload,
        filename_filter,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);

    const result = stmt.run(
      data.whatsapp_group_id,
      data.whatsapp_group_name,
      data.notebook_id,
      data.notebook_name,
      data.is_active ?? 1,
      data.auto_upload ?? 1,
      data.filename_filter ?? null
    );

    return this.findById(Number(result.lastInsertRowid))!;
  }

  public findById(id: number): GroupMapping | null {
    const stmt = this.db.prepare('SELECT * FROM mappings WHERE id = ?');
    return (stmt.get(id) as GroupMapping) || null;
  }

  public findByGroupId(groupId: string): GroupMapping | null {
    const stmt = this.db.prepare('SELECT * FROM mappings WHERE whatsapp_group_id = ?');
    return (stmt.get(groupId) as GroupMapping) || null;
  }

  public list(): GroupMapping[] {
    const stmt = this.db.prepare('SELECT * FROM mappings ORDER BY created_at DESC');
    return stmt.all() as GroupMapping[];
  }

  public update(
    id: number,
    data: Partial<{
      whatsapp_group_name: string;
      notebook_id: string;
      notebook_name: string;
      is_active: number;
      auto_upload: number;
      filename_filter: string | null;
    }>
  ): GroupMapping | null {
    const fields: string[] = [];
    const values: unknown[] = [];

    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    }

    if (fields.length === 0) return this.findById(id);

    fields.push("updated_at = datetime('now')");
    values.push(id);

    const query = `UPDATE mappings SET ${fields.join(', ')} WHERE id = ?`;
    this.db.prepare(query).run(...values);

    return this.findById(id);
  }

  public delete(id: number): boolean {
    const stmt = this.db.prepare('DELETE FROM mappings WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }
}
