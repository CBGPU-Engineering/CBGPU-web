import 'server-only';
// The website's side of scripts/minecraft-host.mts, which runs on the same computer.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export type HostState = { id: string; ready: boolean; players: string[] };

const home = () => process.env.CBGPU_MC_DIR || path.join(homedir(), '.cbgpu-minecraft');

async function call(route: string): Promise<Response | null> {
  // Off unless the host opts in, so a demo with shared passwords cannot touch the school's servers.
  if (process.env.CBGPU_MC !== '1') return null;
  try {
    const token = readFileSync(path.join(home(), 'control.token'), 'utf8').trim();
    return await fetch(`http://127.0.0.1:${Number(process.env.CBGPU_MC_CONTROL_PORT || 25580)}${route}`, {
      headers: { 'X-CBGPU-MC': token }, cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
  } catch { return null; }
}

export async function hostStatus(): Promise<HostState[] | null> {
  const response = await call('/status');
  return response?.ok ? (await response.json()).servers : null;
}

/** Outside addresses in the order of SERVERS: addresses.json next to the worlds, as { "java": [...] }. */
export function address(index: number): string | null {
  try { return JSON.parse(readFileSync(path.join(home(), 'addresses.json'), 'utf8')).java?.[index] ?? null; }
  catch { return null; }
}
