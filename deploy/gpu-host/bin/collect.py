#!/usr/bin/python3 -I
"""Measures both services every 30 s and hands the numbers to node_exporter's textfile folder.

Runs as root without opening a port: it types two harmless read-only commands into the game consoles
(the host keeps them on a socketpair) and lists the Isaac Sim spaces. Nothing here restarts or changes a service.
"""
import concurrent.futures, ctypes, http.client, json, os, re, socket, ssl, struct, subprocess, sys, time

HOME = os.environ.get('CBGPU_HOME', '/home/cbgpu')
MC = HOME + '/.cbgpu-minecraft'
OUT = os.environ.get('CBGPU_TEXTFILE', '/var/lib/prometheus/node-exporter')
STATE = '/var/lib/cbgpu-ops'
SERVERS = {'java': (25565, 'paper.jar'), 'mod': (25566, 'fabric.jar')}
WEB = [  # name, service, url, statuses that prove the right program answered
    ('minecraft-web', 'minecraft', 'http://127.0.0.1:3000/', {200, 307}, None),
    ('minecraft-public', 'minecraft', 'https://minecraft.cbgpu.com/', {200, 307}, None),
    ('isaac-web', 'isaac', 'http://127.0.0.1:3001/', {200, 307}, None),
    ('isaac-public', 'isaac', 'https://isaac.cbgpu.com/', {200, 307}, None),
    ('isaac-code', 'isaac', 'http://127.0.0.1:3393/', {401}, 'code.cbgpu.com'),
    ('isaac-code-public', 'isaac', 'https://code.cbgpu.com/', {401}, None),
    ('isaac-screen-public', 'isaac', 'https://isaac-screen.cbgpu.com/', {401}, None),
]
USER_UNITS = ['cbgpu-minecraft', 'cbgpu-minecraft-web', 'cbgpu-minecraft-tunnel', 'cbgpu-isaac-web', 'cbgpu-5080-ssh-tunnel']
SYSTEM_UNITS = ['docker', 'cbgpu-isaac-host', 'cbgpu-isaac-firewall', 'cbgpu-alert-discord', 'prometheus', 'prometheus-alertmanager']


def run(*args, timeout=15):
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout)


def varint(n):
    out = b''
    while True:
        n, low = n >> 7, n & 127
        out += bytes([low | (128 if n else 0)])
        if not n: return out


def ping(host, port, timeout=8):
    """A full status request and ping, as the game's server list does. Returns (seconds, players)."""
    def packet(body): return varint(len(body)) + body
    with socket.create_connection((host, port), timeout) as s:
        s.settimeout(timeout); f = s.makefile('rb')
        def read_varint():
            n = shift = 0
            while True:
                b = f.read(1)
                if not b: raise EOFError('closed')
                n |= (b[0] & 127) << shift; shift += 7
                if b[0] < 128: return n
                if shift > 35: raise ValueError('bad varint')
        name = host.encode()
        s.sendall(packet(b'\0' + varint(0) + varint(len(name)) + name + struct.pack('>H', port) + b'\1') + packet(b'\0'))
        read_varint(); read_varint(); size = read_varint()
        if size > 1 << 20: raise ValueError('status too long')
        status = json.loads(f.read(size))
        began = time.monotonic(); s.sendall(packet(b'\1' + struct.pack('>q', 1)))
        length = read_varint(); f.read(length)
        return time.monotonic() - began, status['players']['online']


def web(url, host):
    scheme, rest = url.split('://'); name = rest.rstrip('/'); began = time.monotonic()
    link = http.client.HTTPSConnection(name, timeout=10, context=ssl.create_default_context()) if scheme == 'https' else http.client.HTTPConnection(name, timeout=10)
    try:
        link.request('GET', '/', headers={'Host': host or name, 'User-Agent': 'cbgpu-probe'})
        answer = link.getresponse(); answer.read(65536)
        return answer.status, time.monotonic() - began
    finally: link.close()


