import { Script } from 'node:vm';
import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { cleanAssets, fillAssets } from '@/lib/appAssets';
import { findProblem, MAX_BUILT, MAX_SERVER } from '@/lib/appBuilder';
import { appUrl } from '@/lib/appHost';
import { projectOwner, publishApp } from '@/lib/appStore';
import { builderOwner } from '@/lib/builderAuth';
import { readJsonBody, WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
const limiter = new WindowRateLimiter(10, 60_000);
const fail = (status: number, message: string) => NextResponse.json({ message }, { status });

export async function POST(request: NextRequest) {
  try {
    const owner = await builderOwner(request);
    if (!limiter.allow(owner)) return fail(429, '잠시 후 다시 이용해 주세요.');
    const body = await readJsonBody(request, 4_000_000) as { html?: unknown; id?: unknown; server?: unknown; project?: unknown; assets?: unknown } | null;
    const html = typeof body?.html === 'string' ? body.html : '';
    const id = typeof body?.id === 'string' && /^[a-f0-9]{16}$/.test(body.id) ? body.id : undefined;
    if (findProblem(html || null, code => { new Script(code); }, MAX_BUILT)) return fail(400, '배포할 수 없는 페이지예요. 한 번 더 고쳐 달라고 해 주세요.');
    const server = typeof body?.server === 'string' ? body.server : '';
    if (server.length > MAX_SERVER) return fail(400, '서버 코드가 너무 길어요.');
    // People building together publish one app, which stays the work owner's.
    const holder = typeof body?.project === 'string' ? projectOwner(owner, body.project) : null;
    const published = publishApp(holder ?? owner, fillAssets(html, cleanAssets(body?.assets)), id, server);
    if (!published) return fail(409, '배포하지 못했어요. 앱은 계정당 20개까지 만들 수 있어요.');
    return NextResponse.json({ id: published, path: '/hosted/' + published, url: appUrl(published, process.env.CBGPU_APPS_DOMAIN) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (cause) {
    return cause instanceof AiFailure ? fail(cause.status, cause.message) : fail(503, '배포하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
}
