import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { builderOwner } from '@/lib/builderAuth';
import { pcLoad } from '@/lib/pcStore';
import { readJsonBody, WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
const limiter = new WindowRateLimiter(20, 60_000);
const fail = (status: number, message: string) => NextResponse.json({ message }, { status });
const SYSTEM = '너는 CBGPU의 AI야. 충북과학고 학생을 돕고, 묻는 언어로 정확하고 간결하게 답해. 모르면 모른다고 말해.';

/** Chat with the model on the hosting computer. The reply is streamed as plain text. */
export async function POST(request: NextRequest) {
  const host = process.env.OLLAMA_URL?.split(',')[0]?.trim().replace(/\/$/, '');
  if (!host) return fail(503, '채팅이 아직 설정되지 않았어요.');
  try {
    const owner = await builderOwner(request);
    if (!limiter.allow(owner)) return fail(429, '잠시 후 다시 이용해 주세요.');
    const body = await readJsonBody(request, 200_000) as { messages?: unknown } | null;
    const messages = (Array.isArray(body?.messages) ? body.messages : []).slice(-20).flatMap((item: { role?: unknown; content?: unknown }) =>
      (item?.role === 'user' || item?.role === 'assistant') && typeof item.content === 'string' ? [{ role: item.role, content: item.content.slice(0, 8000) }] : []);
    if (messages.at(-1)?.role !== 'user') return fail(400, '보낼 말을 입력해 주세요.');
    const booked = await pcLoad();
    const upstream = await fetch(`${host}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL || 'qwen4:35b-a3b', stream: true, think: false, keep_alive: '30m',
        messages: [{ role: 'system', content: SYSTEM }, ...messages],
        options: { num_ctx: 32_768, num_predict: 4000 },
        ...booked?.({ num_ctx: 32_768, num_predict: 4000 }),
      }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(300_000)]),
      cache: 'no-store',
    });
    if (!upstream.ok || !upstream.body) return fail(503, 'AI가 응답하지 못했어요. 잠시 후 다시 시도해 주세요.');
    let rest = '';
    const text = upstream.body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream<string, string>({
      transform(chunk, controller) {
        const lines = (rest + chunk).split('\n');
        rest = lines.pop() ?? '';
        for (const line of lines.filter(Boolean)) controller.enqueue(JSON.parse(line).message?.content ?? '');
      },
    })).pipeThrough(new TextEncoderStream());
    return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch (cause) {
    return cause instanceof AiFailure ? fail(cause.status, cause.message) : fail(503, 'AI에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
}
