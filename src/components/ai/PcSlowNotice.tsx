'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** Shown while someone is booked at the GPU computer and the AI runs from RAM. */
export default function PcSlowNotice() {
  const [until, setUntil] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    const check = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const response = await fetch('/api/pc', { headers: { Authorization: `Bearer ${session.access_token}` } });
        if (!response.ok) return;
        const { bookings } = await response.json() as { bookings: { start: number; end: number }[] };
        const now = Date.now();
        if (live) setUntil(bookings.find(item => item.start <= now && now < item.end)?.end ?? null);
      } catch { /* The notice is extra; the AI works without it. */ }
    };
    void check();
    const timer = setInterval(check, 60_000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  if (!until) return null;
  return (
    <p role="status" className="mx-auto max-w-3xl rounded-2xl bg-card p-3 text-sm font-bold ring-1 ring-foreground/10">
      지금은 GPU 컴퓨터 예약 시간이라 AI 답변이 평소보다 오래 걸려요. {new Date(until).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}에 원래 속도로 돌아와요.
    </p>
  );
}