def pid(pattern):
    found = run('pgrep', '-u', 'cbgpu', '-f', pattern).stdout.split()
    return int(found[0]) if found else None


def console(java, host, text):
    """Types a line into a running game through the socketpair its host holds."""
    def inode(p, fd):
        try: m = re.fullmatch(r'socket:\[(\d+)\]', os.readlink(f'/proc/{p}/fd/{fd}'))
        except OSError: return None
        return m and m[1]
    mine = inode(java, 0)
    peer = next((l.split()[7] for l in run('ss', '-xnH').stdout.splitlines() if l.split()[5] == mine), None)
    fds = [int(f) for f in os.listdir(f'/proc/{host}/fd') if peer and inode(host, f) == peer]
    if len(fds) != 1: raise RuntimeError('console not found')
    libc = ctypes.CDLL(None, use_errno=True); target = os.pidfd_open(host)
    try:
        fd = libc.syscall(438, target, fds[0], 0)  # pidfd_getfd
        if fd < 0: raise OSError(ctypes.get_errno(), 'pidfd_getfd')
        try: os.write(fd, (text + '\n').encode())
        finally: os.close(fd)
    finally: os.close(target)


clock = {}  # server -> (monotonic time, game time)
def ticks(name, jar):
    """Milliseconds per tick from the game, and real ticks per second from the game clock."""
    java, host = pid(f'^{MC}/java/.*/jars/{jar}'), pid('minecraft-host.mts')
    if not java or not host: raise RuntimeError('not running')
    path = f'{MC}/servers/{name}/logs/latest.log'
    with open(path, errors='replace') as log:
        log.seek(0, 2); sent = time.monotonic()
        console(java, host, 'time query gametime\ntick query')
        text, until = '', sent + 5
        while time.monotonic() < until:
            text += log.read()
            game, cost = re.search(r'game time is (\d+)', text), re.search(r'Average time per tick: ([\d.]+)ms', text)
            if game and cost: break
            time.sleep(.05)
        else: raise RuntimeError('the console did not answer')
    p99 = re.search(r'P99: ([\d.]+)ms', text)
    now, before = (sent, int(game[1])), clock.get(name)
    clock[name] = now
    rate = (now[1] - before[1]) / (now[0] - before[0]) if before and now[1] >= before[1] and now[0] - before[0] < 300 else None
    return float(cost[1]), float(p99[1]) if p99 else None, rate


class Page:
    def __init__(self): self.lines, self.seen = [], set()
    def add(self, name, value, **labels):
        if value is None: return
        if name not in self.seen: self.seen.add(name); self.lines.append(f'# TYPE {name} gauge')
        self.lines.append(name + ('{' + ','.join(f'{k}="{v}"' for k, v in labels.items()) + '}' if labels else '') + f' {float(value):.10g}')


def attempt(work, *args):
    try: return work(*args)
    except Exception as error:
        print(getattr(work, '__name__', 'probe'), args[:2], type(error).__name__, error, file=sys.stderr, flush=True)
        return None


