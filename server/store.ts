import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ChatMessage, GardenMode, WorldState } from '../shared/types.ts';
import type { Session } from './auth.ts';

export class WorldStore {
  private db: DatabaseSync;
  constructor(directory: string, mode: GardenMode = 'anniversary') {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(join(directory, mode + '.sqlite'));
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    this.db.exec('CREATE TABLE IF NOT EXISTS world (id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL); CREATE TABLE IF NOT EXISTS chat (id TEXT PRIMARY KEY, message TEXT NOT NULL, at INTEGER NOT NULL);');
    this.db.exec('CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, role TEXT NOT NULL, expires_at INTEGER NOT NULL);');
  }
  load(): WorldState | null {
    const row = this.db.prepare('SELECT snapshot FROM world WHERE id=1').get() as { snapshot: string } | undefined;
    if (!row) return null;
    try { return JSON.parse(row.snapshot) as WorldState; }
    catch { throw new Error('The saved garden could not be read. Restore a database backup before continuing.'); }
  }
  save(state: WorldState): void {
    this.db.prepare('INSERT INTO world(id,snapshot) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot').run(JSON.stringify(state));
  }
  history(): ChatMessage[] {
    const rows = this.db.prepare('SELECT message FROM (SELECT message,at FROM chat ORDER BY at DESC LIMIT 60) ORDER BY at ASC').all() as { message: string }[];
    return rows.map(row => JSON.parse(row.message) as ChatMessage);
  }
  addChat(message: ChatMessage): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('INSERT INTO chat(id,message,at) VALUES(?,?,?)').run(message.id, JSON.stringify(message), message.at);
      this.db.prepare('DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY at DESC LIMIT 100)').run();
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  registerSession(session: Session): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    this.db.prepare('INSERT INTO sessions(sid,role,expires_at) VALUES(?,?,?) ON CONFLICT(sid) DO UPDATE SET expires_at=excluded.expires_at').run(session.sid, session.role, session.exp);
  }
  sessionActive(session: Session): boolean {
    return Boolean(this.db.prepare('SELECT sid FROM sessions WHERE sid=? AND role=? AND expires_at>?').get(session.sid, session.role, Date.now()));
  }
  revokeSession(sid: string): void { this.db.prepare('DELETE FROM sessions WHERE sid=?').run(sid); }
  close(): void { this.db.close(); }
}
