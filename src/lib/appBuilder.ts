// Pure helpers for the local-LLM app builder. No server secrets or network here.
import { KIT_CSS } from './appKit';
// Request and attached text together; more than this does not fit what the model can read at once.
export const MAX_PROMPT = 100_000;
export const MAX_HTML = 60_000;

/** A built page can carry the React runtime, so it may be much larger than its source. */
export const MAX_BUILT = 700_000;

export const MAX_SERVER = 20_000;
const SERVER_BLOCK = /```server[^\n]*\n([\s\S]*?)```/;

/** Server functions the app defines, if the reply has a ```server block. */
export const extractServer = (reply: string): string | null => reply.match(SERVER_BLOCK)?.[1].trim().slice(0, MAX_SERVER) || null;

/** The React module in a reply, or null when the reply is something else. */
export function extractReact(full: string): string | null {
  const reply = full.replace(SERVER_BLOCK, '');
  const code = (reply.match(/```(?:jsx|tsx|javascript|js|react)?\s*\n([\s\S]*?)```/)?.[1] ?? reply).trim();
  return /export\s+default\s/.test(code) && !/<!doctype html|<html[\s>]/i.test(code.slice(0, 200)) ? code : null;
}

export function extractHtml(reply: string): string | null {
  const start = reply.search(/<!doctype html|<html[\s>]/i);
  const end = reply.toLowerCase().lastIndexOf('</html>');
  if (start < 0 || end < start) return null;
  return reply.slice(start, end + '</html>'.length);
}

export function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match => !/type\s*=\s*["']?(?!text\/javascript|module)[a-z]/i.test(match[1]))
    .map(match => match[2])
    .filter(code => code.trim());
}

/** Data mistakes that look fine in the preview but break the published app. */
export function findDataProblem(source: string): string | null {
  if (/(?:useCollection|\bdb\.(?:list|add|update|remove))\(\s*['"`]_/.test(source))
    return 'The page must not touch collections starting with _; a published app refuses it. Keep those in server actions and let an action return what the page shows (for example counts).';
  if (/\b[A-Za-z]\w*\??\._id\b/.test(source)) return 'Saved items have `id`, not `_id`. Use item.id everywhere.';
  return null;
}

/** Returns a problem to send back to the model, or null. `parse` throws on a syntax error. */
export function findProblem(html: string | null, parse: (code: string) => void, limit = MAX_HTML): string | null {
  if (!html) return 'The reply was not a complete HTML document.';
  if (html.length > limit) return 'The document is too long. Make it shorter.';
  if (/<(?:script|img|iframe)\b[^>]*\bsrc\s*=\s*["']?(?:https?:)?\/\//i.test(html) || /<link\b[^>]*\bhref\s*=\s*["']?(?:https?:)?\/\//i.test(html))
    return 'Remove external resources; everything must be inline.';
  for (const code of inlineScripts(html)) {
    try { parse(code); } catch (error) { return 'JavaScript syntax error: ' + (error instanceof Error ? error.message : String(error)); }
  }
  return null;
}

// `db` inside a generated page. The preview keeps data in memory; a published app calls its own API.
const PREVIEW_DB = `window.db=(()=>{const s={};const c=n=>s[n]||(s[n]=[]);let id=0;return{list:async n=>c(n).map(x=>({...x})),add:async(n,d)=>{const x={...d,id:String(++id),createdAt:Date.now()};c(n).push(x);return{...x}},update:async(n,i,d)=>{const x=c(n).find(v=>v.id===i);if(x)Object.assign(x,d,{id:i});return x?{...x}:null},remove:async(n,i)=>{s[n]=c(n).filter(v=>v.id!==i)}}})();`;
const hostedDb = (appId: string) => `window.db=(()=>{const call=async(n,body)=>{const r=await fetch('/api/hosted/${appId}/'+encodeURIComponent(n),{method:'POST',body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.message);return d.result};window.api=(name,input)=>call('_call',{op:'call',data:{name,input}});return{list:n=>call(n,{op:'list'}),add:(n,data)=>call(n,{op:'add',data}),update:(n,id,data)=>call(n,{op:'update',id,data}),remove:(n,id)=>call(n,{op:'remove',id})}})();`;

function withHead(head: string, html: string): string {
  // The design kit comes first so the page's own styles win.
  return '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' + head + '<style>' + KIT_CSS + '</style>' + html.replace(/^\s*<!doctype html>/i, '');
}

/** Blocks network access from the previewed page, whatever the model wrote. */
export function sandboxedDocument(html: string, server = ''): string {
  // In the preview the server code runs inside the same sandboxed frame. Collections starting with _ are its own.
  const backend = `(()=>{const store=window.db;const own=n=>{if(String(n).startsWith('_'))throw new Error('서버 전용 데이터예요.');return n};window.db={list:async n=>store.list(own(n)),add:async(n,d)=>store.add(own(n),d),update:async(n,i,d)=>store.update(own(n),i,d),remove:async(n,i)=>store.remove(own(n),i)};const actions={};window.api=async(name,input)=>{if(!actions[name])throw new Error('없는 기능이에요.');return actions[name](input,store,'preview')};\n${server.replace(/<\/script/gi, '<\\/script')}\n})();`;
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'">`;
  return withHead(`${policy}<script>${PREVIEW_DB}</script><script>${backend}</script>`, html);
}

/** A published page. Its CSP comes from the response header. */
export function hostedDocument(html: string, appId: string): string {
  return withHead(`<meta charset="utf-8"><script>${hostedDb(appId)}</script>`, html);
}