def collect(slow):
    page = Page()
    try: outside = json.load(open(MC + '/addresses.json'))['java']
    except (OSError, ValueError, KeyError): outside = []
    with concurrent.futures.ThreadPoolExecutor(16) as pool:
        games = {(n, 'local'): pool.submit(attempt, ping, '127.0.0.1', p) for n, (p, _) in SERVERS.items()}
        for name, address in zip(SERVERS, outside):
            host, port = address.rsplit(':', 1); games[(name, 'public')] = pool.submit(attempt, ping, host, int(port))
        sites = [(n, s, ok, pool.submit(attempt, web, u, h)) for n, s, u, ok, h in WEB]
        speeds = {n: pool.submit(attempt, ticks, n, jar) for n, (_, jar) in SERVERS.items()} if slow else {}
    players = {}
    for (name, path), job in games.items():
        result = job.result(); page.add('cbgpu_probe_up', result is not None, service='minecraft', target=f'{name}-{path}')
        if result:
            page.add('cbgpu_probe_seconds', result[0], service='minecraft', target=f'{name}-{path}')
            if path == 'local': players[name] = result[1]; page.add('cbgpu_minecraft_players', result[1], server=name)
    for name, service, ok, job in sites:
        result = job.result(); page.add('cbgpu_probe_up', bool(result and result[0] in ok), service=service, target=name)
        if result: page.add('cbgpu_probe_seconds', result[1], service=service, target=name)
    if slow:
        global speed_lines
        speed = Page()
        for name, job in speeds.items():
            result = job.result(); speed.add('cbgpu_minecraft_tick_measured', result is not None, server=name)
            if not result: continue
            speed.add('cbgpu_minecraft_mspt', result[0], server=name); speed.add('cbgpu_minecraft_mspt_p99', result[1], server=name)
            # An empty Fabric world pauses on purpose; that is not a slow server.
            paused = result[2] is not None and result[2] < 1 and players.get(name) == 0
            speed.add('cbgpu_minecraft_paused', paused, server=name)
            if result[2] is not None and not paused: speed.add('cbgpu_minecraft_tps', min(result[2], 20.5), server=name)
        speed_lines = speed.lines
    page.lines += speed_lines
    attempt(isaac, page); attempt(units, page); attempt(jobs, page); attempt(gpu, page); attempt(disk, page); attempt(limits, page); attempt(backups, page)
    page.add('cbgpu_collect_timestamp_seconds', time.time())
    temporary = f'{OUT}/cbgpu.prom.new'
    with open(temporary, 'w') as f: f.write('\n'.join(page.lines) + '\n')
    os.chmod(temporary, 0o644); os.replace(temporary, f'{OUT}/cbgpu.prom')


speed_lines = []


def isaac(page):
    """Could a space open now? Docker, its image, the GPU runtime, the network and the 60 GB session.sh asks for."""
    info = run('docker', 'info', '--format', '{{json .Runtimes}}')
    image = run('docker', 'image', 'inspect', 'cbgpu-isaac', '--format', 'ok'); network = run('docker', 'network', 'inspect', 'cbgpu-isaac', '--format', 'ok')
    disk = os.statvfs('/var/lib/cbgpu-isaac/people')
    parts = {'docker': info.returncode == 0, 'gpu-runtime': 'nvidia' in info.stdout, 'image': image.returncode == 0, 'network': network.returncode == 0,
             'disk': disk.f_bavail * disk.f_frsize >= 60 * 1024 ** 3}
    for part, ok in parts.items(): page.add('cbgpu_isaac_ready', ok, part=part)
    spaces = run('docker', 'ps', '--filter', 'label=cbgpu.booking', '--format', '{{.Label "cbgpu.booking"}}').stdout.split()
    page.add('cbgpu_isaac_spaces', len(spaces))
    for name, sock in (('vscode', 'code.sock'), ('screen', 'screen.sock')):
        if not spaces: continue
        began = time.monotonic(); good = True
        for one in spaces:
            try:
                with socket.socket(socket.AF_UNIX) as s: s.settimeout(5); s.connect(f'/run/cbgpu-isaac/{one}/{sock}')
            except OSError: good = False
        page.add('cbgpu_probe_up', good, service='isaac', target='space-' + name)
        page.add('cbgpu_probe_seconds', time.monotonic() - began, service='isaac', target='space-' + name)


def units(page):
    def show(names, *manager):
        out = run('systemctl', *manager, 'show', '-p', 'Id,ActiveState,NRestarts', *(n + '.service' for n in names)).stdout
        for block in out.strip().split('\n\n'):
            d = dict(l.split('=', 1) for l in block.splitlines()); unit = d['Id'].removesuffix('.service')
            page.add('cbgpu_unit_up', d['ActiveState'] == 'active', unit=unit); page.add('cbgpu_unit_restarts', int(d.get('NRestarts') or 0), unit=unit)
    show(SYSTEM_UNITS)
    show(USER_UNITS, '--machine=cbgpu@.host', '--user')


