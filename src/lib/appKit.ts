// The UI kit generated apps are assembled from. The model composes these instead of inventing a design,
// which is what keeps the results looking like one finished product.

export const KIT_CSS = `:root{--bg:#f7f8f9;--surface:#fff;--text:#14161a;--muted:#5f6672;--line:#e4e6ea;--accent:#2f5bea;--on-accent:#fff;--tint:#eef2fe;--side:#fbfbfc;--radius:10px;--font:Pretendard,"Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif}
[data-theme=forest]{--accent:#17694a;--tint:#e8f3ee;--bg:#f6f8f7}
[data-theme=ink]{--accent:#1d2430;--tint:#eceef1;--bg:#f7f7f8}
[data-theme=coral]{--accent:#c2402b;--tint:#fcedea;--bg:#faf8f7}
[data-theme=violet]{--accent:#6434c9;--tint:#f1ecfc}
[data-theme=amber]{--accent:#8a5300;--tint:#fbf1dd;--bg:#f9f8f5}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:15px/1.55 var(--font);-webkit-font-smoothing:antialiased;word-break:keep-all;font-variant-numeric:tabular-nums}
h1,h2,h3{line-height:1.3;letter-spacing:-.02em;margin:0;text-wrap:balance}h1{font-size:24px}h2{font-size:16px}h3{font-size:15px}
p{margin:0}a{color:var(--accent)}
.container{width:min(100% - 32px,880px);margin-inline:auto;padding-block:32px 64px}
.stack{display:flex;flex-direction:column;gap:14px}.row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.between{justify-content:space-between}
.muted{color:var(--muted)}.grid2{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));align-items:start}
input,textarea,select{width:100%;min-height:44px;font:inherit;color:var(--text);background:var(--surface);border:1px solid #cdd1d8;border-radius:var(--radius);padding:9px 12px}
textarea{min-height:96px}input[type=checkbox],input[type=radio]{width:20px;height:20px;min-height:0;accent-color:var(--accent)}
input:focus,textarea:focus,select:focus{outline:3px solid color-mix(in srgb,var(--accent) 25%,transparent);border-color:var(--accent)}
button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 16px;font:inherit;font-weight:600;border:1px solid var(--accent);border-radius:var(--radius);background:var(--accent);color:var(--on-accent);cursor:pointer}
button:hover{filter:brightness(1.08)}button:disabled{opacity:.45;cursor:default}:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.secondary{background:var(--surface);color:var(--text);border-color:#cdd1d8}.ghost{background:transparent;color:var(--muted);border-color:transparent}.ghost:hover{background:var(--tint);color:var(--text)}
.danger{background:var(--surface);color:#b42318;border-color:#f0c4c0}
.icon{width:18px;height:18px;flex:none}
.shell{display:grid;grid-template-columns:232px minmax(0,1fr);min-height:100vh}
.side{background:var(--side);border-right:1px solid var(--line);padding:20px 12px;display:flex;flex-direction:column;gap:4px;position:sticky;top:0;height:100vh}
.brand{display:flex;gap:10px;align-items:center;padding:0 8px 18px;font-weight:700;letter-spacing:-.02em}
.mark{display:grid;place-items:center;width:32px;height:32px;border-radius:8px;background:var(--accent);color:var(--on-accent);flex:none}
.nav{justify-content:flex-start;background:transparent;border-color:transparent;color:var(--muted);padding:0 10px}.nav:hover{background:var(--tint);filter:none}.nav[aria-current=page]{background:var(--tint);color:var(--accent)}
.main{min-width:0;padding:28px clamp(16px,3.5vw,44px) 56px;display:flex;flex-direction:column;gap:20px;max-width:1120px;width:100%}
.head{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:flex-end}.head p{color:var(--muted);margin-top:4px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.stat{padding:16px 20px;box-shadow:1px 0 0 var(--line),0 1px 0 var(--line)}.stat span{display:block;color:var(--muted);font-size:13px}.stat strong{display:block;font-size:26px;letter-spacing:-.03em;line-height:1.3;margin-top:2px}.stat small{color:var(--muted)}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:12px;min-width:0}
.panel>header{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid var(--line)}
.panel>.body{padding:20px;display:flex;flex-direction:column;gap:14px}.panel>.flush{padding:0}
table{width:100%;border-collapse:collapse}th{text-align:left;font-size:13px;font-weight:600;color:var(--muted);padding:10px 20px;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:8px 20px;height:56px;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:0}tbody tr:hover{background:var(--bg)}
.field{display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px}.field small{font-weight:400;color:var(--muted)}.field .error{color:#b42318}
.badge{display:inline-flex;align-items:center;gap:6px;padding:2px 9px;border-radius:999px;font-size:13px;font-weight:600;background:var(--line);color:#3d434d;white-space:nowrap}
.badge::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}.badge.good{background:#e6f4ec;color:#146c43}.badge.warn{background:#fcf0d9;color:#8a5300}.badge.bad{background:#fdeceb;color:#b42318}.badge.accent{background:var(--tint);color:var(--accent)}
.empty{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:44px 20px}.empty .mark{width:44px;height:44px;background:var(--tint);color:var(--accent)}.empty p{color:var(--muted);max-width:36ch}
.progress{height:8px;border-radius:99px;background:var(--line);overflow:hidden}.progress i{display:block;height:100%;background:var(--accent);transition:width .3s}
.segmented{display:inline-flex;flex-wrap:wrap;gap:2px;padding:3px;background:var(--line);border-radius:12px}.segmented button{min-height:38px;border:0;background:transparent;color:var(--muted)}.segmented button[aria-pressed=true]{background:var(--surface);color:var(--text)}
.menu{position:relative}.menu summary{min-height:44px;display:flex;align-items:center;gap:8px;padding:0 14px;border:1px solid #cdd1d8;border-radius:var(--radius);background:var(--surface);cursor:pointer;list-style:none;font-weight:600}.menu summary::after{content:"▾"}
.menu>div{position:absolute;z-index:15;top:48px;left:0;min-width:140px;max-height:260px;overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:0 12px 30px #0002;display:flex;flex-direction:column;padding:4px}
.overlay{position:fixed;inset:0;z-index:20;background:#10131873;display:grid;place-items:center;padding:16px}
.modal{width:min(100%,440px);max-height:90vh;overflow:auto;background:var(--surface);border-radius:14px;box-shadow:0 24px 60px #0004}
.modal>header,.modal>footer{display:flex;gap:10px;justify-content:space-between;align-items:center;padding:12px 20px}.modal>footer{justify-content:flex-end;border-top:1px solid var(--line)}.modal>.body{padding:4px 20px 20px;display:flex;flex-direction:column;gap:14px}
.toast{position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:30;background:#14161a;color:#fff;padding:10px 16px;border-radius:10px;font-weight:600;white-space:nowrap}.toast:empty{display:none}
@media(max-width:900px){.shell{grid-template-columns:172px minmax(0,1fr)}}
@media(max-width:560px){.shell{grid-template-columns:1fr}.side{position:fixed;inset:auto 0 0;height:auto;z-index:10;flex-direction:row;border:0;border-top:1px solid var(--line);padding:6px;justify-content:space-around}.side .brand{display:none}.side.solo{display:none}
.nav{flex:1;flex-direction:column;justify-content:center;gap:2px;font-size:12px;min-height:52px}.main{padding:20px 14px 96px}th,td{padding-inline:12px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;

export const KIT_SOURCE = `
import { useCallback, useEffect, useRef, useState } from 'react';

