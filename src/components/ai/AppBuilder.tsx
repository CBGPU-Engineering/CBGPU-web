'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/spinner';
import { sandboxedDocument, MAX_PROMPT } from '@/lib/appBuilder';
import { builderTemplates } from '@/lib/appBuilderTemplates';
import type { Question } from '@/lib/appQuestions';
import { supabase } from '@/lib/supabase';
import { MAX_FILES, MAX_IMAGES } from '@/lib/attachments';
import { fillAssets, MAX_ASSET, MAX_ASSETS } from '@/lib/appAssets';
import PcSlowNotice from './PcSlowNotice';

type Version = { source: string; html: string; server?: string };
type Message = { from: 'me' | 'ai'; text: string; by?: string };

const blank = builderTemplates.find(item => item.id === 'blank') ?? builderTemplates[0];
const EXAMPLES = [
  { label: '회비 관리', text: '동아리 회비 관리 앱 만들어줘. 부원별로 냈는지 체크하고 총액이 보이게.' },
  { label: '행사 신청', text: '학교 행사 참가 신청을 받고 신청 인원을 보여주는 앱 만들어줘.' },
  { label: '방명록', text: '동아리 방명록 만들어줘. 이름과 한마디를 남기면 목록에 쌓이게.' },
  { label: '메뉴 투표', text: '동아리 회식 메뉴 투표 사이트 만들어줘.' },
];

type Attachment = { name: string; text?: string; image?: string; asset?: string };

// Photos are made smaller first: the model does not need the full size.
async function shrink(file: File) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const forModel = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  // A second, smaller copy goes into the app itself. WebP keeps transparent logos.
  let size = 900, asset = '';
  do {
    const small = Math.min(1, size / Math.max(picture.width, picture.height));
    canvas.width = Math.round(picture.width * small); canvas.height = Math.round(picture.height * small);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    asset = canvas.toDataURL('image/webp', 0.8);
    size = Math.round(size * 0.7);
  } while (asset.length > MAX_ASSET);
  return { image: forModel, asset };
}

