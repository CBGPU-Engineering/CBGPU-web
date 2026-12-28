// Keeps the school's Minecraft servers running on this computer: `node scripts/minecraft-host.mts`.
// It runs apart from the website, so rebuilding or restarting the site does not kick anyone out.
// The website reaches it on loopback only, with the token it writes next to the worlds.
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { BACKUP_HOURS, expiredBackups, MEMORY_GB, playersAfter, SERVERS, serverProperties, type FixedServer } from '../src/lib/mcRules.ts';

const home = process.env.CBGPU_MC_DIR || path.join(homedir(), '.cbgpu-minecraft');
const controlPort = Number(process.env.CBGPU_MC_CONTROL_PORT || 25580);
const log = (text: string) => appendFileSync(path.join(home, 'host.log'), `${new Date().toISOString()} ${text}\n`);

type Running = { child: ChildProcessWithoutNullStreams | null; log: string[]; players: string[]; ready: boolean; failures: number; started: number; played: boolean; held: boolean };
const running = new Map<string, Running>(SERVERS.map(server => [server.id, { child: null, log: [], players: [], ready: false, failures: 0, started: 0, played: true, held: false }]));
let closing = false;

const windows = process.platform === 'win32';
const javaRoot = path.join(home, 'java');
const java = process.env.CBGPU_MC_JAVA || readdirSync(javaRoot).map(name => path.join(javaRoot, name, 'bin', windows ? 'java.exe' : 'java')).find(existsSync)!;

function start(server: FixedServer) {
  if (closing || running.get(server.id)!.held) return;
  const item = running.get(server.id)!;
  const directory = path.join(home, 'servers', server.id);
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'server.properties'), serverProperties(server.name, server.port, server.difficulty));
  writeFileSync(path.join(directory, 'eula.txt'), 'eula=true\n'); // the host accepts it by running this
  // Only mods the host chose; nobody can upload their own.
  if (server.kind === 'fabric') cpSync(path.join(home, 'jars', 'fabric-mods'), path.join(directory, 'mods'), { recursive: true });
  // The game gets no other environment variables (no keys or tokens).
  const options = { cwd: directory, windowsHide: true, env: (windows ? { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP } : { LANG: 'C.UTF-8' }) as unknown as NodeJS.ProcessEnv };
  const child = spawn(java, ['-Xms1G', `-Xmx${MEMORY_GB}G`, '-jar', path.join(home, 'jars', `${server.kind}.jar`), 'nogui'], options);
  Object.assign(item, { child, log: [], players: [], ready: false, started: Date.now() });
  log(`start ${server.id}`);
  let rest = '';
  const read = (chunk: Buffer) => {
    const lines = (rest + chunk.toString('utf8')).split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      item.log.push(line.slice(0, 300));
      if (item.log.length > 200) item.log.shift();
      item.players = playersAfter(item.players, line);
      if (item.players.length) item.played = true;
      if (/\]: Done \(/.test(line)) item.ready = true;
    }
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    Object.assign(item, { child: null, ready: false, players: [] });
    if (closing || item.held) return;
    item.failures = Date.now() - item.started > 10 * 60_000 ? 1 : item.failures + 1;
    const delay = Math.min(10_000 * item.failures, 5 * 60_000);
    log(`${server.id} stopped, restarting in ${delay / 1000}s: ${item.log.slice(-3).join(' | ')}`);
    setTimeout(() => start(server), delay);
  };
  child.on('error', end);
  child.on('exit', end);
}

const pause = (ms: number) => new Promise(done => setTimeout(done, ms));
const tar = windows ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const runTar = (args: string[]) => new Promise<boolean>(resolve => {
  const child = spawn(tar, args, { windowsHide: true, stdio: 'ignore' });
  child.on('error', () => resolve(false));
  child.on('exit', code => resolve(code === 0));
});
const backupDir = (id: string) => path.join(home, 'backups', id);
const backups = (id: string) => existsSync(backupDir(id)) ? readdirSync(backupDir(id)).filter(name => name.endsWith('.tar.gz')).sort() : [];
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').slice(0, 15); // UTC
const worlds = (directory: string) => existsSync(directory) ? readdirSync(directory).filter(name => name.startsWith('world')) : [];

