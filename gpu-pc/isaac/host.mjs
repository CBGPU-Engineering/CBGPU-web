// The two addresses people open, VS Code and Isaac Sim. A signed ticket from the site plus that booking's own
// password (new for every booking, shown to its owner only) opens the owner's space; when the booking ends the links drop and the space
// is closed. The files stay on that person's disk.   node host.mjs   (127.0.0.1:3393, behind the tunnel)
import { createServer, request as ask } from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PORT = Number(process.env.CBGPU_SPACE_PORT || 3393);
const SOCKETS = process.env.CBGPU_SPACE_RUN || '/run/cbgpu-isaac';
const TOOL = process.env.CBGPU_SPACE_TOOL?.split(' ') ?? ['sudo', '-n', '/opt/cbgpu/isaac/session.sh'];
const bookingsFile = process.env.CBGPU_PC_BOOKINGS || path.join(homedir(), '.cbgpu-pc', 'bookings.json');
const keyFile = process.env.CBGPU_CODE_KEY_FILE || path.join(homedir(), '.cbgpu-gpu', 'code.key');
/** Public address -> what it shows and its socket inside the space. */
const DOORS = new Map([
  [process.env.CBGPU_CODE_ORIGIN, { name: 'VS Code', app: 'vscode', socket: 'code.sock' }],
  [process.env.CBGPU_ISAAC_ORIGIN, { name: 'Isaac Sim', app: 'isaac', socket: 'screen.sock' }],
].filter(([origin]) => origin).map(([origin, door]) => [new URL(origin).host, { ...door, origin }]));

