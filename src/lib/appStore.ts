import 'server-only';
// Published apps and their data: one SQLite file on the hosting computer.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

type Statement = { run(...values: unknown[]): { changes: number | bigint }; get(...values: unknown[]): any; all(...values: unknown[]): any[] };
type Database = { exec(sql: string): void; prepare(sql: string): Statement };

export const MAX_APPS_PER_OWNER = 20;
export const MAX_ROWS_PER_APP = 1000;
export const MAX_ITEM = 4000;

let database: Database | undefined;
function db(): Database {
  if (database) return database;
  const directory = process.env.CBGPU_APPS_DIR || path.join(homedir(), '.cbgpu-apps');
  mkdirSync(directory, { recursive: true });
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as unknown as { DatabaseSync: new (file: string) => Database };
  database = new DatabaseSync(path.join(directory, 'apps.db'));
  database.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS apps(id TEXT PRIMARY KEY, owner TEXT NOT NULL, html TEXT NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rows(id TEXT PRIMARY KEY, app TEXT NOT NULL, collection TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS rows_by_app ON rows(app, collection, created);`);
  try { database.exec("ALTER TABLE apps ADD COLUMN server TEXT NOT NULL DEFAULT ''"); } catch { /* already there */ }
  return database;
}

const newId = () => randomBytes(8).toString('hex');

/** Creates an app, or replaces the page of the caller's own app and keeps its data. */
export function publishApp(owner: string, html: string, id?: string, server = ''): string | null {
  if (id) {
    const done = db().prepare('UPDATE apps SET html=?, server=?, updated=? WHERE id=? AND owner=?').run(html, server, Date.now(), id, owner);
    return done.changes ? id : null;
  }
  if (db().prepare('SELECT COUNT(*) AS n FROM apps WHERE owner=?').get(owner).n >= MAX_APPS_PER_OWNER) return null;
  const created = newId();
  db().prepare('INSERT INTO apps(id, owner, html, updated, server) VALUES(?,?,?,?,?)').run(created, owner, html, Date.now(), server);
  return created;
}

export const appServer = (id: string): string => db().prepare('SELECT server FROM apps WHERE id=?').get(id)?.server ?? '';

export function appHtml(id: string): string | null {
  return db().prepare('SELECT html FROM apps WHERE id=?').get(id)?.html ?? null;
}

const item = (row: { id: string; data: string; created: number }) => ({ ...JSON.parse(row.data), id: row.id, createdAt: row.created });

export function listRows(app: string, collection: string) {
  return db().prepare('SELECT id, data, created FROM rows WHERE app=? AND collection=? ORDER BY created, rowid').all(app, collection).map(item);
}

export function addRow(app: string, collection: string, data: object) {
  if (db().prepare('SELECT COUNT(*) AS n FROM rows WHERE app=?').get(app).n >= MAX_ROWS_PER_APP) return null;
  const row = { id: newId(), data: JSON.stringify(data), created: Date.now() };
  db().prepare('INSERT INTO rows(id, app, collection, data, created) VALUES(?,?,?,?,?)').run(row.id, app, collection, row.data, row.created);
  return item(row);
}

export function updateRow(app: string, collection: string, id: string, patch: object) {
  const row = db().prepare('SELECT id, data, created FROM rows WHERE id=? AND app=? AND collection=?').get(id, app, collection);
  if (!row) return null;
  const data = JSON.stringify({ ...JSON.parse(row.data), ...patch });
  if (data.length > MAX_ITEM) return null;
  db().prepare('UPDATE rows SET data=? WHERE id=?').run(data, id);
  return item({ ...row, data });
}

export function removeRow(app: string, collection: string, id: string) {
  db().prepare('DELETE FROM rows WHERE id=? AND app=? AND collection=?').run(id, app, collection);
}
