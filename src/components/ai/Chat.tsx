'use client';
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import PcSlowNotice from './PcSlowNotice';

type Message = { role: 'user' | 'assistant'; content: string };

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [key, setKey] = useState('');
  const stop = useRef<AbortController | null>(null);

  // The conversation is kept in this browser only, separately for each account.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return;
      const name = 'cbgpu-chat:' + session.user.id;
      try { setMessages(JSON.parse(localStorage.getItem(name) || '[]')); } catch { /* start empty */ }
      setKey(name);
    });
  }, []);
  useEffect(() => { if (key && !busy) localStorage.setItem(key, JSON.stringify(messages.slice(-40))); }, [key, messages, busy]);

  const send = async () => {
    const asked: Message[] = [...messages, { role: 'user', content: prompt.trim() }];
    setMessages(asked); setPrompt(''); setError(''); setBusy(true);
    stop.current = new AbortController();
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('로그인이 필요해요.');
      const response = await fetch('/api/chat', { method: 'POST', signal: stop.current.signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ messages: asked }) });
      if (!response.ok || !response.body) throw new Error((await response.json()).message || '답을 받지 못했어요.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let answer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += value;
        setMessages([...asked, { role: 'assistant', content: answer }]);
      }
    } catch (cause) {
      if (!stop.current.signal.aborted) setError(cause instanceof Error ? cause.message : '답을 받지 못했어요.');
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 pb-4">
      <PcSlowNotice />
      <div className="min-h-[40vh] space-y-4" aria-live="polite">
        {messages.length === 0 && <p className="py-16 text-center text-muted-foreground">무엇이든 물어보세요. 대화는 이 브라우저에만 저장돼요.</p>}
        {messages.map((message, index) => message.role === 'user'
          ? <p key={index} className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-primary px-4 py-2 text-sm text-primary-foreground">{message.content}</p>
          : <div key={index} className="space-y-2 break-words text-sm leading-7 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-muted [&_pre]:p-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"><ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown></div>)}
        {busy && messages.at(-1)?.role === 'user' && <p className="text-sm text-muted-foreground">답을 쓰고 있어요…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <form className="sticky bottom-20 rounded-3xl bg-card p-3 ring-1 ring-foreground/10 focus-within:ring-2 focus-within:ring-primary" onSubmit={event => { event.preventDefault(); if (prompt.trim() && !busy) void send(); }}>
        <label htmlFor="chat-prompt" className="sr-only">보낼 말</label>
        <textarea id="chat-prompt" data-no-focus-ring rows={2} maxLength={8000} className="w-full resize-none bg-transparent p-2 text-base outline-none" placeholder="보낼 말을 입력해 주세요" value={prompt} onChange={event => setPrompt(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
        <div className="flex justify-between gap-2">
          <Button type="button" variant="ghost" className="min-h-11" disabled={busy || !messages.length} onClick={() => setMessages([])}>새 대화</Button>
          {busy
            ? <Button type="button" variant="outline" className="min-h-11" onClick={() => stop.current?.abort()}>멈추기</Button>
            : <Button type="submit" className="min-h-11" disabled={!prompt.trim()}>보내기</Button>}
        </div>
      </form>
    </div>
  );
}
