import { randomInt, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { builderOwner } from '@/lib/builderAuth';
import { spaceLink, spaceReady } from '@/lib/pcCode';
import { pcPerson } from '@/lib/pcPerson';
import { decide, FREE_HOURS, PC_TABS, REASON_MAX, REASON_MIN, refusal } from '@/lib/pcRules';
import { bookings, changeBookings } from '@/lib/pcStore';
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
  return handle(request, async owner => {
   const [list, person] = await Promise.all([bookings(), pcPerson(request, owner)]);
   return reply(200, {
    ready: spaceReady(),
    admin: person.admin,
    // Only administrators see who asks for a long booking and why.
    requests: person.admin ? list.filter(item => item.state === 'pending').map(item => ({ id: item.id, start: item.start, end: item.end, reason: item.reason, name: item.name })) : undefined,
    // Other people's bookings show only their time, never their password.
    bookings: list.filter(item => !item.state || item.owner === owner).sort((a, b) => a.start - b.start).map(item => item.owner === owner
      ? { id: item.id, start: item.start, end: item.end, mine: true, state: item.state, code: item.state ? undefined : item.code }
      : { id: item.id, start: item.start, end: item.end, mine: false }),
   });
  });
}

export async function POST(request: NextRequest) {
  return handle(request, async owner => {
    const body = await request.json().catch(() => null) as { start?: unknown; hours?: unknown; open?: unknown; tab?: unknown; reason?: unknown; decide?: unknown; approve?: unknown } | null;
    if (body?.open !== undefined) {
      const now = Date.now();
      const item = (await bookings()).find(one => one.id === body.open && one.owner === owner && !one.state && one.start <= now && now < one.end && one.apps.includes('isaac'));
      const tab = PC_TABS.find(one => one.id === body.tab);
      if (!item || !tab || !spaceReady()) return reply(409, { message: '예약한 시간에만 열 수 있어요.' });
      return reply(200, { url: await spaceLink(item.id, tab.id) });
    }
    if (body?.decide !== undefined) {
      if (!(await pcPerson(request, owner)).admin) return reply(403, { message: '관리자만 승인할 수 있어요.' });
      if (typeof body.decide !== 'string' || typeof body.approve !== 'boolean') return reply(400, { message: '요청을 확인해 주세요.' });
      const id = body.decide, approve = body.approve;
      const why = await changeBookings(list => { const answer = decide(list, id, approve, Date.now()); return { list: answer.list, result: answer.why }; });
      return why ? reply(409, { message: why }) : reply(200, {});
    }
    // Only the GPU computer keeps the booking list; a copy elsewhere would take bookings nobody can use.
    if (!spaceReady()) return reply(503, { message: 'Isaac Sim 예약은 isaac.cbgpu.com에서 할 수 있어요.' });
    const start = Number(body?.start), hours = Number(body?.hours);
    const long = hours > FREE_HOURS, reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (long && (reason.length < REASON_MIN || reason.length > REASON_MAX)) return reply(400, { message: `하루보다 길게 쓰려면 사유를 ${REASON_MIN}~${REASON_MAX}자로 적어 주세요.` });
    const name = long ? (await pcPerson(request, owner)).name : '';
    const message = await changeBookings(list => {
      const why = refusal(list, owner, start, hours, ['isaac'], Date.now());
      if (why) return { list, result: why };
      const item = { id: randomUUID(), owner, start, end: start + hours * 3_600_000, apps: ['isaac'], code: String(randomInt(0, 1_000_000)).padStart(6, '0'), ...(long ? { state: 'pending' as const, reason, name } : {}) };
      return { list: [...list.filter(one => !(one.owner === owner && one.state === 'rejected')), item], result: '' };
    });
    return message ? reply(409, { message }) : reply(201, {});
  });
}

export async function DELETE(request: NextRequest) {
  return handle(request, async owner => {
    const id = request.nextUrl.searchParams.get('id');
    // An administrator can end anyone's booking: long ones have no limit.
    const admin = (await bookings()).some(item => item.id === id && item.owner !== owner) && (await pcPerson(request, owner)).admin;
    await changeBookings(list => ({ list: list.filter(item => !(item.id === id && (item.owner === owner || admin))), result: null }));
    return reply(200, {});
  });
}