/** Copies one world into an archive. A running game writes it out and holds still meanwhile. */
async function backup(server: FixedServer) {
  const item = running.get(server.id)!;
  const directory = path.join(home, 'servers', server.id);
  if (closing || item.held || !worlds(directory).length || (item.child && !item.ready)) return null;
  const disk = statfsSync(home);
  if (disk.bavail * disk.bsize < 20 * 1024 ** 3) { log('backup skipped: less than 20GB free'); return null; }
  mkdirSync(backupDir(server.id), { recursive: true });
  const name = stamp() + '.tar.gz';
  const file = path.join(backupDir(server.id), name);
  item.held = true; // no restart or second backup in the middle
  const child = item.child;
  let done = false;
  try {
    if (child) {
      item.log.length = 0;
      child.stdin.write('save-off\nsave-all flush\n');
      const until = Date.now() + 60_000;
      while (!item.log.some(line => line.includes('Saved the game'))) {
        if (Date.now() > until || item.child !== child) throw new Error('the world was not saved');
        await pause(500);
      }
    }
    item.played = item.players.length > 0;
    if (!await runTar(['-czf', file + '.part', '--exclude=session.lock', '-C', directory, ...worlds(directory)])) throw new Error('tar failed');
    renameSync(file + '.part', file);
    done = true;
    const sized = backups(server.id).map(old => ({ name: old, size: statSync(path.join(backupDir(server.id), old)).size }));
    for (const old of expiredBackups(sized)) rmSync(path.join(backupDir(server.id), old));
    log(`backup ${server.id} ${name}`);
  } catch (error) {
    item.played = true;
    rmSync(file + '.part', { force: true });
    log(`backup ${server.id} failed: ${(error as Error).message}`);
  } finally {
    item.held = false;
    if (item.child) item.child.stdin.write('save-on\n');
    else setTimeout(() => start(server), 10_000); // it stopped during the backup
  }
  return done ? name : null;
}

/** Every few hours, for worlds somebody has been in since the last one. */
async function backupDue() {
  for (const server of SERVERS) {
    const last = backups(server.id).at(-1);
    const age = last ? Date.now() - statSync(path.join(backupDir(server.id), last)).mtimeMs : Infinity;
    if (!last || (running.get(server.id)!.played && age > BACKUP_HOURS * 3_600_000)) await backup(server);
  }
}

/** Puts a world back. The one it replaces stays beside it as replaced-<time>. */
async function restore(server: FixedServer, name: string) {
  const item = running.get(server.id)!;
  if (closing || item.held || !backups(server.id).includes(name)) return false;
  item.held = true;
  const directory = path.join(home, 'servers', server.id);
  try {
    item.child?.stdin.write('stop\n');
    const until = Date.now() + 60_000;
    while (item.child && Date.now() < until) await pause(500);
    if (item.child) return false;
    const aside = path.join(directory, 'replaced-' + stamp());
    mkdirSync(aside, { recursive: true });
    for (const world of worlds(directory)) renameSync(path.join(directory, world), path.join(aside, world));
    const ok = await runTar(['-xzf', path.join(backupDir(server.id), name), '-C', directory]);
    if (!ok) for (const world of readdirSync(aside)) { rmSync(path.join(directory, world), { recursive: true, force: true }); renameSync(path.join(aside, world), path.join(directory, world)); }
    log(`restore ${server.id} ${name} ${ok ? 'done' : 'failed'}`);
    return ok;
  } finally {
    item.held = false;
    if (!item.child) start(server);
  }
}

const relayRunning = () => windows
  ? spawnSync('tasklist', ['/FI', 'IMAGENAME eq playitd.exe'], { encoding: 'utf8', windowsHide: true }).stdout.includes('playitd.exe')
  : spawnSync('pgrep', ['-x', 'playitd']).status === 0;
const stopRelay = () => windows
  ? spawnSync('taskkill', ['/F', '/IM', 'playitd.exe'], { windowsHide: true })
  : spawnSync('pkill', ['-KILL', '-x', 'playitd']);

/** The relay that gives the servers their outside addresses. */
function startRelay() {
  const relay = path.join(home, 'playit');
  const program = path.join(relay, windows ? 'playitd.exe' : 'playitd');
  const secret = path.join(relay, 'playit.toml');
  if (!existsSync(program) || !existsSync(secret) || relayRunning()) return;
  // On Linux the default socket sits in a folder only root can write to.
  const socket = windows ? [] : ['--socket-path', path.join(relay, 'playitd.sock')];
  const child = spawn(program, ['--secret-path', secret, '--log-path', path.join(relay, 'playitd.log'), ...socket], { windowsHide: true, stdio: 'ignore' });
  child.on('error', error => log('relay: ' + error.message));
}

