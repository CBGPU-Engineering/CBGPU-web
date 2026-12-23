import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { MAX_PROMPT } from '@/lib/appBuilder';
import { parseQuestions, QUESTION_PROMPT } from '@/lib/appQuestions';
import { builderOwner } from '@/lib/builderAuth';
import { pcLoad } from '@/lib/pcStore';
import { readJsonBody, WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
const limiter = new WindowRateLimiter(10, 60_000);
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Questions to settle before building. An empty list means "just build". */
export async function POST(request: NextRequest) {
  const host = process.env.OLLAMA_URL?.split(',')[0]?.trim().replace(/\/$/, '');
  if (!host) return reply(503, { message: '말로 만들기 기능이 아직 설정되지 않았어요.' });
  try {
    const owner = await builderOwner(request);
    if (!limiter.allow(owner)) return reply(429, { message: '잠시 후 다시 이용해 주세요.' });
    const body = await readJsonBody(request, 10_000) as { prompt?: unknown } | null;
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > MAX_PROMPT) return reply(400, { message: '요청은 1,000자 이내로 입력해 주세요.' });
    const booked = await pcLoad();
    const response = await fetch(`${host}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL || 'qwen4:35b-a3b', stream: false, format: 'json', think: false,
        messages: [{ role: 'system', content: QUESTION_PROMPT }, { role: 'user', content: prompt }],
        options: { num_ctx: 32_768, num_predict: 700, temperature: 0.3 },
        ...booked?.({ num_ctx: 32_768, num_predict: 700, temperature: 0.3 }),
      }),
      signal: AbortSignal.timeout(90_000),
      cache: 'no-store',
    });
    const content = response.ok ? (await response.json())?.message?.content ?? '' : '';
    return reply(200, { questions: parseQuestions(content) });
  } catch (cause) {
    if (cause instanceof AiFailure) return reply(cause.status, { message: cause.message });
    // Questions are a help, not a gate: a slow or missing model must not block building.
    return reply(200, { questions: [] });
  }
}
