// Inside the Linux space, as root: passes requests from the site's side to the right closed VS Code.
// Only requests carrying the key from standard input are accepted; the workspaces cannot reach this port.
import { createServer, request as ask } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

const key = readFileSync(0, 'utf8').trim();
if (key.length < 40) throw new Error('no key');
const ID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

function target(incoming) {
  const given = Buffer.from(String(incoming.headers['x-cbgpu-key'] ?? '')), id = String(incoming.headers['x-cbgpu-session'] ?? '');
  if (given.length !== key.length || !timingSafeEqual(given, Buffer.from(key)) || !ID.test(id)) return null;
  const headers = { ...incoming.headers };
  delete headers['x-cbgpu-key']; delete headers['x-cbgpu-session'];
  return { socketPath: `/run/cbgpu/${id}/socket`, method: incoming.method, path: incoming.url, headers };
}

const server = createServer((incoming, outgoing) => {
  const to = target(incoming);
  if (!to) { outgoing.writeHead(403); return outgoing.end(); }
  const out = ask(to, answer => { outgoing.writeHead(answer.statusCode, answer.headers); answer.pipe(outgoing); });
  out.on('error', () => { if (!outgoing.headersSent) outgoing.writeHead(502); outgoing.end(); });
  outgoing.on('close', () => out.destroy());
  incoming.pipe(out);
});
server.on('upgrade', (incoming, socket, head) => {
  const to = target(incoming);
  socket.on('error', () => {});
  if (!to) return socket.destroy();
  const out = ask(to);
  out.on('upgrade', (answer, inner, first) => {
    const lines = [`HTTP/1.1 101 Switching Protocols`];
    for (let i = 0; i < answer.rawHeaders.length; i += 2) lines.push(`${answer.rawHeaders[i]}: ${answer.rawHeaders[i + 1]}`);
    socket.write(lines.join('\r\n') + '\r\n\r\n');
    if (first.length) socket.write(first);
    if (head.length) inner.write(head);
    inner.on('error', () => {}); inner.on('close', () => socket.destroy()); socket.on('close', () => inner.destroy());
    inner.pipe(socket).pipe(inner);
  });
  out.on('response', () => socket.destroy());
  out.on('error', () => socket.destroy());
  out.end();
});
server.listen(3394, '127.0.0.1', () => console.log('gateway ready'));