const PATHS = {
  plus: 'M12 5v14M5 12h14', check: 'M20 6 9 17l-5-5', x: 'M18 6 6 18M6 6l12 12', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.3-4.3',
  home: 'M3 11 12 3l9 8M5 10v10h14V10', users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', wallet: 'M3 7h16a2 2 0 0 1 2 2v10H3zM3 7V5h14v2M16 14h2', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2', message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z', heart: 'M12 21C5 16 3 12.5 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 3.5-2 7-9 12',
  book: 'M4 19V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2M20 19v2H6', box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
};
export function Icon({ name }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name] || PATHS.list} /></svg>;
}

export function AppShell({ theme, title, subtitle, icon = 'home', views = [], view, onView, actions, children }) {
  useEffect(() => { if (theme) document.documentElement.dataset.theme = theme; }, [theme]);
  const current = views.find(item => item.id === view);
  return (
    <div className="shell">
      <nav className={views.length > 1 ? 'side' : 'side solo'} aria-label="메뉴">
        <div className="brand"><span className="mark"><Icon name={icon} /></span>{title}</div>
        {views.map(item => <button key={item.id} type="button" className="nav" aria-current={item.id === view ? 'page' : undefined} onClick={() => onView(item.id)}><Icon name={item.icon} />{item.label}</button>)}
      </nav>
      <main className="main">
        <div className="head"><div><h1>{current ? current.label : title}</h1>{subtitle && <p>{subtitle}</p>}</div><div className="row">{actions}</div></div>
        {children}
      </main>
    </div>
  );
}

