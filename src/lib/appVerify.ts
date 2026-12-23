import 'server-only';
// Runs a generated page in a headless browser and clicks around, so the model can fix what breaks.
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { sandboxedDocument } from './appBuilder';

export const BROWSERS = [
  process.env.CBGPU_VERIFY_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];

/** `problem` is null when nothing failed; `ran` is false when no browser is available. */
export async function runPage(html: string, server = ''):Promise<{ ran: boolean; problem: string | null }> {
  const executablePath = BROWSERS.find(file => file && existsSync(file));
  if (!executablePath) return { ran: false, problem: null };
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath, headless: true });
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error instanceof Error ? error.message : String(error)));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('dialog', dialog => { void dialog.dismiss(); });
    await page.setRequestInterception(true);
    page.on('request', request => { void (/^(data|about):/.test(request.url()) ? request.continue() : request.abort()); });
    await page.setContent(sandboxedDocument(html, server), { timeout: 8000 });
    // A string, so the bundler leaves the in-page code alone. Fills fields, then presses up to 12 buttons.
    const visible = await page.evaluate(`(async()=>{
      const pause=()=>new Promise(r=>setTimeout(r,120));
      await pause();
      for(const f of document.querySelectorAll('input,textarea')){
        if(['checkbox','radio','file','button','submit'].includes(f.type))continue;
        f.value=f.type==='number'?'1':f.type==='date'?'2030-01-01':f.type==='time'?'12:00':'테스트';
        f.dispatchEvent(new Event('input',{bubbles:true}));
      }
      for(let i=0;i<12;i++){const b=document.querySelectorAll('button,input[type=submit]')[i];if(!b)break;b.click();await pause();}
      return (document.body?.innerText||'').trim().length;
    })()`) as number;
    // Text that cannot be read: nearly the same colour as the solid background behind it.
    await new Promise(resolve => setTimeout(resolve, 500));
    const unreadable = await page.evaluate(`(()=>{
      const rgb=s=>(s.match(/[\\d.]+/g)||[]).map(Number);
      const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
      const bad=[];
      for(const e of document.body.querySelectorAll('*')){
        const text=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ')||(e.tagName==='INPUT'?e.placeholder:'');
        if(!text||!e.getClientRects().length)continue;
        let bg=null;
        for(let p=e;p;p=p.parentElement){const s=getComputedStyle(p);if(s.backgroundImage!=='none')break;const c=rgb(s.backgroundColor);if(c.length===3||c[3]>.6){bg=c;break}}
        if(!bg)continue;
        const a=lum(rgb(getComputedStyle(e).color)),b=lum(bg);
        if((Math.max(a,b)+.05)/(Math.min(a,b)+.05)<2)bad.push(e.tagName.toLowerCase()+(e.className?'.'+String(e.className).split(' ')[0]:'')+' "'+text.slice(0,30)+'"');
      }
      return bad.slice(0,6);
    })()`) as string[];
    if (errors.length) return { ran: true, problem: 'Running the page raised these errors:\n' + [...new Set(errors)].slice(0, 5).join('\n').slice(0, 1500) };
    if (unreadable.length) return { ran: true, problem: 'These texts are unreadable (same colour as their background); fix the colours:\n' + unreadable.join('\n') };
    if (!visible) return { ran: true, problem: 'The page shows nothing after loading.' };
    return { ran: true, problem: null };
  } catch (error) {
    // A page that never settles (endless loop) lands here too.
    return browser ? { ran: true, problem: 'The page froze or could not load: ' + String(error).slice(0, 300) } : { ran: false, problem: null };
  } finally {
    await browser?.close().catch(() => {});
  }
}
