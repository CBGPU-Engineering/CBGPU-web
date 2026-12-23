// The builder's saved work: continue it later, or together with the people you invite.
import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { cleanAssets } from '@/lib/appAssets';
import { appUrl } from '@/lib/appHost';
import { inviteCode, joinProject, listProjects, readProject, saveProject, setBusy, stopSharing } from '@/lib/appStore';
import { builderOwner } from '@/lib/builderAuth';
import { cleanName, nameProject } from '@/lib/projectName';
import { readJsonBody, WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const limiter = new WindowRateLimiter(120, 60_000);
const joins = new WindowRateLimiter(5, 60_000);
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const ID = /^[a-f0-9]{16}$/;

async function handle(request: NextRequest, work: (owner: string) => Promise<NextResponse>) {
  try {
    const owner = await builderOwner(request);
    if (!limiter.allow(owner)) return reply(429, { message: '잠시 후 다시 이용해 주세요.' });
    return await work(owner);
  } catch (cause) {
    return cause instanceof AiFailure ? reply(cause.status, { message: cause.message }) : reply(503, { message: '저장한 작업을 처리하지 못했어요.' });
  }
}

export async function GET(request: NextRequest) {
  return handle(request, async owner => {
    const id = request.nextUrl.searchParams.get('id');
    if (!id) return reply(200, { projects: listProjects(owner) });
    const found = ID.test(id) ? readProject(owner, id) : null;
    if (!found) return reply(404, { message: '저장한 작업이 없거나 함께하기가 끝났어요.' });
    const { rev, mine, code, shared, busy, app } = found;
    const info = { rev, mine, code, shared, busy };
    if (found.data) return reply(200, request.nextUrl.searchParams.get('rev') === String(rev) ? { ...info, same: true } : { ...JSON.parse(found.data), ...info });
    return reply(200, { app: { html: app!.html, server: app!.server, published: { id: app!.id, url: appUrl(app!.id, process.env.CBGPU_APPS_DOMAIN) || '/hosted/' + app!.id } } });
  });
}

type Body = { action?: unknown; id?: unknown; code?: unknown; on?: unknown; by?: unknown; rev?: unknown; title?: unknown; name?: unknown; history?: unknown; messages?: unknown; published?: { id?: unknown; url?: unknown } | null; assets?: unknown };

export async function POST(request: NextRequest) {
  return handle(request, async owner => {
    const body = (await readJsonBody(request, 7_000_000) ?? {}) as Body;
    const id = typeof body.id === 'string' && ID.test(body.id) ? body.id : undefined;
    if (body.action === 'join') {
      if (!joins.allow(owner)) return reply(429, { message: '잠시 후 다시 입력해 주세요.' });
      const joined = typeof body.code === 'string' ? joinProject(owner, body.code.trim().toLowerCase()) : null;
      return joined ? reply(200, { id: joined }) : reply(404, { message: '초대 코드가 맞지 않거나 자리가 없어요.' });
    }
    if (body.action === 'invite') {
      const code = id ? inviteCode(owner, id) : null;
      return code ? reply(200, { code }) : reply(403, { message: '작업을 만든 사람만 초대할 수 있어요.' });
    }
    if (body.action === 'stop') { if (id) stopSharing(owner, id); return reply(200, {}); }
    if (body.action === 'busy') {
      const name = typeof body.by === 'string' ? body.by.slice(0, 20) : '친구';
      return id && setBusy(owner, name, id, body.on === true) ? reply(200, {}) : reply(409, { message: '다른 사람이 만드는 중이에요. 끝나면 다시 해 주세요.' });
    }
    if (!Array.isArray(body.history) || !Array.isArray(body.messages) || typeof body.title !== 'string') return reply(400, { message: '저장할 내용이 없어요.' });
    // Collaborators see each other's links, so only real app addresses are kept.
    const url = body.published?.url, appId = body.published?.id;
    const published = typeof appId === 'string' && ID.test(appId) && typeof url === 'string' && /^(https?:\/\/|\/hosted\/)/.test(url) ? { id: appId, url } : null;
    // Named once, after there is something made to name.
    let name = typeof body.name === 'string' ? cleanName(body.name) : '';
    const made = body.history.length > 1 ? body.history.at(-1) as { source?: unknown } : null;
    if (!name && typeof made?.source === 'string') name = await nameProject(body.title, made.source) ?? '';
    const saved = saveProject(owner, id, Number(body.rev) || 0, name || body.title.slice(0, 80), JSON.stringify({ name, history: body.history.slice(-5), messages: body.messages.slice(-100), published, assets: cleanAssets(body.assets) }), published?.id ?? null);
    if (saved === 'stale') return reply(409, { stale: true, message: '다른 사람이 먼저 바꿨어요.' });
    return saved ? reply(200, { ...saved, name }) : reply(409, { message: '저장한 작업이 너무 많아요.' });
  });
}