/** Does a Minecraft server answer a status request at this address? */
const answers = (host: string, port: number) => new Promise<boolean>(resolve => {
  // Handshake for "status", then the status request. Both packets are shorter than 128 bytes.
  const name = Buffer.from(host), packet = (body: Buffer) => Buffer.concat([Buffer.from([body.length]), body]);
  const socket = net.connect(port, host, () => socket.write(Buffer.concat([
    packet(Buffer.concat([Buffer.from([0, 0, name.length]), name, Buffer.from([port >> 8, port & 255, 1])])),
    packet(Buffer.from([0])),
  ])));
  const done = (ok: boolean) => { socket.destroy(); resolve(ok); };
  socket.setTimeout(10_000, () => done(false));
  socket.once('data', () => done(true));
  socket.on('error', () => done(false));
  socket.on('close', () => done(false));
});

// What the game itself cannot report: a frozen server, a dead or stuck relay.
const silent = new Map<string, number>();
let unreachable = 0;
let watching = false;
async function watch() {
  if (closing || watching) return;
  watching = true;
  try {
    void backupDue().catch(error => log('backup: ' + (error as Error).message));
    startRelay(); // does nothing while it is running
    let healthy = 0;
    for (const server of SERVERS) {
      const item = running.get(server.id)!;
      if (!item.child || item.held) continue;
      const alive = item.ready && await answers('127.0.0.1', server.port);
      if (alive) healthy++;
      // A first start may create a world, so it gets longer than a frozen server does.
      const misses = alive || (!item.ready && Date.now() - item.started < 10 * 60_000) ? 0 : (silent.get(server.id) ?? 0) + 1;
      silent.set(server.id, misses);
      if (misses >= 3) { log(server.id + ' is not answering, killing it'); silent.set(server.id, 0); item.child.kill(); }
    }
    // Servers fine here but none reachable from outside for 5 minutes: restart the relay.
    let outside: string[] = [];
    try { outside = JSON.parse(readFileSync(path.join(home, 'addresses.json'), 'utf8')).java; } catch { /* no relay addresses yet */ }
    const reachable = await Promise.all(outside.map(address => { const [host, port] = address.split(':'); return answers(host, Number(port)); }));
    unreachable = healthy && outside.length && !reachable.some(Boolean) ? unreachable + 1 : 0;
    if (unreachable >= 5) {
      log('no outside address answers, restarting the relay');
      unreachable = 0;
      stopRelay();
      startRelay();
    }
  } catch (error) { log('watch: ' + (error as Error).message); }
  finally { watching = false; }
}

/** Games left behind by a host that was killed would keep the ports and worlds locked. */
function stopLeftovers() {
  if (!windows) {
    const pattern = path.join(home, 'jars').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    spawnSync('pkill', ['-KILL', '-f', '--', `-jar ${pattern}/`]);
    return;
  }
  const jars = path.join(home, 'jars').replaceAll("'", "''");
  spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Where-Object { $_.CommandLine -like '*${jars}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { windowsHide: true });
}

async function close() {
  closing = true;
  for (const item of running.values()) item.child?.stdin.write('stop\n'); // saves the world first
  const until = Date.now() + 60_000;
  while ([...running.values()].some(item => item.child) && Date.now() < until) await new Promise(done => setTimeout(done, 500));
  for (const item of running.values()) item.child?.kill();
  log('closed');
  process.exit(0);
}

mkdirSync(home, { recursive: true });
const tokenFile = path.join(home, 'control.token');
if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(32).toString('hex'), { mode: 0o600 });
const token = readFileSync(tokenFile, 'utf8').trim();

const control = createServer(async (request, response) => {
  const reply = (status: number, body: object) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(body)); };
  if (request.headers['x-cbgpu-mc'] !== token) return reply(403, {});
  if (request.method === 'GET' && request.url === '/status') {
    return reply(200, { servers: SERVERS.map(server => { const item = running.get(server.id)!; return { id: server.id, ready: item.ready, players: item.players, log: item.log.slice(-40) }; }) });
  }
  if (request.method === 'POST' && request.url === '/shutdown') { reply(200, {}); void close(); return; }
  const [, action, id, name] = request.url!.split('/');
  const server = SERVERS.find(one => one.id === id);
  if (request.method === 'POST' && server && action === 'backup') return reply(200, { file: await backup(server) });
  if (request.method === 'POST' && server && action === 'restore') return reply(200, { ok: await restore(server, name) });
  reply(404, {});
});
// The port is also the lock: a second copy stops here instead of opening the same worlds twice.
control.on('error', error => { log('control: ' + error.message); process.exit(1); });
control.listen(controlPort, '127.0.0.1', () => { stopLeftovers(); startRelay(); SERVERS.forEach(start); setInterval(() => void watch(), 60_000); });
process.on('SIGINT', () => void close());
process.on('SIGTERM', () => void close());
