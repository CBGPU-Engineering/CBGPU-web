// The builder's saved work, so it can be opened again and continued.
import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { appUrl } from '@/lib/appHost';
import { listProjects, readProject, saveProject } from '@/lib/appStore';
import { builderOwner } from '@/lib/builderAuth';
import { cleanName, nameProject } from '@/lib/projectName';
import { readJsonBody, WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const limiter = new WindowRateLimiter(60, 60_000);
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
    if (!found) return reply(404, { message: '저장한 작업이 없어요.' });
    if (found.data) return reply(200, JSON.parse(found.data));
    const { app } = found;
    return reply(200, { app: { html: app!.html, server: app!.server, published: { id: app!.id, url: appUrl(app!.id, process.env.CBGPU_APPS_DOMAIN) || '/hosted/' + app!.id } } });
  });
}

export async function POST(request: NextRequest) {
  return handle(request, async owner => {
    const body = await readJsonBody(request, 3_000_000) as { id?: unknown; title?: unknown; name?: unknown; history?: unknown; messages?: unknown; published?: { id?: unknown } | null } | null;
    if (!Array.isArray(body?.history) || !Array.isArray(body.messages) || typeof body.title !== 'string') return reply(400, { message: '저장할 내용이 없어요.' });
    const id = typeof body.id === 'string' && ID.test(body.id) ? body.id : undefined;
    const app = typeof body.published?.id === 'string' && ID.test(body.published.id) ? body.published.id : null;
    // Named once, after there is something made to name.
    let name = typeof body.name === 'string' ? cleanName(body.name) : '';
    const made = body.history.length > 1 ? body.history.at(-1) as { source?: unknown } : null;
    if (!name && typeof made?.source === 'string') name = await nameProject(body.title, made.source) ?? '';
    const saved = saveProject(owner, id, name || body.title.slice(0, 80), JSON.stringify({ name, history: body.history.slice(-5), messages: body.messages.slice(-100), published: body.published ?? null }), app);
    return saved ? reply(200, { id: saved, name }) : reply(409, { message: '저장한 작업이 너무 많아요.' });
  });
}
