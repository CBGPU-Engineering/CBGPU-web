// Booking rules for the shared GPU computer (the one in front of the student).
export const PC_APPS = [
  { id: 'resolve', name: 'DaVinci Resolve' },
  { id: 'unity', name: 'Unity' },
  { id: 'rider', name: 'JetBrains Rider' },
  { id: 'github', name: 'GitHub Desktop' },
  { id: 'vscode', name: 'Visual Studio Code' },
  // Isaac Sim is remote-only (WebRTC streaming); it is added here once that is set up.
] as const;

export const MAX_HOURS = 3;
export const MAX_DAYS_AHEAD = 7;
const HOUR = 3_600_000;

export type Booking = { id: string; owner: string; start: number; end: number; apps: string[]; code: string };

/** Returns why a booking is refused, or null. */
export function refusal(list: Booking[], owner: string, start: number, hours: number, apps: unknown, now: number): string | null {
  if (!Number.isFinite(start) || start < now - 5 * 60_000) return '지난 시간은 예약할 수 없어요.';
  if (start > now + MAX_DAYS_AHEAD * 24 * HOUR) return `${MAX_DAYS_AHEAD}일 안의 시간을 골라 주세요.`;
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_HOURS) return `1~${MAX_HOURS}시간까지 예약할 수 있어요.`;
  if (!Array.isArray(apps) || !apps.length || !apps.every(id => PC_APPS.some(app => app.id === id))) return '쓸 프로그램을 골라 주세요.';
  if (list.some(item => item.owner === owner && item.end > now)) return '이미 예약이 있어요. 끝나거나 취소한 뒤에 다시 예약해 주세요.';
  if (list.some(item => start < item.end && start + hours * HOUR > item.start)) return '다른 예약과 시간이 겹쳐요.';
  return null;
}

export const activeAt = (list: Booking[], now: number) => list.find(item => item.start <= now && now < item.end) ?? null;
