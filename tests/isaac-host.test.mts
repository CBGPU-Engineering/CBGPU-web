// The gate of the rented spaces, run for real against a stand-in space.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const home = mkdtempSync(path.join(tmpdir(), 'isaac-')), run = path.join(home, 'run'), bookings = path.join(home, 'bookings.json'), key = path.join(home, 'key'), calls = path.join(home, 'calls'), tool = path.join(home, 'tool.sh');
const PORT = 33930 + process.pid % 60, id = randomUUID(), later = randomUUID(), other = randomUUID(), waiting = randomUUID(), owner = randomUUID();
writeFileSync(key, 'k'.repeat(64)); writeFileSync(calls, '');
writeFileSync(tool, `echo "$@" >> ${calls}\n[ "$1" = list ] && echo "${id} ${owner} running"\nexit 0\n`);
const book = (end: number) => writeFileSync(bookings, JSON.stringify([
  { id, owner, start: Date.now() - 1000, end, apps: ['isaac'], code: '123456' }, { id: other, owner, start: Date.now() - 1000, end, apps: ['isaac'], code: '654321' }, { id: waiting, owner, start: Date.now() - 1000, end, apps: ['isaac'], code: '111111', state: 'pending' }, { id: later, owner, start: Date.now() + 3_600_000, end: Date.now() + 7_200_000, apps: ['isaac'] }]));
book(Date.now() + 60_000);
mkdirSync(path.join(run, id), { recursive: true });
let seen = '';
const space = createServer((r, s) => { seen = String(r.headers.cookie); s.end('inside'); }).on('upgrade', (_, socket) => { socket.on('error', () => {}); socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'); });
await new Promise<void>(done => space.listen(path.join(run, id, 'code.sock'), done));
const host = spawn(process.execPath, ['gpu-pc/isaac/host.mjs'], { env: { ...process.env, CBGPU_SPACE_PORT: String(PORT), CBGPU_SPACE_RUN: run, CBGPU_SPACE_TOOL: 'bash ' + tool, CBGPU_SPACE_SWEEP_MS: '200', CBGPU_PC_BOOKINGS: bookings, CBGPU_CODE_KEY_FILE: key, CBGPU_CODE_ORIGIN: 'https://code.test', CBGPU_ISAAC_ORIGIN: 'https://isaac.test' } });
await new Promise(done => host.stdout.once('data', done));
after(() => { host.kill(); space.close(); space.closeAllConnections(); rmSync(home, { recursive: true, force: true }); });

const ticket = (value: object, secret = 'k'.repeat(64)) => { const text = Buffer.from(JSON.stringify({ id, app: 'vscode', exp: Date.now() + 60_000, once: randomUUID(), ...value })).toString('base64url'); return text + '.' + createHmac('sha256', secret).update('ticket:' + text).digest('base64url'); };
const get = (url: string, headers: Record<string, string> = {}, name = 'code.test') => new Promise<{ status: number; cookie: string; body: string }>((done, fail) => request({ port: PORT, path: url, headers: { host: name, ...headers } }, r => { let body = ''; r.on('data', c => { body += c; }); r.on('end', () => done({ status: r.statusCode!, cookie: String(r.headers['set-cookie'] ?? '').split(';')[0], body })); }).on('error', fail).end());
const post = (pass: string, code: string, origin = 'https://code.test') => new Promise<{ status: number; cookie: string; body: string }>((done, fail) => { const r = request({ port: PORT, path: '/enter', method: 'POST', headers: { host: 'code.test', origin, 'content-type': 'application/x-www-form-urlencoded' } }, a => { let body = ''; a.on('data', c => { body += c; }); a.on('end', () => done({ status: a.statusCode!, cookie: String(a.headers['set-cookie'] ?? '').split(';')[0], body })); }).on('error', fail); r.end(new URLSearchParams({ pass, code }).toString()); });
const passOf = (body: string) => /name="pass" value="([^"]+)"/.exec(body)![1];
const enter = async () => post(passOf((await get('/enter?ticket=' + ticket({}))).body), '123456');
const upgrade = (headers: Record<string, string>) => new Promise<import('node:net').Socket | null>(done => request({ port: PORT, path: '/', headers: { host: 'code.test', connection: 'Upgrade', upgrade: 'websocket', ...headers } }).on('upgrade', (_, socket) => done(socket)).on('response', () => done(null)).on('error', () => done(null)).end());

test('only a valid, unused ticket for a booking that runs now opens a space', async () => {
  assert.equal((await get('/')).status, 401);
  for (const bad of ['x', ticket({}, 'other'), ticket({ exp: Date.now() - 1 }), ticket({ id: later }), ticket({ id: waiting }), ticket({ id: randomUUID() }), ticket({ app: 'isaac' })]) assert.equal((await get('/enter?ticket=' + bad)).status, 403);
  assert.ok(!readFileSync(calls, 'utf8').includes('start'));
  const good = ticket({});
  const asked = await get('/enter?ticket=' + good);
  assert.equal(asked.status, 200);
  assert.equal(asked.cookie, ''); // a ticket alone is not enough: the password comes first
  const pass = passOf(asked.body);
  assert.equal((await post(pass, '123456', 'https://evil.test')).status, 403);
  assert.equal((await post('x.y', '123456')).status, 403);
  const missed = await post(pass, '000000');
  assert.equal(missed.status, 403); assert.equal(missed.cookie, '');
  assert.ok(!readFileSync(calls, 'utf8').includes('start'));
  const entered = await post(pass, '123456');
  assert.equal(entered.status, 303);
  assert.ok(readFileSync(calls, 'utf8').includes(`start ${id} ${owner}`));
  assert.equal((await get('/enter?ticket=' + good)).status, 403); // once
  const inside = await get('/', { cookie: entered.cookie + '; sb-cbgpu-auth-token=secret; vscode-tkn=1' });
  assert.equal(inside.body, 'inside');
  assert.equal(seen, 'vscode-tkn=1'); // neither the pass nor the CBGPU login enters the space
  assert.equal((await get('/', { cookie: entered.cookie }, 'isaac.test')).status, 401); // a pass is for one tab
  assert.equal((await get('/', { cookie: entered.cookie }, 'evil.test')).status, 403);
  assert.equal((await get('/', { cookie: entered.cookie, origin: 'https://evil.test' })).status, 403);
});

test('five wrong passwords block even the right one', async () => {
  const pass = passOf((await get('/enter?ticket=' + ticket({ id: other }))).body);
  for (let i = 0; i < 5; i++) assert.equal((await post(pass, '000000')).status, 403);
  assert.equal((await post(pass, '654321')).status, 429);
  assert.equal((await enter()).status, 303); // other bookings are not affected
});

test('when the booking ends, the open link drops and the space is closed', async () => {
  const { cookie } = await enter();
  assert.equal(await upgrade({ cookie, origin: 'https://evil.test' }), null);
  assert.equal(await upgrade({ cookie }), null);
  const socket = await upgrade({ cookie, origin: 'https://code.test' });
  assert.ok(socket);
  const closed = new Promise(done => socket.on('close', done)); socket.on('error', () => {}); socket.resume();
  book(Date.now() - 1);
  await closed;
  assert.equal((await get('/', { cookie })).status, 401);
  for (let i = 0; i < 30 && !readFileSync(calls, 'utf8').includes('stop ' + id); i++) await new Promise(done => setTimeout(done, 100));
  assert.ok(readFileSync(calls, 'utf8').includes('stop ' + id));
});
