// Pure rules for the school's Minecraft servers. No files or processes here.

export const MEMORY_GB = 4;
export const MAX_PLAYERS = 30;

/** The three servers, always on. Each has its own port and, in the same order, its own outside address. */
export const SERVERS = [
  { id: 'java', name: '자바 서버', kind: 'paper', port: 25565, difficulty: 'easy', label: 'Java · Paper', text: 'PC용 26.4.1' },
  { id: 'mod', name: '모드 서버', kind: 'fabric', port: 25566, difficulty: 'normal', label: 'Java · Fabric', text: 'PC용 26.4.1. 성능 모드(Lithium)와 Fabric API가 들어 있어요.' },
  { id: 'vanilla', name: '바닐라 서버', kind: 'vanilla', port: 25567, difficulty: 'easy', label: 'Java · 바닐라', text: 'PC용 최신 버전. 모장이 만든 그대로예요.' },
] as const;

export type FixedServer = typeof SERVERS[number];

/** No allow list: anyone who has the address can join, but only with a real account (online-mode). */
export function serverProperties(name: string, port: number, difficulty: 'easy' | 'normal' | 'hard' = 'easy'): string {
  return [`server-port=${port}`, `motd=${name}`, `max-players=${MAX_PLAYERS}`, `difficulty=${difficulty}`, 'online-mode=true', 'white-list=false', 'enforce-whitelist=false', 'enable-rcon=false', 'enable-query=false', 'view-distance=8', 'simulation-distance=6', 'spawn-protection=0'].join('\n') + '\n';
}

/** Player count after one log line. */
export function playersAfter(players: string[], line: string): string[] {
  const joined = line.match(/: ([A-Za-z0-9_]{3,16}) joined the game$/)?.[1];
  if (joined) return [...players.filter(item => item !== joined), joined];
  const left = line.match(/: ([A-Za-z0-9_]{3,16}) left the game$/)?.[1];
  return left ? players.filter(item => item !== left) : players;
}

export const BACKUP_HOURS = 6;
const BACKUP_RECENT = 8, BACKUP_DAYS = 14, BACKUP_BYTES = 10 * 1024 ** 3;

/** World backups to delete: kept are the newest 8, the last one of each of 14 days, and never more than 10GB per server. */
export function expiredBackups(files: { name: string; size: number }[]) {
  const newest = [...files].sort((a, b) => b.name.localeCompare(a.name));
  const days = new Set<string>();
  let bytes = 0;
  return newest.filter((file, index) => {
    const day = file.name.slice(0, 8);
    const daily = !days.has(day) && days.size < BACKUP_DAYS;
    days.add(day);
    if (index >= BACKUP_RECENT && !daily) return true;
    bytes += file.size;
    return index > 0 && bytes > BACKUP_BYTES;
  }).map(file => file.name);
}
