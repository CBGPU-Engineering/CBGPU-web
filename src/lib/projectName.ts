// A short name for saved work, from what was actually made.
import 'server-only';
import { pcLoad } from '@/lib/pcStore';

export function cleanName(reply: string): string {
  const line = reply.trim().split('\n')[0] ?? '';
  return line.replace(/^(이름|제목)\s*[:：]\s*/, '').replace(/["'`*#<>“”‘’.]/g, '').trim().slice(0, 30);
}

/** Null when the local AI cannot answer; the request text stays as the title then. */
export async function nameProject(request: string, source: string): Promise<string | null> {
  const host = (process.env.OLLAMA_URL ?? '').split(',')[0].trim().replace(/\/$/, '');
  if (!host) return null;
  const model = process.env.OLLAMA_MODEL || 'qwen4:35b-a3b';
  const options = { num_ctx: 32_768, num_predict: 600, temperature: 0.2 };
  try {
    const response = await fetch(host + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({
        model, stream: false, keep_alive: '30m', think: model.startsWith('gpt-oss') ? 'low' : false, options,
        ...(await pcLoad())?.(options),
        messages: [
          { role: 'system', content: '만든 웹 앱의 이름을 한국어 2~15자로 지어라. 무엇을 하는 앱인지 드러나야 한다. 예: 동아리 회비 장부, 급식 메뉴 투표. 이름만 한 줄로 답하라.' },
          { role: 'user', content: `요청: ${request.slice(0, 500)}\n\n코드 일부:\n${source.slice(0, 1500)}` },
        ],
      }),
    });
    return response.ok ? cleanName((await response.json()).message?.content ?? '') || null : null;
  } catch {
    return null;
  }
}
