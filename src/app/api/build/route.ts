import { Script } from 'node:vm';
import { NextRequest, NextResponse } from 'next/server';
import { AiFailure } from '@/lib/aiServer';
import { runPage } from '@/lib/appVerify';
import { builderOwner } from '@/lib/builderAuth';
import { pcLoad } from '@/lib/pcStore';
import { extractHtml, extractReact, extractServer, findDataProblem, findProblem, MAX_BUILT, MAX_HTML, MAX_PROMPT, MAX_SERVER } from '@/lib/appBuilder';
import { bundleReact } from '@/lib/appBundle';
import { contextFor, withAttachments } from '@/lib/attachments';
import { PLAN_PROMPT, REVIEW_PROMPT, SYSTEM_PROMPT } from '@/lib/appDesign';
import { readJsonBody, RequestBodyError, WindowRateLimiter } from '@/lib/requestSecurity';

export const runtime = 'nodejs';
export const maxDuration = 600;

const limiter = new WindowRateLimiter(6, 60_000);
const ATTEMPTS = 4;
const MAX_PER_HOST = 2;
const active = new Map<string, number>();

/** OLLAMA_URL takes a comma-separated list, one entry per GPU computer. */
function pickHost(): string | null {
  const hosts = (process.env.OLLAMA_URL ?? '').split(',').map(host => host.trim().replace(/\/$/, '')).filter(Boolean);
  const free = hosts.sort((a, b) => (active.get(a) ?? 0) - (active.get(b) ?? 0))[0];
  return free && (active.get(free) ?? 0) < MAX_PER_HOST ? free : null;
}

const fail = (status: number, message: string) => NextResponse.json({ message }, { status });

