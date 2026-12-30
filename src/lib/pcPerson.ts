import 'server-only';
import type { NextRequest } from 'next/server';
import { aiUserClient } from './aiServer';

/** Who is asking, read as the signed-in user from their own profile. `owner` is already verified by builderOwner. */
export async function pcPerson(request: NextRequest, owner: string) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] ?? '';
  const { data, error } = await aiUserClient(token).from('profiles').select('full_name,student_id,is_admin').eq('id', owner).maybeSingle();
  if (error) console.error('pc profile', error.message);
  return { admin: !error && data?.is_admin === true, name: [data?.student_id, data?.full_name].filter(Boolean).join(' ') };
}