export default function AppBuilder() {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [fileError, setFileError] = useState('');
  const [assets, setAssets] = useState<string[]>([]);
  const [history, setHistory] = useState<Version[]>([{ source: blank.html, html: blank.html }]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [view, setView] = useState<'preview' | 'code'>('preview');
  const [phone, setPhone] = useState(false);
  const [published, setPublished] = useState<{ id: string; url: string } | null>(null);
  const [projects, setProjects] = useState<{ id: string; title: string; updated: number; shared?: boolean }[]>([]);
  const [team, setTeam] = useState<{ mine: boolean; code: string | null; shared: boolean }>({ mine: true, code: null, shared: false });
  const [otherBusy, setOtherBusy] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [me, setMe] = useState('친구');
  // Set while showing what was just loaded, so it is not saved straight back.
  const loaded = useRef(false);
  const [saveError, setSaveError] = useState('');
  const [current, setCurrent] = useState<string | undefined>(undefined);
  const [listOpen, setListOpen] = useState(false);
  const work = useRef<{ id?: string; name?: string; rev?: number }>({});
  const saving = useRef(Promise.resolve());
  const { source, html, server = '' } = history[history.length - 1];
  const started = messages.length > 0;
  const built = history.length > 1;

  const say = (from: Message['from'], text: string) => setMessages(previous => [...previous, { from, text, by: from === 'me' ? me : undefined }]);

  const post = async (url: string, body: object) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('로그인이 필요해요.');
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
  };

  const api = useCallback(async (query: string, body?: object) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return null;
    const response = await fetch('/api/projects' + query, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: body && JSON.stringify(body) });
    const data = await response.json();
    if (data.stale) return data;
    if (!response.ok) throw new Error(data.message || '저장한 작업을 처리하지 못했어요.');
    return data;
  }, []);

  const refresh = useCallback(() => api('').then(data => data && setProjects(data.projects)).catch(() => {}), [api]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => {
      const meta = session?.user.user_metadata;
      setMe(String(meta?.name || meta?.full_name || meta?.nickname || '친구').slice(0, 20));
    });
  }, []);

  // Shows saved work on screen. Returns false if it could not be read.
  const load = useCallback(async (id: string) => {
    const data = await api('?id=' + id);
    if (!data || data.app) return false;
    if (work.current.id !== id) return false;
    work.current = { id, name: data.name, rev: data.rev };
    loaded.current = true;
    setHistory(data.history);
    setPublished(data.published);
    setMessages(data.messages);
    setAssets(data.assets ?? []);
    setTeam({ mine: data.mine, code: data.code, shared: data.shared });
    setOtherBusy(data.busy);
    return true;
  }, [api]);

  // Working together: look for the others' changes every few seconds.
  useEffect(() => {
    if (!current || busy) return;
    const timer = setInterval(async () => {
      const mine = work.current;
      if (!mine.id || document.hidden) return;
      const data = await api(`?id=${mine.id}&rev=${mine.rev}`).catch(() => null);
      if (!data || mine !== work.current) return;
      setOtherBusy(data.busy);
      if (!data.same) await load(mine.id).catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [current, busy, api, load]);

  // Saved after every change, one at a time so the first save's id is reused.
  useEffect(() => {
    if (loaded.current) { loaded.current = false; return; }
    if (!messages.length) return;
    const title = messages.find(message => message.from === 'me')?.text ?? messages[0].text;
    const mine = work.current;
    saving.current = saving.current.then(async () => {
      const data = await api('', { id: mine.id, rev: mine.rev, name: mine.name, title, history, messages, published, assets });
      if (data?.stale) {
        if (mine === work.current && mine.id) { await load(mine.id); setSaveError('다른 사람이 먼저 바꿔서 최신 내용을 불러왔어요.'); }
        return;
      }
      if (data) { mine.id = data.id; mine.name = data.name; mine.rev = data.rev; if (mine === work.current) setCurrent(data.id); await refresh(); }
      setSaveError('');
    }).catch(() => setSaveError('저장하지 못했어요. 필요한 것은 내려받아 주세요.'));
  }, [history, messages, published, assets, api, refresh, load]);

  const open = (project: { id: string; title: string }) => attempt(async () => {
    setListOpen(false); setQuestions([]); setPrompt('');
    const data = await api('?id=' + project.id);
    if (!data) throw new Error('로그인이 필요해요.');
    if (data.app) {
      // Published before saving existed: only the finished page is left.
      work.current = {};
      setCurrent(project.id);
      setTeam({ mine: true, code: null, shared: false }); setOtherBusy(null); setAssets([]);
      const version = { source: data.app.html, html: data.app.html, server: data.app.server };
      setHistory([{ source: blank.html, html: blank.html }, version]);
      setPublished(data.app.published);
      setMessages([{ from: 'ai', text: `‘${project.title}’ 앱을 열었어요. 바꾸고 싶은 것을 말해 주세요.` }]);
    } else {
      work.current = { id: project.id };
      setCurrent(project.id);
      await load(project.id);
    }
  }, '열지 못했어요.');

  const reset = () => {
    work.current = {};
    setCurrent(undefined); setListOpen(false);
    setHistory([{ source: blank.html, html: blank.html }]);
    setMessages([]); setQuestions([]); setPublished(null); setPrompt(''); setSaveError(''); setAttachments([]); setFileError(''); setAssets([]);
    setTeam({ mine: true, code: null, shared: false }); setOtherBusy(null);
  };

  const join = () => attempt(async () => {
    const data = await api('', { action: 'join', code: joinCode });
    if (!data) throw new Error('로그인이 필요해요.');
    setJoinCode(''); setListOpen(false); setQuestions([]);
    work.current = { id: data.id };
    setCurrent(data.id);
    await load(data.id);
    await refresh();
  }, '들어가지 못했어요.');

  const invite = () => attempt(async () => {
    await saving.current;
    const data = await api('', { action: 'invite', id: work.current.id });
    if (data) setTeam({ mine: true, code: data.code, shared: true });
    await refresh();
  }, '초대 코드를 만들지 못했어요.');

  const stopSharing = () => attempt(async () => {
    await api('', { action: 'stop', id: work.current.id });
    setTeam({ mine: true, code: null, shared: false });
    await refresh();
  }, '함께하기를 끝내지 못했어요.');

  // While one person builds, the others wait.
  const alone = (run: () => Promise<void>) => async () => {
    const id = work.current.id;
    if (!id) return run();
    await api('', { action: 'busy', id, on: true, by: me });
    try { await run(); await new Promise(done => setTimeout(done, 0)); await saving.current; }
    finally { await api('', { action: 'busy', id, on: false, by: me }).catch(() => {}); }
  };

  const attempt = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true); setStatus('');
    try { await work(); }
    catch (error) { say('ai', error instanceof Error ? error.message : fallback); }
    finally { setBusy(false); setStatus(''); }
  };

  // The build reply is one JSON object per line: progress, then the result.
  const build = async (request: string) => {
    const response = await post('/api/build', { prompt: request, html: source, server, fresh: !built, ...attached() });
    if (!response.ok || !response.body) throw new Error((await response.json()).message || '만들지 못했어요.');
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '', result: { html?: string; source?: string; server?: string; message?: string; note?: string; seconds?: number } = {};
    for (;;) {
      const { done, value } = await reader.read();
      const lines = (rest + (value ?? '')).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines.filter(Boolean)) {
        result = JSON.parse(line);
        if ('status' in result) setStatus(String(result.status));
        const { draft } = result as { draft?: Version };
        if (draft) { setHistory([...history, draft]); setView('preview'); }
      }
      if (done) break;
    }
    if (!result.html) throw new Error(result.message || '만들지 못했어요.');
    setHistory([...history, { source: result.source!, html: result.html!, server: result.server }]);
    setView('preview');
    setAssets([...assets, ...newAssets()]);
    setAttachments([]);
    say('ai', `${built ? '고쳤어요' : '만들었어요'}. ${result.seconds}초 걸렸고, ${result.note}`);
  };

  const send = () => attempt(alone(async () => {
    const request = prompt.trim();
    say('me', attachments.length ? `${request}\n첨부: ${attachments.map(item => item.name).join(', ')}` : request);
    setPrompt('');
    if (built) return build(request);
    setStatus('먼저 확인할 것을 정리하고 있어요.');
    const response = await post('/api/ask', { prompt: request, ...attached() });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || '만들지 못했어요.');
    if (!data.questions.length) return build(request);
    setQuestions(data.questions);
    setAnswers({});
    say('ai', '만들기 전에 몇 가지만 알려주세요. 고르지 않은 것은 알아서 정할게요.');
  }), '만들지 못했어요.');

  const answer = () => attempt(alone(async () => {
    const request = messages.find(message => message.from === 'me')!.text.split('\n첨부: ')[0];
    const chosen = questions.flatMap((item, index) => answers[index] ? [`${item.question} ${answers[index]}`] : []);
    setQuestions([]);
    say('me', chosen.length ? chosen.join('\n') : '알아서 정해 주세요.');
    await build([request, ...chosen].join('\n').slice(0, MAX_PROMPT));
  }), '만들지 못했어요.');

  const publish = () => attempt(async () => {
    const response = await post('/api/publish', { html, server, id: published?.id, project: work.current.id, assets });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || '배포하지 못했어요.');
    setPublished({ id: data.id, url: data.url || location.origin + data.path });
    say('ai', '배포했어요. 주소를 아는 사람은 누구나 열고 데이터를 바꿀 수 있어요.');
  }, '배포하지 못했어요.');

  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([fillAssets(html, assets)], { type: 'text/html' }));
    link.download = 'index.html';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const addFiles = async (list: FileList | null) => {
    setFileError('');
    const added: Attachment[] = [];
    for (const file of Array.from(list ?? [])) {
      try {
        if (file.type.startsWith('image/')) added.push({ name: file.name, ...await shrink(file) });
        else {
          const text = file.size <= 1_000_000 ? await file.text() : '';
          if (!text || text.includes('\u0000')) setFileError(`‘${file.name}’은 읽을 수 없어요. 글, 코드, CSV, 이미지 파일만 넣을 수 있어요.`);
          else added.push({ name: file.name, text });
        }
      } catch { setFileError(`‘${file.name}’을 읽지 못했어요.`); }
    }
    setAttachments(previous => {
      let images = 0;
      return [...previous, ...added].filter(item => !item.image || ++images <= MAX_IMAGES).slice(0, MAX_FILES);
    });
  };
  const newAssets = () => attachments.flatMap(item => item.asset ? [item.asset] : []).slice(0, MAX_ASSETS - assets.length);
  const attached = () => ({ imageNames: newAssets().map((_, i) => `cbgpu-image-${assets.length + i + 1}`), files: attachments.filter(item => item.text !== undefined).map(({ name, text }) => ({ name, text })), images: attachments.flatMap(item => item.image ? [item.image] : []) });

  const composer = (label: string, placeholder: string) => (
    <form className="rounded-3xl bg-card p-3 text-left shadow-sm ring-1 ring-foreground/10 focus-within:ring-2 focus-within:ring-primary" onSubmit={event => { event.preventDefault(); if (prompt.trim() && !busy && !otherBusy) void send(); }}>
      <label htmlFor="build-prompt" className="sr-only">{label}</label>
      <textarea id="build-prompt" data-no-focus-ring className="w-full resize-none bg-transparent p-2 text-base outline-none" rows={started ? 2 : 4} placeholder={placeholder} value={prompt} onChange={event => setPrompt(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
      {attachments.length > 0 && (
        <ul className="flex flex-wrap gap-2 p-2">
          {attachments.map((item, index) => (
            <li key={index}><Button type="button" variant="secondary" className="min-h-11 max-w-56" aria-label={`${item.name} 빼기`} onClick={() => setAttachments(previous => previous.filter((_, i) => i !== index))}><span className="truncate">{item.name}</span><span aria-hidden="true">×</span></Button></li>
          ))}
        </ul>
      )}
      {fileError && <p role="alert" className="px-2 pb-2 text-sm text-destructive">{fileError}</p>}
      <div className="flex justify-between gap-2">
        <label className="flex min-h-11 cursor-pointer items-center rounded-xl px-3 text-sm font-bold ring-1 ring-foreground/10 focus-within:ring-2 focus-within:ring-primary">
          파일 첨부
          <input type="file" multiple className="sr-only" accept="image/*,text/*,.csv,.tsv,.json,.md,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.cs,.html,.css,.sql,.xml,.yml,.yaml" onChange={event => { void addFiles(event.target.files); event.target.value = ''; }} />
        </label>
        <Button type="submit" className="min-h-11" disabled={busy || !!otherBusy || !prompt.trim() || questions.length > 0}>{built ? '수정하기' : '만들기'}</Button>
      </div>
    </form>
  );

  const sidebar = (
    <nav aria-label="내 작업" className="shrink-0 border-b p-3 lg:flex lg:w-64 lg:flex-col lg:overflow-hidden lg:border-r lg:border-b-0">
      <div className="flex gap-2">
        <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={reset}>새로 만들기</Button>
        <Button type="button" variant="outline" className="min-h-11 lg:hidden" aria-expanded={listOpen} onClick={() => setListOpen(value => !value)}>내 작업 {projects.length}</Button>
      </div>
      <ul className={`${listOpen ? 'mt-2 max-h-72 overflow-y-auto' : 'hidden'} space-y-1 lg:mt-3 lg:block lg:max-h-none lg:min-h-0 lg:flex-1 lg:overflow-y-auto`}>
        {projects.map(item => (
          <li key={item.id}>
            <Button type="button" variant={item.id === current ? 'secondary' : 'ghost'} aria-current={item.id === current ? 'page' : undefined} className="h-auto min-h-11 w-full justify-start py-2" disabled={busy} onClick={() => open(item)}>
              <span className="min-w-0 truncate">{item.title}</span>
              {item.shared && <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">함께</span>}
            </Button>
          </li>
        ))}
        {!projects.length && <li className="px-2 py-3 text-sm text-muted-foreground">만든 것이 여기에 쌓여요.</li>}
      </ul>
      <form className={`${listOpen ? 'flex' : 'hidden'} mt-2 gap-2 lg:flex`} onSubmit={event => { event.preventDefault(); if (joinCode.trim() && !busy) void join(); }}>
        <label htmlFor="join-code" className="sr-only">초대 코드</label>
        <input id="join-code" className="min-h-11 min-w-0 flex-1 rounded-xl bg-card px-3 text-base ring-1 ring-foreground/10" placeholder="초대 코드" autoComplete="off" value={joinCode} onChange={event => setJoinCode(event.target.value)} />
        <Button type="submit" variant="outline" className="min-h-11" disabled={busy || !joinCode.trim()}>참여</Button>
      </form>
    </nav>
  );

  const screen = !started ? (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-16 text-center">
      <h1 className="text-3xl font-black text-balance sm:text-4xl">무엇을 만들어 볼까요?</h1>
      <p className="text-muted-foreground">말로 설명하면 학교의 로컬 AI가 앱을 만들고, 버튼 하나로 주소가 생겨요.</p>
      <PcSlowNotice />
      {composer('만들고 싶은 앱', '예: 동아리 회비를 관리하는 앱 만들어줘')}
      <div className="flex flex-wrap justify-center gap-2">
        {EXAMPLES.map(item => <Button key={item.label} type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => setPrompt(item.text)}>{item.label}</Button>)}
      </div>
    </div>
  ) : (
    <div className="mx-auto grid w-full max-w-[1600px] gap-3 p-3 lg:h-[calc(100dvh-11rem)] lg:grid-cols-[380px_1fr]">
      <section aria-label="대화" className="flex min-h-0 flex-col gap-3">
        <PcSlowNotice />
        {current && built && team.mine && (team.code
          ? <div className="rounded-2xl bg-card p-3 text-sm ring-1 ring-foreground/10">
              <p>친구에게 이 초대 코드를 알려주세요.</p>
              <p className="my-1 select-all font-mono text-xl font-bold">{team.code}</p>
              <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={stopSharing}>함께하기 끝내기</Button>
            </div>
          : <Button type="button" variant="outline" className="min-h-11 shrink-0" disabled={busy} onClick={invite}>함께 만들기</Button>)}
        {otherBusy && <p role="status" className="text-sm font-bold">{otherBusy} 님이 만드는 중이에요. 끝나면 여기에 보여요.</p>}
        {saveError && <p role="alert" className="text-sm font-bold text-destructive">{saveError}</p>}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto" aria-live="polite">
          {messages.map((message, index) => (
            <p key={index} className={`w-fit max-w-[92%] whitespace-pre-line rounded-2xl px-4 py-2 text-sm ${message.from === 'me' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-card ring-1 ring-foreground/10'}`}>{message.by && team.shared && <span className="block text-xs font-bold opacity-80">{message.by}</span>}{message.text}</p>
          ))}
          {questions.map((item, index) => (
            <fieldset key={item.question} className="rounded-2xl bg-card p-3 ring-1 ring-foreground/10">
              <legend className="sr-only">{item.question}</legend>
              <p className="mb-2 text-sm font-bold" aria-hidden="true">{item.question}</p>
              <div className="flex flex-wrap gap-2">
                {item.options.map(option => <Button key={option} type="button" variant={answers[index] === option ? 'default' : 'outline'} aria-pressed={answers[index] === option} className="min-h-11" onClick={() => setAnswers(previous => ({ ...previous, [index]: previous[index] === option ? '' : option }))}>{option}</Button>)}
              </div>
            </fieldset>
          ))}
          {questions.length > 0 && <Button type="button" className="min-h-11 w-full" disabled={busy} onClick={answer}>이대로 만들기</Button>}
          {busy && <div className="flex items-center gap-2 text-sm"><LoadingSpinner size={24} /> {status || '처리 중이에요.'}</div>}
          {published && <a className="block min-h-11 break-all text-sm font-bold text-primary underline" href={published.url} target="_blank" rel="noopener noreferrer">{published.url}</a>}
        </div>
        {composer('바꾸고 싶은 것', built ? '바꾸고 싶은 것을 말해 주세요' : '만들고 싶은 것을 말해 주세요')}
      </section>

      <section aria-label="결과" className="flex min-h-[70vh] flex-col overflow-hidden rounded-3xl bg-card ring-1 ring-foreground/10 lg:min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-2">
          <div className="flex gap-1">
            <Button type="button" className="min-h-11" variant={view === 'preview' ? 'default' : 'ghost'} aria-pressed={view === 'preview'} onClick={() => setView('preview')}>미리보기</Button>
            <Button type="button" className="min-h-11" variant={view === 'code' ? 'default' : 'ghost'} aria-pressed={view === 'code'} onClick={() => setView('code')}>코드</Button>
            <Button type="button" className="min-h-11" variant="ghost" aria-pressed={phone} onClick={() => setPhone(value => !value)}>{phone ? '넓게 보기' : '휴대폰'}</Button>
          </div>
          <div className="flex flex-wrap gap-1">
            <Button type="button" className="min-h-11" variant="ghost" disabled={busy || !!otherBusy || !built} onClick={() => { setHistory(previous => previous.slice(0, -1)); say('ai', '이전 화면으로 되돌렸어요.'); }}>되돌리기</Button>
            <Button type="button" className="min-h-11" variant="ghost" disabled={busy || !built} onClick={download}>내려받기</Button>
            <Button type="button" className="min-h-11" disabled={busy || !!otherBusy || !built} onClick={publish}>{published ? '다시 배포' : '배포하기'}</Button>
          </div>
        </div>
        {view === 'code'
          ? <pre className="flex-1 overflow-auto p-4 text-xs">{source}{server && `\n\n// 서버 코드 (CBGPU 실행기)\n${server}`}</pre>
          : <div className="flex flex-1 justify-center bg-muted">
              {built
                ? <iframe title="미리보기" sandbox="allow-scripts allow-forms" srcDoc={sandboxedDocument(fillAssets(html, [...assets, ...newAssets()]), server)} className={`h-full w-full bg-white ${phone ? 'max-w-[390px]' : ''}`} />
                : <p className="m-auto p-6 text-center text-sm text-muted-foreground">완성되면 여기에 보여요.</p>}
            </div>}
      </section>
    </div>
  );

  return (
    <div className="flex flex-col lg:min-h-[calc(100dvh-11rem)] lg:flex-row">
      {sidebar}
      <div className="min-w-0 flex-1">{screen}</div>
    </div>
  );
}