if (!existsSync(keyFile)) { mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 }); writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600 }); }
const ticketKey = readFileSync(keyFile, 'utf8').trim();
const ID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** The booking file is the truth: not running now means no access, whatever cookie someone holds. */
function readBookings() {
  try { return JSON.parse(readFileSync(bookingsFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
const active = id => { try { return readBookings().find(item => item.id === id && !item.state && item.apps.includes('isaac') && item.start <= Date.now() && Date.now() < item.end); } catch { return undefined; } };

const sign = (kind, text) => createHmac('sha256', ticketKey).update(kind + ':' + text).digest('base64url');
function open(kind, value) {
  const [text = '', mac = ''] = String(value ?? '').split('.');
  const right = Buffer.from(sign(kind, text)), given = Buffer.from(mac);
  if (right.length !== given.length || !timingSafeEqual(right, given)) return null;
  try { return JSON.parse(Buffer.from(text, 'base64url').toString()); } catch { return null; }
}
const used = new Map();
/** Wrong passwords per booking: after TRIES of them, none is accepted for a while. */
const TRIES = 5, PAUSE = 5 * 60_000, wrong = new Map();
const locked = id => { const w = wrong.get(id); if (w && w.until < Date.now()) wrong.delete(id); return (wrong.get(id)?.count ?? 0) >= TRIES; };
function rightCode(booking, given) {
  const want = Buffer.from(sign('code', String(booking.code))), got = Buffer.from(sign('code', String(given ?? '').trim()));
  if (/^\d{6}$/.test(booking.code ?? '') && timingSafeEqual(want, got)) { wrong.delete(booking.id); return true; }
  wrong.set(booking.id, { count: (wrong.get(booking.id)?.count ?? 0) + 1, until: Date.now() + PAUSE });
  return false;
}
async function form(request) {
  let text = '';
  for await (const part of request) { text += part; if (text.length > 4096) return new URLSearchParams(); }
  return new URLSearchParams(text);
}

function session(...args) {
  return new Promise(resolve => {
    const child = spawn(TOOL[0], [...TOOL.slice(1), ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', problem = '';
    child.stdout.on('data', c => { out += c; }); child.stderr.on('data', c => { problem += c; });
    child.on('error', error => resolve({ code: -1, out, problem: error.message }));
    child.on('close', code => resolve({ code, out, problem }));
  });
}
const starting = new Map();
function start({ id, owner }) {
  if (!starting.has(id)) starting.set(id, session('start', id, owner).then(r => { if (r.code) console.log('start failed', r.code, r.problem.slice(-800)); return r.code === 0; }).finally(() => starting.delete(id)));
  return starting.get(id);
}

const live = new Set(); // { id, socket }
const cookie = /(?:^|; )__Host-space=([\w.-]+)/;
function visitor(request, door) {
  const pass = open('session', cookie.exec(request.headers.cookie ?? '')?.[1]);
  return pass?.app === door.app && ID.test(pass.id ?? '') && active(pass.id) ? pass.id : null;
}
function forward(request, id, door) {
  const headers = { ...request.headers, 'x-forwarded-host': request.headers.host, 'x-forwarded-proto': 'https' };
  // The CBGPU login is a cookie for all of cbgpu.com. Programs in the space must never see it: only VS Code's own pass.
  headers.cookie = (headers.cookie ?? '').split('; ').filter(one => /^(?:vscode|code-server)[\w.-]*=/.test(one)).join('; ');
  delete headers.authorization;
  if (!headers.cookie) delete headers.cookie;
  return { socketPath: path.join(SOCKETS, id, door.socket), method: request.method, path: request.url, headers };
}
const page = (response, status, title, text) => {
  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  response.end(`<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px sans-serif;padding:24px"><p>${text}</p>`);
};

/** The password page. Its hidden pass says which booking it is for, and lasts ten minutes. */
function askCode(response, door, id, status = 200, problem = '') {
  const text = Buffer.from(JSON.stringify({ id, app: door.app, exp: Date.now() + 600_000 })).toString('base64url');
  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" });
  response.end(`<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${door.name}</title>
<style>:root{color-scheme:light dark}body{font:16px sans-serif;display:grid;place-items:center;min-height:90vh;margin:0}form{width:min(20rem,86vw);display:grid;gap:12px}h1{font-size:1.4rem;margin:0}p{margin:0}input,button{font:inherit;min-height:48px;border-radius:12px;border:1px solid #8888;padding:0 14px;box-sizing:border-box;width:100%}input{font-size:1.4rem;letter-spacing:.3em;text-align:center}button{background:#2563eb;color:#fff;border:0;font-weight:700}</style>
<form method="post" action="/enter"><h1>${door.name}</h1><label for="code">예약 화면에 나온 비밀번호 6자리를 입력해 주세요.</label>
<input type="hidden" name="pass" value="${text}.${sign('form', text)}"><input id="code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required autofocus>
<p role="alert">${problem}</p><button>들어가기</button></form>`);
}

const server = createServer(async (request, response) => {
  const door = DOORS.get(request.headers.host);
  if (!door) { response.writeHead(403); return response.end(); }
  const url = new URL(request.url, door.origin);
  if (url.pathname === '/enter' && request.method === 'POST') {
    if (request.headers.origin !== door.origin) { response.writeHead(403); return response.end(); }
    const sent = await form(request).catch(() => new URLSearchParams()), pass = open('form', sent.get('pass'));
    const booking = pass && pass.exp > Date.now() && pass.app === door.app && ID.test(pass.id) ? active(pass.id) : undefined;
    if (!booking) return page(response, 403, door.name, '지금은 열 수 없어요. 예약 화면에서 다시 열어 주세요.');
    if (locked(booking.id)) return askCode(response, door, booking.id, 429, '여러 번 틀렸어요. 5분 뒤에 다시 입력해 주세요.');
    if (!rightCode(booking, sent.get('code'))) return askCode(response, door, booking.id, 403, '비밀번호가 달라요. 예약 화면에서 확인해 주세요.');
    if (!await start(booking)) return page(response, 503, door.name, '공간을 켜지 못했어요. 잠시 후 예약 화면에서 다시 열어 주세요.');
    const text = Buffer.from(JSON.stringify({ id: booking.id, app: door.app })).toString('base64url');
    response.writeHead(303, { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': `__Host-space=${text}.${sign('session', text)}; HttpOnly; Secure; SameSite=Lax; Path=/` });
    return response.end();
  }
  if (url.pathname === '/enter') {
    const given = url.searchParams.get('ticket'), ticket = open('ticket', given);
    for (const [old, until] of used) if (until < Date.now()) used.delete(old);
    const booking = ticket && ticket.exp > Date.now() && ticket.app === door.app && !used.has(given) && ID.test(ticket.id) ? active(ticket.id) : undefined;
    if (!booking) return page(response, 403, door.name, '지금은 열 수 없어요. 예약 화면에서 다시 열어 주세요.');
    used.set(given, ticket.exp);
    return askCode(response, door, booking.id);
  }
  const id = visitor(request, door);
  if (!id) return page(response, 401, door.name, '예약 시간이 아니거나 연결이 끝났어요. 예약 화면에서 다시 열어 주세요.');
  if (request.headers.origin && request.headers.origin !== door.origin) { response.writeHead(403); return response.end(); }
  const out = ask(forward(request, id, door), answer => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); });
  out.on('error', () => { if (!response.headersSent) page(response, 502, door.name, `${door.name}에 연결하지 못했어요. 예약 화면에서 다시 열어 주세요.`); else response.end(); });
  response.on('close', () => out.destroy());
  request.pipe(out);
});

server.on('upgrade', (request, socket, head) => {
  socket.on('error', () => {});
  const door = DOORS.get(request.headers.host);
  const id = door && request.headers.origin === door.origin ? visitor(request, door) : null;
  if (!id) return socket.destroy();
  socket.setNoDelay(true);
  const out = ask(forward(request, id, door));
  out.on('upgrade', (answer, inner, first) => {
    const lines = ['HTTP/1.1 101 Switching Protocols'];
    for (let i = 0; i < answer.rawHeaders.length; i += 2) lines.push(`${answer.rawHeaders[i]}: ${answer.rawHeaders[i + 1]}`);
    socket.write(lines.join('\r\n') + '\r\n\r\n');
    if (first.length) socket.write(first);
    if (head.length) inner.write(head);
    const link = { id, socket }; live.add(link);
    inner.on('error', () => {}); inner.on('close', () => socket.destroy());
    socket.on('close', () => { live.delete(link); inner.destroy(); });
    inner.pipe(socket).pipe(inner);
  });
  out.on('response', () => socket.destroy());
  out.on('error', () => socket.destroy());
  out.end();
});

let sweeping = false, tidied = 0;
async function sweep() {
  for (const link of live) if (!active(link.id)) link.socket.destroy();
  if (sweeping) return;
  sweeping = true;
  try {
    const kept = readBookings().filter(item => item.end > Date.now()); // unreadable file: throws, closes nothing
    const listed = await session('list');
    if (listed.code === 0) for (const line of listed.out.split('\n')) {
      const id = line.split(' ')[0];
      if (ID.test(id) && !active(id)) { const r = await session('stop', id); console.log('closed', id, r.code); }
    }
    if (Date.now() - tidied > 6 * 3_600_000) {
      const r = await session('tidy', ...new Set(kept.map(item => item.owner).filter(owner => ID.test(owner))));
      tidied = Date.now();
      if (r.out || r.code) console.log('tidy', r.code, r.out.trim(), r.problem.trim());
    }
  } catch (error) { console.log('sweep: ' + error.message); }
  finally { sweeping = false; }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!DOORS.size) throw new Error('set CBGPU_CODE_ORIGIN and CBGPU_ISAAC_ORIGIN');
  server.listen(PORT, '127.0.0.1', () => { console.log('space host ready'); setInterval(sweep, Number(process.env.CBGPU_SPACE_SWEEP_MS || 15_000)); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
}
