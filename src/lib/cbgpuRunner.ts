import 'server-only';
// CBGPU runner: an app's server code runs inside the browser's OS sandbox with no network.
// Its only door out is `__db`, which this process checks and limits to the app's own data.
import { existsSync } from 'node:fs';
import puppeteer, { type Browser } from 'puppeteer-core';
import { BROWSERS } from './appVerify';

export type RunnerDb = {
  list(collection: string): unknown;
  add(collection: string, data: object): unknown;
  update(collection: string, id: string, data: object): unknown;
  remove(collection: string, id: string): unknown;
};

const TIME_LIMIT = 4000;
const MAX_AT_ONCE = 4;
let active = 0;
let shared: Promise<Browser> | undefined;

function launch(): Promise<Browser> {
  const executablePath = BROWSERS.find(file => file && existsSync(file));
  if (!executablePath) throw new Error('no browser');
  shared ??= puppeteer.launch({
    executablePath, headless: true,
    // A proxy that does not exist, loopback included: nothing the code does can reach a network.
    args: ['--proxy-server=127.0.0.1:1', '--proxy-bypass-list=<-loopback>', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--js-flags=--max-old-space-size=128'],
  }).then(browser => { browser.on('disconnected', () => { shared = undefined; }); return browser; })
    .catch(error => { shared = undefined; throw error; });
  return shared;
}

export async function runAction(code: string, name: string, input: unknown, db: RunnerDb, visitor: string): Promise<{ result: unknown } | { error: string }> {
  if (active >= MAX_AT_ONCE) return { error: '요청이 몰려 있어요. 잠시 후 다시 시도해 주세요.' };
  active += 1;
  let context;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    context = await (await launch()).createBrowserContext();
    const page = await context.newPage();
    await page.setRequestInterception(true);
    page.on('request', request => { void (request.url().startsWith('about:') ? request.continue() : request.abort()); });
    let calls = 0;
    await page.exposeFunction('__db', (op: string, collection: string, a: unknown, b: unknown) => {
      const object = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) && JSON.stringify(value).length <= 4000 ? value as object : null;
      if (++calls > 200 || !/^[a-z0-9_]{1,32}$/.test(String(collection))) throw new Error('db request refused');
      if (op === 'list') return db.list(collection);
      if (op === 'remove') return db.remove(collection, String(a)) ?? null;
      if (op === 'add' && object(a)) return db.add(collection, object(a)!);
      if (op === 'update' && object(b)) return db.update(collection, String(a), object(b)!);
      throw new Error('db request refused');
    });
    const script = `(async()=>{
      const actions={};
      const db={list:c=>__db('list',c),add:(c,d)=>__db('add',c,d),update:(c,i,d)=>__db('update',c,i,d),remove:(c,i)=>__db('remove',c,i)};
      try{
        new Function('actions',${JSON.stringify(code)})(actions);
        const action=Object.hasOwn(actions,${JSON.stringify(name)})&&actions[${JSON.stringify(name)}];
        if(!action)return JSON.stringify({error:'없는 기능이에요.'});
        return JSON.stringify({result:(await action(${JSON.stringify(input ?? null)},db,${JSON.stringify(visitor)}))??null});
      }catch(e){return JSON.stringify({error:String(e&&e.message||e).slice(0,200)})}
    })()`;
    const output = await Promise.race([
      page.evaluate(script),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIME_LIMIT); }),
    ]) as string;
    return output.length > 200_000 ? { error: '응답이 너무 커요.' } : JSON.parse(output);
  } catch {
    return { error: '서버 코드가 시간 안에 끝나지 않았어요.' };
  } finally {
    clearTimeout(timer);
    active -= 1;
    await context?.close().catch(() => {});
  }
}
