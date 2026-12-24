// For the lock screen and guard on the GPU computer itself. Never answers through the tunnel.
import { NextRequest, NextResponse } from 'next/server';
import { activeAt } from '@/lib/pcRules';
import { bookings, freeGpu, openWorkspace, sweepWorkspaces } from '@/lib/pcStore';
import { WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const tries = new WindowRateLimiter(5, 60_000);
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const local = (request: NextRequest) => !request.headers.get('cf-connecting-ip') && /^127\.0\.0\.1(:\d+)?$/.test(request.headers.get('host') ?? '');

export async function GET(request: NextRequest) {
  if (!local(request)) return reply(404, {});
  await sweepWorkspaces();
  const active = activeAt(await bookings(), Date.now());
  if (active) await freeGpu(active.id);
  return reply(200, { active: active && { id: active.id, end: active.end, apps: active.apps } });
}

export async function POST(request: NextRequest) {
  if (!local(request)) return reply(404, {});
  if (!tries.allow('code')) return reply(429, { message: '너무 많이 틀렸어요. 1분 뒤에 다시 입력해 주세요.' });
  const body = await request.json().catch(() => null) as { code?: unknown } | null;
  const active = activeAt(await bookings(), Date.now());
  if (!active || body?.code !== active.code) return reply(403, { message: '지금 시간의 예약 번호가 아니에요.' });
  await freeGpu(active.id);
  return reply(200, { id: active.id, end: active.end, apps: active.apps, workspace: await openWorkspace(active.id) });
}
