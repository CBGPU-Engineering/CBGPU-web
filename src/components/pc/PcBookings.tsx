'use client';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DISK_GB, FREE_HOURS, HOUR_CHOICES, KEEP_DAYS, MAX_DAYS_AHEAD, PC_TABS, REASON_MAX, REASON_MIN, type PcTab } from '@/lib/pcRules';
import { useAlert } from '@/lib/alert';
import { supabase } from '@/lib/supabase';

type Row = { id: string; start: number; end: number; mine: boolean; code?: string; state?: 'pending' | 'rejected' };
type Ask = { id: string; start: number; end: number; reason: string; name: string };
const card = 'rounded-3xl bg-card p-4 ring-1 ring-foreground/10';
const time = (value: number) => new Date(value).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

export default function PcBookings() {
  const { confirm } = useAlert();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [message, setMessage] = useState('');
  const [start, setStart] = useState('');
  const [hours, setHours] = useState(1);
  const [days, setDays] = useState('2');
  const [admin, setAdmin] = useState(false);
  const [reason, setReason] = useState('');
  const [requests, setRequests] = useState<Ask[]>([]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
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
    try { const data = await call(); setRows(data.bookings); setRequests(data.requests ?? []); setAdmin(data.admin === true); setReady(data.ready); setNow(Date.now()); }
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

  async function open(id: string, tab: PcTab) {
    // Opened on the click itself, or the browser blocks it as a popup.
    const page = window.open('', '_blank');
    if (page) page.opener = null;
    try {
      const { url } = await call('POST', { open: id, tab });
      if (page) page.location.replace(url); else window.location.assign(url);
    } catch (error) { page?.close(); throw error; }
  }

  async function endForOther(id: string) {
    if (!await confirm({ title: '이 예약을 끝낼까요?', message: '쓰고 있다면 학습이 바로 멈춰요. 파일은 남아요.', confirmLabel: '예약 끝내기', cancelLabel: '취소' })) return;
    await act(() => call('DELETE', undefined, '?id=' + id), '예약을 끝냈어요.');
  }

  const long = hours > FREE_HOURS;
  const pickDays = (value: string) => { setDays(value); setHours(Math.max(2, Math.floor(Number(value)) || 2) * 24); };
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4">
      <header>
        <h1 className="text-2xl font-black">Isaac Sim</h1>
        <p className="text-sm text-muted-foreground">예약한 시간에 브라우저 탭 두 개로 VS Code와 Isaac Sim을 열어요. 두 탭은 같은 파일을 써요. {MAX_DAYS_AHEAD}일 안에 시작하는 시간으로 예약하고, 하루까지는 바로 예약돼요. 더 길게는 기간 제한 없이 사유를 적어 관리자 승인을 받으면 돼요.</p>
        <p className="mt-2 text-sm font-bold">탭을 닫아도 예약한 동안에는 학습이 계속 돌아가요. 예약이 끝나면 학습은 멈춰요. 파일은 {DISK_GB}GB까지 남아서 다음 예약 때 이어서 쓸 수 있고, {KEEP_DAYS}일 동안 쓰지 않으면 지워져요.</p>
      </header>

      <form className={`${card} space-y-3`} onSubmit={event => { event.preventDefault(); void act(() => call('POST', { start: new Date(start).getTime(), hours, reason: long ? reason : undefined }).then(() => setReason('')), long ? '승인을 요청했어요. 승인되기 전에는 시간이 확보되지 않아요.' : '예약했어요.'); }}>
        <label className="block text-sm font-bold">시작 시간
          <input type="datetime-local" required value={start} onChange={event => setStart(event.target.value)} className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base" />
        </label>
        <fieldset>
          <legend className="text-sm font-bold">사용 시간</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {HOUR_CHOICES.map(value => (
              <Button key={value} type="button" variant={hours === value ? 'default' : 'outline'} aria-pressed={hours === value} className="min-h-11" onClick={() => setHours(value)}>{value < 24 ? `${value}시간` : `${value / 24}일`}</Button>
            ))}
            <Button type="button" variant={long ? 'default' : 'outline'} aria-pressed={long} className="min-h-11" onClick={() => pickDays(days)}>하루 넘게</Button>
          </div>
        </fieldset>
        {long && <label className="block text-sm font-bold">며칠 동안 쓸까요?
          <input type="number" inputMode="numeric" required min={2} step={1} value={days} onChange={event => pickDays(event.target.value)} className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base" />
        </label>}
        {long && <label className="block text-sm font-bold">하루보다 긴 예약은 관리자 승인이 필요해요. 사유를 적어 주세요.
          <textarea required minLength={REASON_MIN} maxLength={REASON_MAX} rows={3} value={reason} onChange={event => setReason(event.target.value)} placeholder="무엇을 학습하고, 왜 이만큼 필요한지 적어 주세요." className="mt-1 block w-full min-w-0 rounded-xl border border-border bg-background p-3 text-base font-normal" />
        </label>}
        <Button type="submit" disabled={busy || !start} className="min-h-11 w-full">{long ? '승인 요청하기' : '예약하기'}</Button>
      </form>

      <p role="status" className="text-sm font-bold">{message}</p>

      {requests.length > 0 && <section className="space-y-3" aria-labelledby="pc-requests">
        <h2 id="pc-requests" className="text-lg font-black">승인을 기다리는 예약</h2>
        {requests.map(ask => <div key={ask.id} className={`${card} space-y-2`}>
          <p className="text-sm font-bold">{ask.name || '이름 없음'} · {time(ask.start)} ~ {time(ask.end)}</p>
          <p className="whitespace-pre-wrap break-words text-sm">{ask.reason}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" disabled={busy} onClick={() => void act(() => call('POST', { decide: ask.id, approve: true }), '승인했어요.')}>승인</Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act(() => call('POST', { decide: ask.id, approve: false }), '거절했어요.')}>거절</Button>
          </div>
        </div>)}
      </section>}

      {rows?.length === 0 && <p className="text-sm text-muted-foreground">아직 예약이 없어요.</p>}
      {rows?.map(row => (
        <section key={row.id} className={`${card} space-y-2`}>
          <p className="text-sm font-bold">{time(row.start)} ~ {time(row.end)}</p>
          {row.mine && row.state ? <>
            <p className="text-sm font-bold">{row.state === 'pending' ? '관리자 승인을 기다리고 있어요. 승인되기 전에는 다른 사람이 이 시간을 예약할 수 있어요.' : '승인되지 않았어요. 다른 시간이나 하루 이하로 다시 예약해 주세요.'}</p>
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act(() => call('DELETE', undefined, '?id=' + row.id), '지웠어요.')}>{row.state === 'pending' ? '신청 취소' : '지우기'}</Button>
          </> : row.mine ? <>
            <p className="text-sm">이번 예약 비밀번호 <strong className="ml-1 text-xl tracking-widest tabular-nums">{row.code}</strong></p>
            {ready && row.start <= now && now < row.end
              ? <div className="flex flex-wrap gap-2">{PC_TABS.map(tab => <Button key={tab.id} type="button" className="min-h-11" disabled={busy} onClick={() => void act(() => open(row.id, tab.id), `새 탭에 이번 예약 비밀번호를 입력하면 ${tab.name} 화면이 열려요.`)}>{tab.name} 열기</Button>)}</div>
              : <p className="text-sm text-muted-foreground">예약 시간이 되면 여기에 여는 버튼이 나와요.</p>}
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void act(() => call('DELETE', undefined, '?id=' + row.id), '예약을 취소했어요.')}>예약 취소</Button>
          </> : <>
            <p className="text-sm text-muted-foreground">다른 학생이 예약했어요.</p>
            {admin && <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void endForOther(row.id)}>관리자 권한으로 끝내기</Button>}
          </>}
        </section>
      ))}
    </div>
  );
}
