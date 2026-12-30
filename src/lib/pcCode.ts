import 'server-only';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { PcTab } from './pcRules';

/** Where each tab is served (gpu-pc/isaac/host.mjs), or '' while it is not set up. */
const origin = (tab: PcTab) => (tab === 'vscode' ? process.env.CBGPU_CODE_ORIGIN : process.env.CBGPU_ISAAC_ORIGIN) ?? '';
export const spaceReady = () => Boolean(origin('vscode') && origin('isaac'));

/** A one-minute, one-use link into one tab of a booking's space. The host checks the booking again. */
export async function spaceLink(bookingId: string, tab: PcTab) {
  const file = process.env.CBGPU_CODE_KEY_FILE || path.join(/*turbopackIgnore: true*/ homedir(), '.cbgpu-gpu', 'code.key');
  const key = (await readFile(/*turbopackIgnore: true*/ file, 'utf8')).trim();
  const text = Buffer.from(JSON.stringify({ id: bookingId, app: tab, exp: Date.now() + 60_000, once: randomUUID() })).toString('base64url');
  const ticket = text + '.' + createHmac('sha256', key).update('ticket:' + text).digest('base64url');
  return `${origin(tab)}/enter?ticket=${ticket}`;
}
