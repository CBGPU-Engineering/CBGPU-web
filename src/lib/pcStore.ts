import 'server-only';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Booking } from './pcRules';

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
