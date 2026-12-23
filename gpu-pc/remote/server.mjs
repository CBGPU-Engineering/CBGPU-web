// Remote Isaac Sim without any window on this computer:
//   Isaac Sim (headless, official streaming) -> hidden browser here (NVIDIA's client library)
//   -> this server -> one viewer. Mouse and keys go back into the hidden browser, so the
//   official client hands them to Isaac Sim and this computer's own mouse is never touched.
//   node server.mjs <folder with NVIDIA's omniverse-webrtc-streaming-library.js>
// With CBGPU_REMOTE_PASSWORD set it also opens a temporary public address for an hour.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { accept } from './ws.mjs';

const library = path.join(process.argv[2] ?? '', 'omniverse-webrtc-streaming-library.js');
const PORT = 3392, DEBUG = 9333, WIDTH = 1920, HEIGHT = 1080;
const hostKey = randomBytes(18).toString('base64url');
const here = import.meta.dirname;
const password = process.env.CBGPU_REMOTE_PASSWORD;
const sessions = new Set();
let publicHost = null, wrong = 0;
let source = null, viewer = null, pending = 0, waiting = true, page = null, nextId = 1;

// Viewer input becomes real input events in the hidden tab.
const send = (method, params) => page?.readyState === 1 && page.send(JSON.stringify({ id: nextId++, method, params }));
let mouse = { x: 0, y: 0 }, buttons = 0;
const BUTTONS = ['left', 'middle', 'right'], BITS = [1, 4, 2];
const held = new Map();
function input(message) {
  let e;
  try { e = JSON.parse(message); } catch { return; }
  const number = value => Number.isFinite(value) ? value : 0;
  if (e.t === 'm' || e.t === 'd' || e.t === 'u' || e.t === 'w') {
    if (e.t === 'm') mouse = { x: Math.round(Math.min(1, Math.max(0, number(e.x))) * (WIDTH - 1)), y: Math.round(Math.min(1, Math.max(0, number(e.y))) * (HEIGHT - 1)) };
    const button = [0, 1, 2].includes(e.b) ? e.b : 0;
    if (e.t === 'd') buttons |= BITS[button];
    if (e.t === 'u') buttons &= ~BITS[button];
    const type = { m: 'mouseMoved', d: 'mousePressed', u: 'mouseReleased', w: 'mouseWheel' }[e.t];
    const moving = [0, 1, 2].find(i => buttons & BITS[i]);
    send('Input.dispatchMouseEvent', {
      type, ...mouse, buttons,
      button: e.t === 'd' || e.t === 'u' ? BUTTONS[button] : moving === undefined ? 'none' : BUTTONS[moving],
      ...(e.t === 'd' || e.t === 'u' ? { clickCount: 1 } : {}),
      ...(e.t === 'w' ? { deltaX: 0, deltaY: Math.max(-600, Math.min(600, number(e.d))) } : {}),
    });
  } else if (e.t === 'kd' || e.t === 'ku') {
    const vk = number(e.k), code = String(e.c ?? '').slice(0, 30), key = String(e.key ?? '').slice(0, 30);
    if (vk < 8 || vk > 254) return;
    if (e.t === 'kd') held.set(vk, { code, key }); else held.delete(vk);
    const modifiers = (held.has(18) ? 1 : 0) | (held.has(17) ? 2 : 0) | (held.has(91) ? 4 : 0) | (held.has(16) ? 8 : 0);
    const text = e.t === 'kd' && key.length === 1 && !(modifiers & 3) ? key : undefined;
    send('Input.dispatchKeyEvent', { type: e.t === 'ku' ? 'keyUp' : text ? 'keyDown' : 'rawKeyDown', windowsVirtualKeyCode: vk, code, key, modifiers, text });
  } else if (e.t === 'release') {
    for (const [vk, k] of held) send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: vk, code: k.code, key: k.key });
    held.clear();
    for (const i of [0, 1, 2]) if (buttons & BITS[i]) send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...mouse, button: BUTTONS[i], clickCount: 1 });
    buttons = 0;
  }
}

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
function who(request) {
  const url = new URL(request.url, 'http://x');
  const remote = publicHost !== null && request.headers.host === publicHost;
  const local = request.headers.host === `127.0.0.1:${PORT}` && !request.headers['cf-connecting-ip'];
  const origin = remote ? `https://${publicHost}` : `http://127.0.0.1:${PORT}`;
  const signedIn = local || sessions.has(/(?:^|; )s=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1]);
  // The capture page and its socket are for this computer only.
  return { url, remote, local, origin, signedIn, host: local && url.searchParams.get('key') === hostKey };
}

