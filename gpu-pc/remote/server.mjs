// Remote view of one window (Isaac Sim) for one viewer. Listens on this computer only.
// A Chrome tab here captures the window and sends it peer to peer; input comes back on a data channel.
//   node server.mjs <window handle> <Input.exe> [window title]
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [handle, inputExe, title = 'Isaac Sim'] = process.argv.slice(2);
const PORT = 3392, DEBUG = 9333;
const hostKey = randomBytes(18).toString('base64url');
const here = import.meta.dirname;
const input = spawn(inputExe, [handle], { windowsHide: true });
input.stdout.on('data', data => console.log('input: ' + String(data).trim()));

let offer = null, answer = null;
const LINE = /^(m [\d.]{1,8} [\d.]{1,8}|[du] [012]|w -?\d{1,5}|k[du] \d{1,3}|release)$/;

createServer((request, response) => {
  // A web page on another origin must not be able to reach this through the browser.
  if (request.headers.host !== `127.0.0.1:${PORT}` || (request.method === 'POST' && request.headers.origin !== `http://127.0.0.1:${PORT}`)) { response.writeHead(403); return response.end(); }
  const url = new URL(request.url, 'http://x');
  const host = url.searchParams.get('key') === hostKey;
  const send = (body, type = 'text/plain') => { response.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(body); };
  const read = done => { let body = ''; request.on('data', c => { body += c; if (body.length > 100_000) request.destroy(); }); request.on('end', () => done(body)); };
  if (url.pathname === '/') return send(readFileSync(path.join(here, 'viewer.html')), 'text/html');
  if (url.pathname === '/host' && host) return send(readFileSync(path.join(here, 'host.html')), 'text/html');
  if (url.pathname === '/offer') return request.method === 'POST' ? read(body => { offer = body; answer = null; send(''); }) : send(host ? offer ?? '' : '');
  if (url.pathname === '/answer') return request.method === 'POST' ? (host ? read(body => { answer = body; send(''); }) : send('')) : send(answer ?? '');
  if (url.pathname === '/input' && host) return read(body => { for (const line of body.split('\n')) if (LINE.test(line)) input.stdin.write(line + '\n'); send(''); });
  if (url.pathname === '/log' && request.method === 'POST') return read(body => { console.log(body.slice(0, 500)); send(''); });
  response.writeHead(404); response.end();
}).listen(PORT, '127.0.0.1', capture);

// Screen capture needs a click; the debugging protocol provides it, for our own tab only.
async function capture() {
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--user-data-dir=' + mkdtempSync(path.join(tmpdir(), 'cbgpu-capture-')), '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + DEBUG, '--auto-select-desktop-capture-source=' + title,
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=500,300', '--window-position=0,0', `http://127.0.0.1:${PORT}/host?key=${hostKey}`,
  ]);
  process.on('exit', () => { chrome.kill(); input.kill(); });
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 500));
    const tabs = await fetch(`http://127.0.0.1:${DEBUG}/json`).then(r => r.json()).catch(() => []);
    const tab = tabs.find(t => t.url.includes('/host?key='));
    if (!tab) continue;
    const socket = new WebSocket(tab.webSocketDebuggerUrl);
    socket.onopen = () => setTimeout(() => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'start()', userGesture: true } })), 1000);
    return;
  }
  console.log('capture tab did not open');
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
