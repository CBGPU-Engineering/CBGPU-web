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
  database.exec('CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, data TEXT NOT NULL, app TEXT, updated INTEGER NOT NULL)');
  for (const column of ['rev INTEGER NOT NULL DEFAULT 1', 'code TEXT', 'busyBy TEXT', 'busyName TEXT', 'busyUntil INTEGER NOT NULL DEFAULT 0']) {
    try { database.exec('ALTER TABLE projects ADD COLUMN ' + column); } catch { /* already there */ }
  }
  database.exec('CREATE TABLE IF NOT EXISTS members(project TEXT NOT NULL, user TEXT NOT NULL, PRIMARY KEY(project, user))');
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

export const MAX_PROJECTS_PER_OWNER = 100;
export const MAX_MEMBERS = 10;

/** The saved work if this person owns it or was invited to it. */
function access(user: string, id: string) {
  return db().prepare('SELECT * FROM projects WHERE id=? AND (owner=? OR id IN (SELECT project FROM members WHERE user=?))').get(id, user, user) as
    { id: string; owner: string; data: string; rev: number; code: string | null; busyBy: string | null; busyName: string | null; busyUntil: number } | undefined;
}

/** Own and shared work, plus published apps that have no saved work yet (made before saving existed). */
export function listProjects(user: string) {
  const saved = db().prepare('SELECT id, title, app, updated, owner, code FROM projects WHERE owner=? OR id IN (SELECT project FROM members WHERE user=?)').all(user, user);
  const used = new Set(saved.map(row => row.app));
  const published = db().prepare('SELECT id, html, updated FROM apps WHERE owner=?').all(user).filter(row => !used.has(row.id))
    .map(row => ({ id: row.id, updated: row.updated, owner: user, code: null, title: /<title>([^<]{1,80})/i.exec(row.html)?.[1].trim() || '배포한 앱' }));
  return [...saved, ...published].sort((a, b) => b.updated - a.updated)
    .map(row => ({ id: row.id as string, title: row.title as string, updated: row.updated as number, shared: row.owner !== user || !!row.code }));
}

export function readProject(user: string, id: string) {
  const row = access(user, id);
  if (row) return { data: row.data, app: null, rev: row.rev, mine: row.owner === user, code: row.owner === user ? row.code : null, shared: row.owner !== user || !!row.code, busy: row.busyUntil > Date.now() && row.busyBy !== user ? row.busyName : null };
  const app = db().prepare('SELECT id, html, server FROM apps WHERE id=? AND owner=?').get(id, user);
  return app ? { data: null, app: app as { id: string; html: string; server: string }, rev: 0, mine: true, code: null, shared: false, busy: null } : null;
}

/** 'stale' means someone else saved first, so nothing was overwritten. */
export function saveProject(user: string, id: string | undefined, rev: number, title: string, data: string, app: string | null): { id: string; rev: number } | 'stale' | null {
  const row = id ? access(user, id) : undefined;
  if (row) {
    if (row.rev !== rev) return 'stale';
    db().prepare('UPDATE projects SET title=?, data=?, app=COALESCE(?, app), rev=rev+1, updated=? WHERE id=?').run(title, data, app, Date.now(), row.id);
    return { id: row.id, rev: rev + 1 };
  }
  if (db().prepare('SELECT COUNT(*) AS n FROM projects WHERE owner=?').get(user).n >= MAX_PROJECTS_PER_OWNER) return null;
  const created = newId();
  db().prepare('INSERT INTO projects(id, owner, title, data, app, updated) VALUES(?,?,?,?,?,?)').run(created, user, title, data, app, Date.now());
  return { id: created, rev: 1 };
}

/** The code others type to join. Only the owner can make one. */
export function inviteCode(user: string, id: string): string | null {
  const row = db().prepare('SELECT code FROM projects WHERE id=? AND owner=?').get(id, user);
  if (!row) return null;
  const code = row.code ?? randomBytes(6).toString('hex');
  db().prepare('UPDATE projects SET code=? WHERE id=?').run(code, id);
  return code;
}

export function joinProject(user: string, code: string): string | null {
  const row = db().prepare('SELECT id, owner FROM projects WHERE code=?').get(code);
  if (!row) return null;
  if (row.owner !== user && !access(user, row.id)) {
    if (db().prepare('SELECT COUNT(*) AS n FROM members WHERE project=?').get(row.id).n >= MAX_MEMBERS) return null;
    db().prepare('INSERT INTO members(project, user) VALUES(?,?)').run(row.id, user);
  }
  return row.id;
}

export function stopSharing(user: string, id: string) {
  if (!db().prepare('UPDATE projects SET code=NULL WHERE id=? AND owner=?').run(id, user).changes) return;
  db().prepare('DELETE FROM members WHERE project=?').run(id);
}

/** One person builds at a time. The claim lapses by itself if their page disappears. */
export function setBusy(user: string, name: string, id: string, on: boolean): boolean {
  const row = access(user, id);
  if (!row) return false;
  if (row.busyUntil > Date.now() && row.busyBy !== user) return false;
  db().prepare('UPDATE projects SET busyBy=?, busyName=?, busyUntil=? WHERE id=?').run(user, name, on ? Date.now() + 12 * 60_000 : 0, id);
  return true;
}

/** Whose app a publish from this shared work belongs to. */
export const projectOwner = (user: string, id: string): string | null => access(user, id)?.owner ?? null;
