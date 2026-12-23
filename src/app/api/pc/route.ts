import { randomInt, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { builderOwner } from '@/lib/builderAuth';
import { codeLink, codeOrigin } from '@/lib/pcCode';
import { refusal } from '@/lib/pcRules';
import { bookings, changeBookings, sweepWorkspaces } from '@/lib/pcStore';
import { WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const limiter = new WindowRateLimiter(60, 60_000);
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function handle(request: NextRequest, work: (owner: string) => Promise<NextResponse>) {
  try {
    const owner = await builderOwner(request);
    if (!limiter.allow(owner)) return reply(429, { message: '잠시 후 다시 이용해 주세요.' });
    return await work(owner);
  } catch (cause) {
    if (cause instanceof AiFailure) return reply(cause.status, { message: cause.message });
    console.error('pc', cause);
    return reply(503, { message: '예약을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' });
  }
}

export async function GET(request: NextRequest) {
  return handle(request, async owner => reply(200, {
    remoteCode: Boolean(codeOrigin()),
    // Other people's bookings show only their time.
    bookings: (await bookings()).sort((a, b) => a.start - b.start).map(item => item.owner === owner
      ? { id: item.id, start: item.start, end: item.end, apps: item.apps, code: item.code, mine: true }
      : { id: item.id, start: item.start, end: item.end, mine: false }),
  }));
}

export async function POST(request: NextRequest) {
  return handle(request, async owner => {
    const body = await request.json().catch(() => null) as { start?: unknown; hours?: unknown; apps?: unknown; open?: unknown } | null;
    if (body?.open !== undefined) {
      const now = Date.now();
      const item = (await bookings()).find(one => one.id === body.open && one.owner === owner && one.start <= now && now < one.end && one.apps.includes('vscode'));
      if (!item || !codeOrigin()) return reply(409, { message: '예약한 시간에만 열 수 있어요.' });
      return reply(200, { url: await codeLink(item.id) });
    }
    const start = Number(body?.start), hours = Number(body?.hours);
    const message = await changeBookings(list => {
      const why = refusal(list, owner, start, hours, body?.apps, Date.now());
      if (why) return { list, result: why };
      const item = { id: randomUUID(), owner, start, end: start + hours * 3_600_000, apps: body!.apps as string[], code: String(randomInt(0, 1_000_000)).padStart(6, '0') };
      return { list: [...list, item], result: '' };
    });
    return message ? reply(409, { message }) : reply(201, {});
  });
}

export async function DELETE(request: NextRequest) {
  return handle(request, async owner => {
    const id = request.nextUrl.searchParams.get('id');
    await changeBookings(list => ({ list: list.filter(item => !(item.id === id && item.owner === owner)), result: null }));
    await sweepWorkspaces();
    return reply(200, {});
  });
}
