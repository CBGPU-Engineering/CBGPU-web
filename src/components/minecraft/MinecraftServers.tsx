'use client';
import { useCallback, useEffect, useState } from 'react';
import { MAX_PLAYERS, SERVERS } from '@/lib/mcRules';
import { supabase } from '@/lib/supabase';

type Server = { id: string; ready: boolean; players: number; address: string | null };
const card = 'rounded-3xl bg-card p-4 ring-1 ring-foreground/10';

/** Our own block mark, not Mojang's logo. */
function BlockMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0" aria-hidden="true" shapeRendering="crispEdges">
      <path d="M24 3 44 14 24 25 4 14Z" fill="#7cc653" />
      <path d="M4 14 24 25V45L4 34Z" fill="#8a5a3b" />
      <path d="M44 14 24 25V45L44 34Z" fill="#6c442c" />
      <path d="M4 14 24 25V31L19 28V32L14 29V23L9 21V24L4 21Z" fill="#5fa63c" />
      <path d="M44 14 24 25V31L29 28V32L34 29V23L39 21V24L44 21Z" fill="#4c8a2f" />
    </svg>
  );
}

export default function MinecraftServers() {
  const [servers, setServers] = useState<Server[] | null>(null);
  const [message, setMessage] = useState('');

  const call = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('로그인이 필요해요.');
    const response = await fetch('/api/minecraft', { headers: { Authorization: `Bearer ${session.access_token}` } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    return data;
  }, []);

  const load = useCallback(async () => {
    try { const data = await call(); setServers(data.servers); }
    catch (error) { setMessage(error instanceof Error ? error.message : '불러오지 못했어요.'); }
  }, [call]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 5000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [load]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <header className="flex items-center gap-3">
        <BlockMark />
        <div>
          <h1 className="text-2xl font-black">마인크래프트 서버</h1>
          <p className="text-sm text-muted-foreground">학교 서버 {SERVERS.length}개가 항상 켜져 있어요. 마인크래프트 Java에서 아래 주소로 바로 들어오면 돼요. 서버당 {MAX_PLAYERS}명까지예요.</p>
          <p className="text-xs text-muted-foreground">접속하면 <a className="underline" href="https://www.minecraft.net/eula" target="_blank" rel="noopener noreferrer">마인크래프트 이용 약관(EULA)</a>이 적용돼요.</p>
        </div>
      </header>
      <p role="status" className="text-sm font-bold">{message}</p>

      {SERVERS.map(info => {
        const server = servers?.find(item => item.id === info.id);
        return (
          <section key={info.id} className={`${card} space-y-3`}>
            <div>
              <h2 className="font-black">{info.name}</h2>
              <p className="text-sm text-muted-foreground">{info.label} · {!server ? '확인 중' : server.ready ? `켜짐, ${server.players}명 접속` : '점검 중'}</p>
              <p className="text-xs text-muted-foreground">{info.text}</p>
            </div>
            {server?.address && <p className="break-all text-sm font-bold">접속 주소: {server.address}</p>}
          </section>
        );
      })}
    </div>
  );
}
