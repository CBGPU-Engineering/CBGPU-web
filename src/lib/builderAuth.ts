import 'server-only';
import type { NextRequest } from 'next/server';
import { AiFailure, aiIdentity, aiUserClient } from '@/lib/aiServer';

/** The account allowed to build and publish. */
export async function builderOwner(request: NextRequest): Promise<string> {
  // Same account, school-permission and origin checks as the rest of CBGPU AI.
  if (process.env.CBGPU_DEMO !== '1') return (await aiIdentity(request, false)).owner;
  // Demo tokens are synthetic (no real session to look up); the proxy serves the demo on loopback only.
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] ?? '';
  const { data: { user } } = await aiUserClient(token).auth.getUser(token);
  if (!user) throw new AiFailure('로그인이 필요해요.', 401);
  return user.id;
}
