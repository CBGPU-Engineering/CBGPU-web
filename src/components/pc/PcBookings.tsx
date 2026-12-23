'use client';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { MAX_DAYS_AHEAD, MAX_HOURS, PC_APPS } from '@/lib/pcRules';
import { supabase } from '@/lib/supabase';

type Row = { id: string; start: number; end: number; mine: boolean; apps?: string[]; code?: string };
const card = 'rounded-3xl bg-card p-4 ring-1 ring-foreground/10';
const time = (value: number) => new Date(value).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

export default function PcBookings() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [message, setMessage] = useState('');
  const [start, setStart] = useState('');
  const [hours, setHours] = useState(1);
  const [apps, setApps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [remoteCode, setRemoteCode] = useState(false);
  const [now, setNow] = useState(0);

  const call = useCallback(async (method = 'GET', body?: object, query = '') => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('로그인이 필요해요.');
    const response = await fetch('/api/pc' + query, { method, body: body && JSON.stringify(body), headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    return data;
  }, []);

  const load = useCallback(async () => {
    try { const data = await call(); setRows(data.bookings); setRemoteCode(data.remoteCode); setNow(Date.now()); }
    catch (error) { setMessage(error instanceof Error ? error.message : '불러오지 못했어요.'); }
  }, [call]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 30_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [load]);

  async function act(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMessage('');
    try { await work(); setMessage(done); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : '처리하지 못했어요.'); }
    finally { setBusy(false); }
  }

  async function openCode(id: string) {
    // Opened on the click itself, or the browser blocks it as a popup.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const { url } = await call('POST', { open: id });
      if (tab) tab.location.replace(url); else window.location.assign(url);
    } catch (error) { tab?.close(); throw error; }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4">
      <header>
        <h1 className="text-2xl font-black">GPU 컴퓨터 예약</h1>
        <p className="text-sm text-muted-foreground">예약한 시간에 컴퓨터 화면에 예약 번호를 입력하면 고른 프로그램을 쓸 수 있어요. {MAX_DAYS_AHEAD}일 안에서 최대 {MAX_HOURS}시간이에요.</p>
        <p className="mt-2 text-sm font-bold">예약이 끝나면 작업 폴더의 파일은 모두 지워져요. 남길 파일은 끝나기 전에 옮겨 주세요.</p>
      </header>

      <form className={`${card} space-y-3`} onSubmit={event => { event.preventDefault(); void act(() => call('POST', { start: new Date(start).getTime(), hours, apps }), '예약했어요.'); }}>
        <label className="block text-sm font-bold">시작 시간
          <input type="datetime-local" required value={start} onChange={event => setStart(event.target.value)} className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base" />
        </label>
        <fieldset>
          <legend className="text-sm font-bold">사용 시간</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {Array.from({ length: MAX_HOURS }, (_, index) => index + 1).map(value => (
              <Button key={value} type="button" variant={hours === value ? 'default' : 'outline'} aria-pressed={hours === value} className="min-h-11" onClick={() => setHours(value)}>{value}시간</Button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-bold">쓸 프로그램</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {PC_APPS.map(app => {
              const on = apps.includes(app.id);
              return <Button key={app.id} type="button" variant={on ? 'default' : 'outline'} aria-pressed={on} className="min-h-11" onClick={() => setApps(on ? apps.filter(id => id !== app.id) : [...apps, app.id])}>{app.name}</Button>;
            })}
          </div>
        </fieldset>
        <Button type="submit" disabled={busy || !start || !apps.length} className="min-h-11 w-full">예약하기</Button>
      </form>

      <p role="status" className="text-sm font-bold">{message}</p>

      {rows?.length === 0 && <p className="text-sm text-muted-foreground">아직 예약이 없어요.</p>}
      {rows?.map(row => (
        <section key={row.id} className={`${card} space-y-2`}>
          <p className="text-sm font-bold">{time(row.start)} ~ {time(row.end)}</p>
          {row.mine ? <>
            <p className="text-sm text-muted-foreground">{PC_APPS.filter(app => row.apps?.includes(app.id)).map(app => app.name).join(', ')}</p>
            <p className="text-sm">예약 번호 <strong className="text-2xl tracking-widest">{row.code}</strong></p>
            {remoteCode && row.apps?.includes('vscode') && row.start <= now && now < row.end && <Button type="button" className="mr-2 min-h-11" disabled={busy} onClick={() => void act(() => openCode(row.id), '새 탭에서 VS Code를 열고 있어요.')}>VS Code 열기</Button>}
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act(() => call('DELETE', undefined, '?id=' + row.id), '예약을 취소했어요.')}>예약 취소</Button>
          </> : <p className="text-sm text-muted-foreground">다른 학생이 예약했어요.</p>}
        </section>
      ))}
    </div>
  );
}