def jobs(page):
    for name in ('cbgpu-backup', 'cbgpu-restore-test'):
        page.add('cbgpu_job_failed', run('systemctl', 'is-failed', '-q', name).returncode == 0, job_name=name)


def gpu(page):
    out = run('nvidia-smi', '--query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw', '--format=csv,noheader,nounits')
    page.add('cbgpu_gpu_up', out.returncode == 0)
    if out.returncode == 0:
        t, use, used, total, watts = (float(x) for x in out.stdout.split(','))
        page.add('cbgpu_gpu_celsius', t); page.add('cbgpu_gpu_utilization_ratio', use / 100); page.add('cbgpu_gpu_memory_used_bytes', used * 2 ** 20)
        page.add('cbgpu_gpu_memory_total_bytes', total * 2 ** 20); page.add('cbgpu_gpu_watts', watts)


disk_checked, disk_ok = 0, None
def disk(page):
    global disk_checked, disk_ok
    if time.time() - disk_checked > 3600:
        for name in os.listdir('/sys/block'):
            if name.startswith('nvme'): disk_ok = not run('smartctl', '-H', '/dev/' + name).returncode & 0b11111000
        disk_checked = time.time()
    page.add('cbgpu_disk_healthy', disk_ok)


def limits(page):
    user = '/sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service/app.slice/'
    groups = {'minecraft': user + 'cbgpu-minecraft.service', 'minecraft-web': user + 'cbgpu-minecraft-web.service', 'isaac-web': user + 'cbgpu-isaac-web.service',
              'isaac-host': '/sys/fs/cgroup/system.slice/cbgpu-isaac-host.service'}
    for one in run('docker', 'ps', '--no-trunc', '--filter', 'label=cbgpu.booking', '--format', '{{.ID}}').stdout.split():
        groups['isaac-space'] = f'/sys/fs/cgroup/system.slice/docker-{one}.scope'
    for name, folder in groups.items():
        try:
            read = lambda f: open(f'{folder}/{f}').read()
            stat = dict(l.split() for l in read('memory.stat').splitlines()); events = dict(l.split() for l in read('memory.events').splitlines())
            cpu = dict(l.split() for l in read('cpu.stat').splitlines()); top = read('memory.max').strip()
        except OSError: continue
        page.add('cbgpu_group_memory_bytes', int(stat['anon']) + int(stat.get('shmem', 0)), group=name)  # what cannot simply be dropped
        if top != 'max': page.add('cbgpu_group_memory_limit_bytes', int(top), group=name)
        page.add('cbgpu_group_oom_kills', int(events['oom_kill']), group=name); page.add('cbgpu_group_cpu_seconds', int(cpu['usage_usec']) / 1e6, group=name)


def backups(page):
    for name in SERVERS:
        times = [e.stat().st_mtime for e in os.scandir(f'{MC}/backups/{name}') if e.name.endswith('.tar.gz')]
        if times: page.add('cbgpu_local_backup_timestamp_seconds', max(times), server=name)
    page.add('cbgpu_offsite_configured', os.path.exists('/etc/cbgpu-ops/backup.env'))
    for name in ('offsite', 'restore'):
        try: page.add(f'cbgpu_{name}_success_timestamp_seconds', float(open(f'{STATE}/{name}.ok').read()))
        except OSError: pass


if __name__ == '__main__':
    if '--once' in sys.argv: collect(True); sys.exit()
    turn = 0
    while True:
        began = time.monotonic(); attempt(collect, turn % 2 == 0); turn += 1
        time.sleep(max(1, 30 - (time.monotonic() - began)))
