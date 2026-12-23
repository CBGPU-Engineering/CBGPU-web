import 'server-only';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { activeAt, type Booking } from './pcRules';

// One small file on the GPU computer; the site is a single process there.
const file = () => process.env.CBGPU_PC_BOOKINGS || path.join(/*turbopackIgnore: true*/ homedir(), '.cbgpu-pc', 'bookings.json');
let queue: Promise<unknown> = Promise.resolve();

export async function bookings(): Promise<Booking[]> {
  try {
    const list = JSON.parse(await readFile(/*turbopackIgnore: true*/ file(), 'utf8')) as Booking[];
    return list.filter(item => item.end > Date.now());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/** Reads and rewrites the list one request at a time, so two people cannot take the same hour. */
export function changeBookings<T>(change: (list: Booking[]) => { list: Booking[]; result: T }): Promise<T> {
  const run = queue.then(async () => {
    const { list, result } = change(await bookings());
    const target = file();
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target + '.tmp', JSON.stringify(list));
    await rename(target + '.tmp', target);
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

/**
 * While someone is booked at the computer the GPU is theirs: the AI keeps answering from RAM on the
 * CPU, with a smaller model. Returns what to override in an Ollama request, or null when it is free.
 */
export async function pcLoad() {
  if (!activeAt(await bookings().catch(() => []), Date.now())) return null;
  const model = process.env.OLLAMA_BOOKED_MODEL || 'gpt-oss:20b';
  return (options: Record<string, number>) => ({
    model, keep_alive: '5m', think: model.startsWith('gpt-oss') ? 'low' : false, options: { ...options, num_gpu: 0 },
  });
}

let unloadedFor = '';
/** Once per booking, asks Ollama to drop whatever models it still holds in GPU memory. */
export async function freeGpu(bookingId: string) {
  const host = process.env.OLLAMA_URL?.split(',')[0]?.trim().replace(/\/$/, '');
  if (!host || unloadedFor === bookingId) return;
  unloadedFor = bookingId;
  try {
    const loaded = await (await fetch(host + '/api/ps', { signal: AbortSignal.timeout(5000) })).json() as { models?: { name: string }[] };
    for (const model of loaded.models ?? []) {
      await fetch(host + '/api/generate', { method: 'POST', body: JSON.stringify({ model: model.name, keep_alive: 0 }), signal: AbortSignal.timeout(20_000) });
    }
  } catch {
    unloadedFor = '';
  }
}
