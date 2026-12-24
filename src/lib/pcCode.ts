import 'server-only';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

/** Where the browser VS Code is served (gpu-pc/code/host.mjs), or '' while it is not set up. */
export const codeOrigin = () => process.env.CBGPU_CODE_ORIGIN ?? '';

/** A one-minute, one-use link into the closed workspace of a booking. The host checks the booking again. */
export async function codeLink(bookingId: string) {
  const file = process.env.CBGPU_CODE_KEY_FILE || path.join(/*turbopackIgnore: true*/ homedir(), '.cbgpu-gpu', 'code.key');
  const key = (await readFile(/*turbopackIgnore: true*/ file, 'utf8')).trim();
  const text = Buffer.from(JSON.stringify({ id: bookingId, exp: Date.now() + 60_000, once: randomUUID() })).toString('base64url');
  const ticket = text + '.' + createHmac('sha256', key).update('ticket:' + text).digest('base64url');
  return `${codeOrigin()}/enter?ticket=${ticket}`;
}
