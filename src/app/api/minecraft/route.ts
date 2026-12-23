import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { builderOwner } from '@/lib/builderAuth';
import { SERVERS } from '@/lib/mcRules';
import { address, hostStatus } from '@/lib/mcServers';
import { WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
const limiter = new WindowRateLimiter(60, 60_000);
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function handle(request: NextRequest, work: () => Promise<NextResponse>) {
  try {
    const owner = await builderOwner(request);
    if (!limiter.allow(owner)) return reply(429, { message: '잠시 후 다시 이용해 주세요.' });
    return await work();
  } catch (cause) {
    if (cause instanceof AiFailure) return reply(cause.status, { message: cause.message });
    console.error('minecraft', cause);
    return reply(503, { message: '서버 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.' });
  }
}

export async function GET(request: NextRequest) {
  return handle(request, async () => {
    const states = await hostStatus();
    return reply(200, {
      servers: SERVERS.map((server, index) => {
        const state = states?.find(item => item.id === server.id);
        return { id: server.id, ready: state?.ready ?? false, players: state?.players.length ?? 0, address: address(index) };
      }),
    });
  });
}
