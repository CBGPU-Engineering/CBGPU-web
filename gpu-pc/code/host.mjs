// On Windows: the address people open. A signed ticket from the site lets the owner of the booking
// that is running now into their own closed VS Code; when the booking ends the link drops and the
// workspace is deleted.   node host.mjs   (listens on 127.0.0.1:3393, behind the tunnel)
// CBGPU_CODE_ORIGIN is the public address, for example https://code.cbgpu.com
import { createServer, request as ask } from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const origin = process.env.CBGPU_CODE_ORIGIN, publicHost = new URL(origin).host;
const WSL = 'C:/Program Files/WSL/wsl.exe', DISTRO = process.env.CBGPU_CODE_DISTRO || 'Ubuntu';
const bookingsFile = process.env.CBGPU_PC_BOOKINGS || path.join(homedir(), '.cbgpu-pc', 'bookings.json');
const keyFile = process.env.CBGPU_CODE_KEY_FILE || path.join(homedir(), '.cbgpu-gpu', 'code.key');
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600 });
const ticketKey = readFileSync(keyFile, 'utf8').trim();
const gatewayKey = randomBytes(32).toString('hex'); // new at every start, never leaves this computer
const ID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** The booking file is the truth: not running now means no access, whatever cookie someone holds. */
function readBookings() {
  try { return JSON.parse(readFileSync(bookingsFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
const active = id => { try { return readBookings().find(item => item.id === id && item.apps.includes('vscode') && item.start <= Date.now() && Date.now() < item.end); } catch { return undefined; } };

const sign = (kind, text) => createHmac('sha256', ticketKey).update(kind + ':' + text).digest('base64url');
function open(kind, value) {
  const [text = '', mac = ''] = String(value ?? '').split('.');
  const right = Buffer.from(sign(kind, text)), given = Buffer.from(mac);
  if (right.length !== given.length || !timingSafeEqual(right, given)) return null;
  try { return JSON.parse(Buffer.from(text, 'base64url').toString()); } catch { return null; }
}
const used = new Map();

function linux(args, input) {
  return new Promise(resolve => {
    const child = spawn(WSL, ['-d', DISTRO, '-u', 'root', '--cd', '/', '--exec', ...args], { windowsHide: true });
    let out = '', problem = '';
    child.stdout.on('data', c => { out += c; }); child.stderr.on('data', c => { problem += c; });
    child.on('error', error => resolve({ code: -1, out, problem: error.message }));
    child.on('close', code => resolve({ code, out, problem }));
    child.stdin.end(input ?? '');
  });
}
const session = (...args) => linux(['/opt/cbgpu/session.sh', ...args]);
const starting = new Map();
function start(id) {
  if (!starting.has(id)) starting.set(id, session('start', id).then(r => { if (r.code) console.log('start failed', r.code, r.problem.slice(-800)); return r.code === 0; }).finally(() => starting.delete(id)));
  return starting.get(id);
}

function gateway() {
  const child = spawn(WSL, ['-d', DISTRO, '-u', 'root', '--cd', '/', '--exec', '/opt/code-server/lib/node', '/opt/cbgpu/gateway.mjs'], { windowsHide: true });
  child.stdin.end(gatewayKey);
  child.stdout.on('data', c => console.log(String(c).trim())); child.stderr.on('data', c => console.log(String(c).trim()));
  child.on('error', error => console.log(error.message));
  child.on('close', () => setTimeout(gateway, 5000));
  process.on('exit', () => child.kill());
}

const live = new Set(); // { id, socket }
const visitor = request => { const id = open('session', /(?:^|; )__Host-code=([\w.-]+)/.exec(request.headers.cookie ?? '')?.[1])?.id; return ID.test(id ?? '') && active(id) ? id : null; };
function forward(request, id) {
  const headers = { ...request.headers, 'x-cbgpu-key': gatewayKey, 'x-cbgpu-session': id, 'x-forwarded-host': publicHost, 'x-forwarded-proto': 'https' };
  headers.cookie = (headers.cookie ?? '').split('; ').filter(one => !one.startsWith('__Host-code=')).join('; ');
  if (!headers.cookie) delete headers.cookie;
  return { host: '127.0.0.1', port: 3394, method: request.method, path: request.url, headers };
}
const page = (response, status, text) => {
  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  response.end(`<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VS Code</title><body style="font:16px sans-serif;padding:24px"><p>${text}</p>`);
};

const server = createServer(async (request, response) => {
  if (request.headers.host !== publicHost) { response.writeHead(403); return response.end(); }
  const url = new URL(request.url, origin);
  if (url.pathname === '/enter') {
    const given = url.searchParams.get('ticket'), ticket = open('ticket', given);
    for (const [old, until] of used) if (until < Date.now()) used.delete(old);
    if (!ticket || !(ticket.exp > Date.now()) || used.has(given) || !ID.test(ticket.id) || !active(ticket.id)) return page(response, 403, '지금은 열 수 없어요. 예약 화면에서 다시 열어 주세요.');
    used.set(given, ticket.exp);
    if (!await start(ticket.id)) return page(response, 503, 'VS Code를 켜지 못했어요. 잠시 후 다시 열어 주세요.');
    const text = Buffer.from(JSON.stringify({ id: ticket.id })).toString('base64url');
    response.writeHead(302, { Location: '/', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': `__Host-code=${text}.${sign('session', text)}; HttpOnly; Secure; SameSite=Lax; Path=/` });
    return response.end();
  }
  const id = visitor(request);
  if (!id) return page(response, 401, '예약 시간이 아니거나 연결이 끝났어요. 예약 화면에서 다시 열어 주세요.');
  if (request.headers.origin && request.headers.origin !== origin) { response.writeHead(403); return response.end(); }
  const out = ask(forward(request, id), answer => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); });
  out.on('error', () => { if (!response.headersSent) page(response, 502, 'VS Code에 연결하지 못했어요. 새로고침해 주세요.'); else response.end(); });
  response.on('close', () => out.destroy());
  request.pipe(out);
});

server.on('upgrade', (request, socket, head) => {
  socket.on('error', () => {});
  const id = request.headers.host === publicHost && request.headers.origin === origin ? visitor(request) : null;
  if (!id) return socket.destroy();
  const out = ask(forward(request, id));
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

let sweeping = false;
async function sweep() {
  for (const link of live) if (!active(link.id)) link.socket.destroy();
  if (sweeping) return;
  sweeping = true;
  try {
    const kept = new Set(readBookings().filter(item => item.end > Date.now()).map(item => item.id)); // unreadable file: throws, deletes nothing
    const listed = await session('list');
    if (listed.code === 0) for (const id of listed.out.split(/\s+/)) if (ID.test(id) && !kept.has(id)) { const r = await session('stop', id); console.log('removed', id, r.code); }
  } catch (error) { console.log('sweep: ' + error.message); }
  finally { sweeping = false; }
}

server.listen(3393, '127.0.0.1', () => { console.log('code host ready'); gateway(); setInterval(sweep, 15_000); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