export function Stats({ items }) {
  return <section className="stats">{items.map(item => <div className="stat" key={item.label}><span>{item.label}</span><strong>{item.value}</strong>{item.hint && <small>{item.hint}</small>}</div>)}</section>;
}
export function Panel({ title, actions, flush, children }) {
  return <section className="panel">{(title || actions) && <header><h2>{title}</h2><div className="row">{actions}</div></header>}<div className={flush ? 'flush' : 'body'}>{children}</div></section>;
}
export function Table({ columns, rows, empty }) {
  if (!rows.length) return empty || <Empty title="아직 항목이 없어요" />;
  return (
    <div style={{ overflowX: 'auto' }}><table>
      <thead><tr>{columns.map(c => <th key={c.key} style={{ textAlign: c.align }}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={row.id || i}>{columns.map(c => <td key={c.key} style={{ textAlign: c.align }}>{c.render ? c.render(row) : row[c.key]}</td>)}</tr>)}</tbody>
    </table></div>
  );
}
export function Button({ variant = 'primary', icon, children, type = 'button', ...rest }) {
  return <button type={type} className={variant === 'primary' ? undefined : variant} {...rest}>{icon && <Icon name={icon} />}{children}</button>;
}
export function ConfirmButton({ onConfirm, children = '삭제', confirmLabel = '한 번 더 누르면 삭제', icon = 'trash' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const timer = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(timer); }, [armed]);
  return <Button variant={armed ? 'danger' : 'ghost'} icon={icon} onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>{armed ? confirmLabel : children}</Button>;
}
export function Field({ label, hint, error, children }) {
  return <label className="field">{label}{children}{hint && <small>{hint}</small>}{error && <small className="error" role="alert">{error}</small>}</label>;
}
export function Badge({ tone = '', children }) { return <span className={'badge ' + tone}>{children}</span>; }
export function Empty({ icon = 'box', title, text, action }) {
  return <div className="empty"><span className="mark"><Icon name={icon} /></span><h3>{title}</h3>{text && <p>{text}</p>}{action}</div>;
}
export function Progress({ value, max = 100, label }) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return <div className="progress" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: percent + '%' }} /></div>;
}
export function Segmented({ options, value, onChange }) {
  // Many choices (months, say) become a dropdown; a wall of buttons is unreadable.
  if (options.length > 5) return (
    <details className="menu">
      <summary>{(options.find(o => o.value === value) || options[0]).label}</summary>
      <div>{options.map(o => <button type="button" key={o.value} className="ghost" aria-pressed={o.value === value} onClick={event => { event.currentTarget.closest('details').open = false; onChange(o.value); }}>{o.label}</button>)}</div>
    </details>
  );
  return <div className="segmented">{options.map(o => <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
}
export function Modal({ open, title, onClose, footer, children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button type="button" className="ghost" aria-label="닫기" onClick={onClose}><Icon name="x" /></button></header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}
export function useToast() {
  const [text, setText] = useState('');
  const timer = useRef();
  const show = useCallback(message => { setText(message); clearTimeout(timer.current); timer.current = setTimeout(() => setText(''), 2500); }, []);
  return [<div className="toast" role="status">{text}</div>, show];
}
/** A saved, shared list. Every change is reloaded from the database. */
export function useCollection(name) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const run = useCallback(async change => {
    try { if (change) await change(); setItems(await window.db.list(name)); setError(''); return true; }
    catch (cause) { setError(cause.message || '저장하지 못했어요. 다시 시도해 주세요.'); return false; }
    finally { setLoading(false); }
  }, [name]);
  useEffect(() => { run(); }, [run]);
  return {
    items, loading, error,
    add: data => run(() => window.db.add(name, data)),
    update: (id, data) => run(() => window.db.update(name, id, data)),
    remove: id => run(() => window.db.remove(name, id)),
  };
}
`;
