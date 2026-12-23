import 'server-only';
import type { NextRequest } from 'next/server';
import { AiFailure, aiIdentity, aiUserClient } from '@/lib/aiServer';
import { requireAiSchoolAccess } from '@/lib/aiSchoolAccess';

/** The account allowed to build and publish. */
export async function builderOwner(request: NextRequest): Promise<string> {
  // Same account, school-permission and origin checks as the rest of CBGPU AI.
  if (process.env.CBGPU_DEMO !== '1' && !process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.CBGPU_BUILDER_URL) return ownerByOwnToken(request);
  if (process.env.CBGPU_DEMO !== '1') return (await aiIdentity(request, false)).owner;
  // Demo tokens are synthetic (no real session to look up); the proxy serves the demo on loopback only.
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] ?? '';
  const { data: { user } } = await aiUserClient(token).auth.getUser(token);
  if (!user) throw new AiFailure('로그인이 필요해요.', 401);
  return user.id;
}

/**
 * The GPU computer holds no service key. It asks the database as the signed-in user: is this session
 * still alive, and may this account use AI at its current school. Anything unclear is refused.
 */
async function ownerByOwnToken(request: NextRequest) {
  const origin = request.headers.get('origin');
  const own = [process.env.CBGPU_BUILDER_URL, process.env.CBGPU_MINECRAFT_URL].flatMap(url => url && URL.canParse(url) ? [new URL(url).origin] : []);
  if (!['GET', 'HEAD'].includes(request.method) && origin && !own.includes(origin)) throw new AiFailure('허용되지 않은 요청 주소예요.', 403);
  const token = request.headers.get('authorization')?.match(/^Bearer\s+([^\s,]{1,8192})$/i)?.[1];
  if (!token) throw new AiFailure('CBGPU 계정으로 로그인해 주세요.', 401);
  const client = aiUserClient(token);
  const { data: { user }, error } = await client.auth.getUser(token);
  if (error || !user) throw new AiFailure('로그인이 필요해요.', 401);
  const session = await client.rpc('cbgpu_self_session_status');
  if (session.error || (session.data as { valid?: boolean } | null)?.valid !== true) throw new AiFailure('다시 로그인해 주세요.', 401);
  await requireAiSchoolAccess({ isKey: false, schoolHeader: null }, async () => {
    const contexts = await client.rpc('cbgpu_school_resource_contexts');
    if (contexts.error) throw new AiFailure('AI 권한을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.', 503);
    return contexts.data;
  }, async school => {
    const allowed = await client.rpc('cbgpu_can_use_resource', { resource: 'ai', target_school: school });
    return !allowed.error && allowed.data === true;
  });
  return user.id;
}
