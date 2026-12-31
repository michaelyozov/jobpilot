import { useCallback, useEffect, useRef, useState } from 'react';
import { get, send, type Tracked } from './api.ts';
import type { Actions } from './main.tsx';
import type { Stage } from '../../src/core/tracker.ts';
import { ORDERS, readSift, sift, SINCE, weeks, type App, type Sift } from './history.ts';
import { Bar, day, Logo, Special } from './pieces.tsx';
import { keep, recall } from './remember.ts';

export const STAGE: Record<Stage, string> = { applied: 'Applied', assessment: 'Test', interview: 'Interview', offer: 'Offer', rejected: 'Not this time', withdrawn: 'I withdrew' };
const COLUMNS: Stage[] = ['applied', 'assessment', 'interview', 'offer', 'rejected'];
const columnOf = (s: Stage): Stage => s === 'withdrawn' ? 'rejected' : s;

export function Applied({ act, version }: { act: Actions; version: number }) {
  const [d, setD] = useState<Tracked>(), [error, setError] = useState(''), [open, setOpen] = useState<number>(), [adding, setAdding] = useState(false), [over, setOver] = useState<Stage>(), [drag, setDrag] = useState<number>();
  // An answer that was asked for before the latest change is out of date. Showing it would put a card back where it was.
  const asked = useRef(0), saving = useRef(0);
  const load = useCallback(() => { const n = ++asked.current; return get<Tracked>('/applications').then((x) => { if (n !== asked.current || saving.current) return; setD(x); setError(''); }, (e) => setError((e as Error).message)); }, []);
  const change: Actions['change'] = (o) => { asked.current++; saving.current++; return act.change(o).finally(() => { saving.current--; void load(); }); };
  useEffect(() => { void load(); }, [load, version]);
  const [s, setS] = useState<Sift>(() => readSift(recall('applied'))), set = (o: Partial<Sift>) => { const next = { ...s, ...o }; setS(next); keep('applied', next); };
  if (!d) return error ? <Special title="Couldn’t open this"><p>{error}</p><button className="go" onClick={() => void load()}>Try again</button></Special> : <Special title="Opening"><Bar label="Opening" /></Special>;

  const back = () => { void load(); };
  const move = (a: App, stage: Stage) => {
    if (a.stage === stage) return; const was = a.stage;
    setD((x) => x && { ...x, applications: x.applications.map((y) => y.jobId === a.jobId ? { ...y, stage } : y) });
    void change({ label: `${a.company} moved to ${STAGE[stage]}`, method: 'PUT', path: `/applications/${a.jobId}`, data: { stage }, back: () => { asked.current++; setD((x) => x && { ...x, applications: x.applications.map((y) => y.jobId === a.jobId ? { ...y, stage: was } : y) }); } });
  };
  const due = d.reminders.filter((r) => r.dueAt <= Date.now()), logo = (id: number) => d.applications.find((a) => a.jobId === id)?.logo ?? null, shown = d.applications.find((a) => a.jobId === open);
  const apps = sift(d.applications, s, Date.now()), narrowed = !!(s.stage || s.since || s.find), columns = s.stage ? [columnOf(s.stage)] : COLUMNS;
  const answer = (s: Tracked['suggestions'][number], accept: boolean) => { setD({ ...d, suggestions: d.suggestions.filter((x) => x.id !== s.id) }); void change({ label: accept ? `${s.company} moved to ${STAGE[s.stage]}` : `Ignored the email from ${s.company}`, path: `/suggestions/${s.id}`, data: { accept }, back }); };
  const finish = (r: Tracked['reminders'][number]) => { setD({ ...d, reminders: d.reminders.filter((x) => x.id !== r.id) }); void change({ label: `Done with ${r.company}`, path: `/reminders/${r.id}/done`, back }); };

  return <div className="page"><header className="title"><h1>Applied</h1><p className="soft">{s.shape === 'board' ? 'Drag a job when something changes, or use the arrow keys.' : 'Click a job to change its stage or add a note.'}</p><button onClick={() => setAdding(!adding)}>Add one yourself</button></header>
    {error && <p className="problem inline" role="alert">{error}</p>}
    {adding && <Add done={() => { setAdding(false); void load(); void act.refresh(); }} />}
    {(!!d.suggestions.length || !!due.length) && <section className="needs"><h2>Needs you</h2><ul>
      {d.suggestions.map((s) => <li key={`s${s.id}`}><Logo company={s.company} src={logo(s.jobId)} size={36} /><p><b>{s.summary}</b><span>{s.company}, {s.title}. Email from {s.sender}, {day(s.at)}.{!s.sureOfJob && ' You applied to several jobs here, so check that this is the right one.'}</span></p><button onClick={() => answer(s, true)}>Move to {STAGE[s.stage]}</button><button className="quiet" onClick={() => answer(s, false)}>Ignore</button></li>)}
      {due.map((r) => <li key={r.id}><Logo company={r.company} src={logo(r.jobId)} size={36} /><p><b>{r.text}</b><span>{r.company}, {r.title}</span></p><button onClick={() => finish(r)}>Done</button></li>)}</ul></section>}
    {!d.applications.length ? <Special title="Nothing here yet"><p>When you press “I applied” on a job, it moves here and JobPilot reminds you to follow up.</p></Special>
      : <><Weeks apps={d.applications} />
      <div className="sorting"><div className="chips tabs" role="group" aria-label="Show as">{(['board', 'list'] as const).map((v) => <button key={v} aria-pressed={s.shape === v} onClick={() => set({ shape: v })}>{v === 'board' ? 'Board' : 'List'}</button>)}</div>
        <input type="search" placeholder="Company or title" aria-label="Find an application" value={s.find} onChange={(e) => set({ find: e.target.value })} />
        <label><small>Sort by</small><select aria-label="Sort by" value={s.order} onChange={(e) => set({ order: e.target.value as Sift['order'] })}>{Object.entries(ORDERS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label><small>Stage</small><select aria-label="Stage" value={s.stage} onChange={(e) => set({ stage: e.target.value as Sift['stage'] })}><option value="">Any</option>{Object.entries(STAGE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label><small>Applied</small><select aria-label="Applied" value={s.since} onChange={(e) => set({ since: e.target.value as Sift['since'] })}>{Object.entries(SINCE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {narrowed && <><small role="status">{apps.length} of {d.applications.length}</small><button className="text" onClick={() => set({ stage: '', since: '', find: '' })}>Clear</button></>}</div>
      {!apps.length ? <Special title="No applications fit that"><button className="go" onClick={() => set({ stage: '', since: '', find: '' })}>Show all of them</button></Special>
      : s.shape === 'list' ? <table className="sent"><thead><tr><th>Job</th><th>Applied</th><th>Stage</th><th>Last change</th></tr></thead><tbody>{apps.map((a) => <tr key={a.jobId}><td><button data-app={a.jobId} onClick={() => setOpen(a.jobId)}><Logo company={a.company} src={a.logo} size={36} /><span><b>{a.company}</b><span>{a.title}</span></span></button></td><td>{day(a.appliedAt)}</td><td>{STAGE[a.stage]}</td><td>{day(a.updatedAt)}</td></tr>)}</tbody></table>
      : <div className="board" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(158px, 1fr))` }}>{columns.map((c) => { const all = apps.filter((a) => columnOf(a.stage) === c); return <section key={c} aria-label={STAGE[c]} className={over === c ? 'over' : ''} onDragOver={(e) => { if (drag !== undefined) { e.preventDefault(); setOver(c); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(undefined); }}
          onDrop={(e) => { e.preventDefault(); setOver(undefined); const a = d.applications.find((x) => x.jobId === drag); setDrag(undefined); if (a) move(a, c); }}>
        <h2>{STAGE[c]} {!!all.length && <small>{all.length}</small>}</h2>{!all.length && <p className="soft">Drop one here</p>}
        {all.map((a) => { const next = d.reminders.find((r) => r.jobId === a.jobId); return <button className="app" key={a.jobId} draggable aria-describedby="moving" onDragStart={(e) => { setDrag(a.jobId); e.dataTransfer.setData('text/plain', a.company); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { setDrag(undefined); setOver(undefined); }} onClick={() => setOpen(a.jobId)}
          onKeyDown={(e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); const to = COLUMNS[COLUMNS.indexOf(c) + (e.key === 'ArrowRight' ? 1 : -1)]; if (to) { move(a, to); const id = a.jobId; requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-app="${id}"]`)?.focus()); } }} data-app={a.jobId}>
          <Logo company={a.company} src={a.logo} size={36} /><span><b>{a.company}</b><span>{a.title}</span><small>{a.stage === 'withdrawn' ? 'I withdrew' : next ? `Reminder ${day(next.dueAt)}` : `Applied ${day(a.appliedAt)}`}</small></span></button>; })}</section>; })}</div>}</>}
    <p id="moving" className="hidden">Left and right arrow keys move it between columns. Enter opens it.</p>
    {shown && <Details key={shown.jobId} a={shown} reminders={d.reminders.filter((r) => r.jobId === shown.jobId)} act={act} move={(s) => move(shown, s)} finish={finish} load={load} close={() => { setOpen(undefined); document.querySelector<HTMLElement>(`[data-app="${shown.jobId}"]`)?.focus(); }} />}
  </div>;
}