const server = createServer((request, response) => {
  const { url, remote, local, origin, signedIn, host } = who(request);
  const end = (status, headers) => { response.writeHead(status, headers); response.end(); };
  if ((!local && !remote) || (request.method === 'POST' && request.headers.origin !== origin)) return end(403);
  const reply = (body, type) => { response.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(body); };
  if (url.pathname === '/' && request.method === 'GET') return reply(readFileSync(path.join(here, 'viewer.html')), 'text/html');
  if (url.pathname === '/login' && request.method === 'POST') {
    let body = '';
    request.on('data', c => { body += c; if (body.length > 200) request.destroy(); });
    return request.on('end', () => {
      if (wrong >= 10) return end(429);
      if (!password || !same(body, password)) { console.log('wrong password ' + ++wrong + '/10'); return end(403); }
      const id = randomBytes(24).toString('base64url');
      sessions.clear(); sessions.add(id); // one viewer at a time
      viewer?.close();
      console.log('viewer signed in');
      end(204, { 'Set-Cookie': `s=${id}; HttpOnly; ${remote ? 'Secure; ' : ''}SameSite=Strict; Path=/` });
    });
  }
  if (url.pathname === '/host' && host) return reply(readFileSync(path.join(here, 'host.html')), 'text/html');
  // The library is served to the hidden tab only, never to viewers.
  if (url.pathname === '/library.js' && local) return reply(readFileSync(library), 'text/javascript');
  if (url.pathname === '/log' && local && request.method === 'POST') {
    let body = '';
    request.on('data', c => { body += c; if (body.length > 2000) request.destroy(); });
    return request.on('end', () => { console.log(body.slice(0, 500)); end(204); });
  }
  end(signedIn ? 404 : 401);
});

server.on('upgrade', (request, socket) => {
  const { url, remote, local, origin, signedIn, host } = who(request);
  if ((!local && !remote) || request.headers.origin !== origin) return socket.destroy();
  if (url.pathname === '/ws-host' && host) {
    source = accept(request, socket, frame => {
      if (!viewer || typeof frame === 'string') return;
      const key = frame[0] === 1;
      // A slow line: drop whole runs of frames rather than let delay pile up.
      if (pending > 12) waiting = true;
      if (waiting && (!key || pending > 4)) { if (pending <= 4) source.send('key'); return; }
      waiting = false; pending++; viewer.send(frame);
    }, () => { source = null; });
    if (viewer) source.send('start');
    return;
  }
  if (url.pathname !== '/ws-view' || !signedIn) return socket.destroy();
  viewer?.close();
  const mine = viewer = accept(request, socket, message => {
    if (typeof message !== 'string') return;
    if (message === 'a') pending = Math.max(0, pending - 1);
    else if (message.startsWith('ping ')) mine.send(message);
    else input(message);
  }, () => { if (viewer === mine) { viewer = null; source?.send('stop'); input('{"t":"release"}'); } });
  pending = 0; waiting = true;
  console.log('viewer connected');
  source?.send('start');
});

function publish() {
  const tunnel = spawn('C:/Program Files (x86)/cloudflared/cloudflared.exe', ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + PORT], { windowsHide: true });
  tunnel.stderr.on('data', chunk => {
    const found = String(chunk).match(/https:\/\/([a-z0-9-]+\.trycloudflare\.com)/);
    if (found && !publicHost) { publicHost = found[1]; console.log('URL ' + found[0]); }
  });
  process.on('exit', () => tunnel.kill());
  setTimeout(() => process.exit(0), 60 * 60_000);
}

// A browser with no window receives Isaac Sim's official stream.
async function hiddenTab() {
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--user-data-dir=' + mkdtempSync(path.join(tmpdir(), 'cbgpu-capture-')), '--no-first-run',
    '--remote-debugging-port=' + DEBUG, '--autoplay-policy=no-user-gesture-required', `--window-size=${WIDTH},${HEIGHT}`,
    `http://127.0.0.1:${PORT}/host?key=${hostKey}`,
  ]);
  process.on('exit', () => chrome.kill());
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 500));
    const tabs = await fetch(`http://127.0.0.1:${DEBUG}/json`).then(r => r.json()).catch(() => []);
    const tab = tabs.find(t => t.url.includes('/host?key='));
    if (!tab) continue;
    page = new WebSocket(tab.webSocketDebuggerUrl);
    page.onopen = () => send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    return;
  }
  console.log('hidden browser did not open');
}

server.listen(PORT, '127.0.0.1', () => { hiddenTab(); if (password) publish(); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