export async function POST(request: NextRequest) {
  if (!process.env.OLLAMA_URL) return fail(503, '말로 만들기 기능이 아직 설정되지 않았어요.');

  let owner: string;
  try {
    owner = await builderOwner(request);
  } catch (cause) {
    return cause instanceof AiFailure ? fail(cause.status, cause.message) : fail(503, '계정을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  let body: { prompt?: unknown; html?: unknown; fresh?: unknown; server?: unknown; files?: unknown; images?: unknown; imageNames?: unknown };
  try {
    body = (await readJsonBody(request, 7_000_000) ?? {}) as typeof body;
  } catch (cause) {
    return fail(cause instanceof RequestBodyError ? cause.status : 400, '요청을 읽지 못했어요.');
  }
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const html = typeof body.html === 'string' ? body.html : '';
  const asked = prompt ? withAttachments(prompt, body.files, body.images) : null;
  if (!asked) return fail(400, '요청과 첨부한 글이 너무 길어요. 10만 자 안으로 줄여 주세요.');
  if (!html || html.length > MAX_HTML) return fail(400, '지금 앱이 너무 커서 고칠 수 없어요.');
  if (!limiter.allow(owner)) return fail(429, '잠시 후 다시 이용해 주세요.');

  const host = pickHost();
  if (!host) return fail(429, '지금 만드는 사람이 많아요. 잠시 후 다시 시도해 주세요.');
  active.set(host, (active.get(host) ?? 0) + 1);

  const model = process.env.OLLAMA_MODEL || 'qwen4:35b-a3b';
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(570_000)]);
  const currentServer = typeof body.server === 'string' ? body.server.slice(0, MAX_SERVER) : '';
  const started = Date.now();
  const generate = async (report: (status: string, draft?: { html: string; source: string; server: string }) => void): Promise<object> => {
  try {
    let best: { html: string; source: string; server: string; attempts: number } | null = null;
    const done = (built: { html: string; source: string; server: string }, attempts: number, note: string) => ({ html: built.html, source: built.source, server: built.server, attempts, note, seconds: Math.round((Date.now() - started) / 1000), model });
    const ask = async (messages: { role: string; content: string; images?: string[] }[]): Promise<string | null> => {
      const booked = await pcLoad();
      // The model used during a booking cannot look at images.
      const sent = booked ? messages.map(({ role, content }) => ({ role, content })) : messages;
      const options = { num_ctx: contextFor(messages), num_predict: 16_000, temperature: 0.3 };
      const response = await fetch(`${host}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model, messages: sent, stream: true, // a slow model would otherwise hit fetch's 5 minute header timeout
          keep_alive: '30m', // reloading a 20GB model costs more than the answer to a small edit
          think: model.startsWith('gpt-oss') ? (process.env.OLLAMA_THINK || 'medium') : false,
          options,
          ...booked?.(options),
        }),
        signal,
        cache: 'no-store',
      });
      if (!response.ok) return null;
      return (await response.text()).split('\n').filter(Boolean).map(line => JSON.parse(line).message?.content ?? '').join('');
    };
    // A new app gets a plan first; an edit goes straight to the current source.
    const names = (Array.isArray(body.imageNames) ? body.imageNames : []).filter((n): n is string => typeof n === 'string' && /^cbgpu-image-\d$/.test(n));
    if (names.length) asked.content += `\n\n첨부 이미지를 페이지에 넣을 수 있어요. 순서대로 src="${names.join('", src="')}" 를 그대로 쓰세요. 다른 주소는 쓰지 마세요.`;
    const pictures = asked.images.length ? { images: asked.images } : {};
    let spec = '';
    if (body.fresh === true) {
      report('어떻게 만들지 기획하는 중이에요.');
      spec = await ask([{ role: 'system', content: PLAN_PROMPT }, { role: 'user', content: asked.content, ...pictures }]) ?? '';
    }
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', ...pictures, content: spec ? `Request: ${asked.content}\n\nSpec:\n${spec}` : `Request: ${asked.content}\n\nCurrent source:\n${html}${currentServer ? `\n\nCurrent server block:\n\`\`\`server\n${currentServer}\n\`\`\`` : ''}` },
    ];
    // Builds and runs one reply. `problem` is what the model should fix.
    const evaluate = async (content: string) => {
      const react = extractReact(content);
      const source = react ?? extractHtml(content);
      let page = source;
      let problem: string | null = null;
      if (react) {
        try { page = await bundleReact(react); }
        catch (error) { page = null; problem = 'React build failed: ' + String(error instanceof Error ? error.message : error).slice(0, 800); }
      }
      problem ??= findProblem(page, code => { new Script(code); }, react ? MAX_BUILT : MAX_HTML);
      problem ??= source ? findDataProblem(source) : null;
      // A reply without a server block keeps the one the app already has.
      const server = extractServer(content) ?? currentServer;
      try { if (server) new Script(server); }
      catch (error) { problem ??= 'Server block syntax error: ' + String(error instanceof Error ? error.message : error).slice(0, 300); }
      if (problem || !page || !source) return { problem, built: null };
      report('직접 실행해서 눌러 보는 중이에요.');
      const check = await runPage(page, server);
      return { problem: check.problem, built: { html: page, source, server, ran: check.ran } };
    };
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      report(attempt === 1 ? 'AI가 만드는 중이에요.' : `문제를 찾아서 고치는 중이에요. (${attempt}/${ATTEMPTS})`);
      const content = await ask(messages);
      if (content === null) return { message: '로컬 AI가 응답하지 못했어요.' };
      const { problem, built } = await evaluate(content);
      if (built && !problem) {
        const first = done(built, attempt,built.ran ? '실행 확인까지 했어요.' : '실행 확인은 하지 못했어요.');
        if (!spec) return first;
        // A new app gets one design review. Whatever it breaks is thrown away.
        // The first working version is shown at once; the review finishes behind it.
        report('먼저 만든 화면이에요. 빠진 것이 없는지 검토하고 다듬는 중이에요.', { html: built.html, source: built.source, server: built.server });
        const revised = await ask([...messages, { role: 'assistant', content }, { role: 'user', content: REVIEW_PROMPT }]).catch(() => null);
        // "OK" means nothing to fix, which saves writing the whole page a second time.
        if (revised?.trim().replace(/[.`]/g, '') === 'OK') return done(built, attempt, '실행 확인과 검토까지 했어요.');
        const better = revised ? await evaluate(revised) : null;
        return better?.built && !better.problem ? done(better.built, attempt,'실행 확인과 디자인 검토까지 했어요.') : first;
      }
      if (built) best = { html: built.html, source: built.source, server: built.server, attempts: attempt };
      messages.push({ role: 'assistant', content }, { role: 'user', content: `${problem}\nReply with the corrected complete code only, in the same format.` });
    }
    if (best) return done(best, best.attempts,'실행 중 오류가 남아 있어요. 한 번 더 고쳐 달라고 해 보세요.');
    return { message: '제대로 된 결과를 만들지 못했어요. 이전 화면은 그대로예요. 요청을 더 짧고 구체적으로 바꿔 보세요.' };
  } catch {
    return { message: '로컬 AI에 연결하지 못했거나 시간이 초과됐어요.' };
  } finally {
    active.set(host, (active.get(host) ?? 1) - 1);
  }
  };

  // One JSON object per line: progress first, the result (or a message without html) last.
  // The regular blank lines keep Cloudflare from dropping a silent response after 100s.
  const encoder = new TextEncoder();
  let beat: ReturnType<typeof setInterval>;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => { try { controller.enqueue(encoder.encode(text)); } catch { /* the browser left */ } };
      beat = setInterval(() => send('\n'), 15_000);
      const result = await generate((status, draft) => send(JSON.stringify({ status, draft }) + '\n'));
      clearInterval(beat);
      send(JSON.stringify(result) + '\n');
      try { controller.close(); } catch { /* already closed */ }
    },
    cancel() { clearInterval(beat); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } });
}