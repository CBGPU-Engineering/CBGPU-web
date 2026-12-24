// Booking rules for the GPU computer. One GPU, so one person at a time.
export const PC_APPS = [{ id: 'isaac', name: 'Isaac Sim' }] as const;

/** The two browser tabs of a booking. They show the same space and the same files. */
export const PC_TABS = [{ id: 'vscode', name: 'VS Code' }, { id: 'isaac', name: 'Isaac Sim' }] as const;
export type PcTab = typeof PC_TABS[number]['id'];

/** Must match SIZE and KEEP_DAYS in gpu-pc/isaac/session.sh. */
export const DISK_GB = 50;
export const KEEP_DAYS = 30;

export const HOUR_CHOICES = [1, 3, 6, 12, 24];
/** Anything longer has no limit, but needs a reason and an administrator's approval. */
export const FREE_HOURS = 24;
const SANE_HOURS = 10 * 365 * 24; // only catches typing mistakes
export const REASON_MIN = 10, REASON_MAX = 500;
export const MAX_DAYS_AHEAD = 7;
const HOUR = 3_600_000;

export type Booking = { id: string; owner: string; start: number; end: number; apps: string[]; code: string;
  /** Absent once the booking counts. A request holds no time until it is approved. */
  state?: 'pending' | 'rejected'; reason?: string; name?: string };

const overlaps = (list: Booking[], start: number, end: number) => list.some(item => !item.state && start < item.end && end > item.start);

/** Returns why a booking is refused, or null. */
export function refusal(list: Booking[], owner: string, start: number, hours: number, apps: unknown, now: number): string | null {
  if (!Number.isFinite(start) || start < now - 5 * 60_000) return '지난 시간은 예약할 수 없어요.';
  if (start > now + MAX_DAYS_AHEAD * 24 * HOUR) return `${MAX_DAYS_AHEAD}일 안의 시간을 골라 주세요.`;
  if (!Number.isInteger(hours) || hours < 1 || hours > SANE_HOURS) return '사용 시간을 확인해 주세요.';
  if (!Array.isArray(apps) || !apps.length || !apps.every(id => PC_APPS.some(app => app.id === id))) return '쓸 프로그램을 골라 주세요.';
  if (list.some(item => item.owner === owner && item.state !== 'rejected' && item.end > now)) return '이미 예약이 있어요. 끝나거나 취소한 뒤에 다시 예약해 주세요.';
  if (overlaps(list, start, start + hours * HOUR)) return '다른 예약과 시간이 겹쳐요.';
  return null;
}

/** An administrator's answer to a request. Returns why it cannot be given, or null. */
export function decide(list: Booking[], id: string, approve: boolean, now: number): { list: Booking[]; why: string | null } {
  const item = list.find(one => one.id === id && one.state === 'pending' && one.end > now);
  if (!item) return { list, why: '이미 처리했거나 취소된 신청이에요.' };
  if (approve && overlaps(list, item.start, item.end)) return { list, why: '그사이 다른 예약이 들어와 시간이 겹쳐요. 거절한 뒤 다른 시간으로 다시 신청하게 해 주세요.' };
  return { list: list.map(one => one !== item ? one : { ...item, state: approve ? undefined : 'rejected' }), why: null };
}

export const activeAt = (list: Booking[], now: number) => list.find(item => !item.state && item.start <= now && now < item.end) ?? null;
