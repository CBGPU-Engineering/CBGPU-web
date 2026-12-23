import { createHash } from 'node:crypto';
import { addRow, appHtml, appServer, listRows, MAX_ITEM, removeRow, updateRow } from '@/lib/appStore';
import { runAction } from '@/lib/cbgpuRunner';
import { readJsonBody, WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
const limiter = new WindowRateLimiter(120, 60_000);

// Published pages run in an opaque origin, so CORS is open. No cookies or accounts are involved:
// anyone who has an app's address can read and change that app's data.
const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });

export async function POST(request: Request, context: { params: Promise<{ id: string; collection: string }> }) {
  const { id, collection } = await context.params;
  if (!/^[a-f0-9]{16}$/.test(id) || !/^[a-z0-9_]{1,32}$/.test(collection) || !appHtml(id)) return reply(404, { message: 'Not found' });
  if (!limiter.allow(request.headers.get('cf-connecting-ip') ?? 'local')) return reply(429, { message: '잠시 후 다시 시도해 주세요.' });
  let body: { op?: unknown; id?: unknown; data?: unknown };
  try { body = (await readJsonBody(request, 10_000) ?? {}) as typeof body; } catch { return reply(400, { message: '요청을 읽지 못했어요.' }); }
  const rowId = typeof body.id === 'string' ? body.id : '';
  const data = body.data && typeof body.data === 'object' && !Array.isArray(body.data) && JSON.stringify(body.data).length <= MAX_ITEM ? body.data : null;
  if (body.op === 'call') {
    const call = data as { name?: unknown; input?: unknown } | null;
    const code = appServer(id);
    if (!code || typeof call?.name !== 'string') return reply(404, { message: '없는 기능이에요.' });
    // One-way label for "the same visitor", so server code can limit repeats without seeing an address.
    const visitor = createHash('sha256').update(id + (request.headers.get('cf-connecting-ip') ?? 'local')).digest('hex').slice(0, 16);
    const run = await runAction(code, call.name, call.input, {
      list: name => listRows(id, name),
      add: (name, value) => addRow(id, name, value),
      update: (name, row, value) => updateRow(id, name, row, value),
      remove: (name, row) => removeRow(id, name, row),
    }, visitor);
    return 'error' in run ? reply(400, { message: run.error }) : reply(200, { result: run.result });
  }
  // Collections starting with _ belong to the app's server code.
  if (collection.startsWith('_')) return reply(403, { message: '서버 전용 데이터예요.' });
  if (body.op === 'list') return reply(200, { result: listRows(id, collection) });
  if (body.op === 'remove') { removeRow(id, collection, rowId); return reply(200, { result: null }); }
  if (body.op === 'add' && data) {
    const row = addRow(id, collection, data);
    return row ? reply(200, { result: row }) : reply(409, { message: '저장 공간이 가득 찼어요.' });
  }
  if (body.op === 'update' && data) return reply(200, { result: updateRow(id, collection, rowId, data) });
  return reply(400, { message: '저장할 내용을 확인해 주세요.' });
}