/** How many went out each week. */
function Weeks({ apps }: { apps: App[] }) {
  const w = weeks(apps, Date.now());
  return <dl className="weeks" aria-label="Applications per week">{w.map((x, i) => <div key={x.from}><dt>{i === 0 ? 'This week' : i === 1 ? 'Last week' : `Week of ${day(x.from)}`}</dt><dd>{x.count}</dd></div>)}<div><dt>In all</dt><dd>{apps.length}</dd></div></dl>;
}

function Add({ done }: { done: () => void }) {
  const [f, setF] = useState({ company: '', title: '', url: '' }), [error, setError] = useState('');
  const box = (k: keyof typeof f, label: string, more = {}) => <label className="field"><span className="label">{label}</span><input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...more} /></label>;
  return <form className="add" onSubmit={async (e) => { e.preventDefault(); try { await send('POST', '/applications', f); done(); } catch (x) { setError((x as Error).message); } }}>{box('company', 'Company', { required: true, autoFocus: true })}{box('title', 'Job title', { required: true })}{box('url', 'Link, if you have it', { type: 'url' })}<button className="go">Add it</button>{error && <p role="alert">{error}</p>}</form>;
}

function Details({ a, reminders, act, move, finish, load, close }: { a: App; reminders: Tracked['reminders']; act: Actions; move: (s: Stage) => void; finish: (r: Tracked['reminders'][number]) => void; load: () => Promise<void>; close: () => void }) {
  const [notes, setNotes] = useState(a.notes), [said, setSaid] = useState(''), [text, setText] = useState(''), [date, setDate] = useState('');
  const waiting = useRef<string | null>(null), save = useCallback(() => {
    const text = waiting.current; if (text === null) return; waiting.current = null;
    send('PUT', `/applications/${a.jobId}`, { notes: text }, true).then(() => { setSaid('Saved'); void load(); }, (e) => setSaid(`Not saved. ${(e as Error).message}`));
  }, [a.jobId, load]);
  useEffect(() => { if (waiting.current === null) return; const t = setTimeout(save, 500); return () => clearTimeout(t); }, [notes, save]);
  // Closing right after typing still saves the note.
  useEffect(() => save, [save]);
  const shut = close;
  return <div className="veil side-veil" onClick={shut}><div className="details" role="dialog" aria-modal="true" aria-label={`${a.company}, ${a.title}`} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } }}>
    <button className="quiet shut" autoFocus onClick={shut}>Close</button>
    <header className="head"><Logo company={a.company} src={a.logo} size={56} /><div><h2>{a.title}</h2><p>{a.company}</p></div></header>
    <label className="field"><span className="label">Where it stands</span><select value={a.stage} onChange={(e) => move(e.target.value as Stage)}>{Object.entries(STAGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="field"><span className="label">Notes <span role="status" className="soft">{said}</span></span><textarea rows={4} value={notes} onChange={(e) => { waiting.current = e.target.value; setSaid('Saving…'); setNotes(e.target.value); }} /></label>
    <h3>Reminders</h3>{reminders.map((r) => <p className="between" key={r.id}><span>{day(r.dueAt)}: {r.text}</span><button onClick={() => finish(r)}>Done</button></p>)}
    <form className="remind" onSubmit={async (e) => { e.preventDefault(); try { await send('POST', `/applications/${a.jobId}/reminders`, { text, dueAt: new Date(`${date}T09:00`).getTime() }); setText(''); setDate(''); await load(); } catch (x) { act.say((x as Error).message, true); } }}><input aria-label="Remind me to" placeholder="Remind me to…" required value={text} onChange={(e) => setText(e.target.value)} /><input aria-label="On" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /><button>Add</button></form>
    <h3>What happened</h3><ul>{a.history.map((h, i) => <li key={i}>{day(h.at)}: {STAGE[h.stage]}{h.source === 'email' && ', from an email'}</li>)}</ul>
    <p className="between">{a.url && /^https?:/.test(a.url) ? <a href={a.url} target="_blank" rel="noreferrer">Open the posting</a> : <span />}<button onClick={() => { void act.change({ label: `${a.company} is back in Jobs`, path: `/jobs/${a.jobId}/status`, data: { status: 'restore' }, back: () => void load() }).then(() => load()); shut(); }}>I didn’t apply after all</button></p>
  </div></div>;
}
