import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { get, pdf, send, type Decision, type JobFull, type JobRow, type Step } from './api.ts';
import type { Actions } from './main.tsx';
import { after, arrange, counted, FILTERS, HEAD, jobsIn, PLAIN, ROW, slice, SORTS, UNKNOWN, viewOf, type Filter, type Look, type Sort, type View } from './list.ts';
import { Description } from './Description.tsx';
import { keep } from './remember.ts';
import { looksLikeJob } from '../../src/core/paste.ts';
import { Bar, day, length, Logo, Match, matchWords, place, posted, Special, WORK } from './pieces.tsx';
import { Lines } from './Lines.tsx';

/** Kept outside this screen, so coming back from another place changes nothing. */
export interface JobsUi { view: View; find: string; id: number | undefined; top: number; look: Look; hits?: { find: string; ids: ReadonlySet<number> } }
const VIEWS: [View, string][] = [['new', 'New'], ['kept', 'Kept'], ['skipped', 'Skipped']];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Jobs({ jobs, ui, act, scanning, name }: { jobs: JobRow[]; ui: JobsUi; act: Actions; scanning: boolean; name: string }) {
  const [, draw] = useState(0), set = (o: Partial<JobsUi>) => { Object.assign(ui, o); draw((n) => n + 1); };
  const scroller = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null), [height, setHeight] = useState(800), [top, setTop] = useState(ui.top), place_ = useRef(0);
  // Titles, companies and places are matched here at once. The server adds the jobs whose description has the words.
  const hits = ui.hits && ui.find.trim().startsWith(ui.hits.find) ? ui.hits.ids : undefined, searching = !!ui.find.trim() && ui.hits?.find !== ui.find.trim();
  useEffect(() => {
    const find = ui.find.trim(); if (!find) return; let on = true;
    const t = setTimeout(() => { get<number[]>(`/search?q=${encodeURIComponent(find)}`).then((ids) => { if (on) set({ hits: { find, ids: new Set(ids) } }); }, () => { if (on) set({ hits: { find, ids: new Set() } }); }); }, 120);
    return () => { on = false; clearTimeout(t); };
  }, [ui.find, jobs]);
  const items = useMemo(() => arrange(jobs, ui.view, ui.find, Date.now(), ui.look, hits), [jobs, ui.view, ui.find, ui.look, hits]), list = useMemo(() => jobsIn(items), [items]);
  // If the open job leaves the list by itself, stay at the same spot instead of jumping to the top.
  const found = list.findIndex((j) => j.id === ui.id), row = list[found >= 0 ? found : Math.min(place_.current, list.length - 1)];
  if (row) { ui.id = row.id; place_.current = list.indexOf(row); }

  useLayoutEffect(() => { const e = scroller.current; if (!e) return; e.scrollTop = ui.top; const o = new ResizeObserver(() => setHeight(e.clientHeight)); o.observe(e); return () => o.disconnect(); }, []);
  // Remember the new place at once. The browser's own report comes later, and a refresh in between would undo the scroll.
  const scrollTo = (e: HTMLElement, y: number) => { e.scrollTop = y; ui.top = e.scrollTop; setTop(ui.top); };
  const s = slice(items, top, height), reveal = (id: number | undefined) => {
    const e = scroller.current, i = items.findIndex((x) => x.head === undefined && x.job.id === id); if (!e || i < 0) return;
    const y = s.topOf(i); if (y < e.scrollTop + HEAD) scrollTo(e, Math.max(0, y - HEAD - (i <= 1 ? HEAD : 0))); else if (y + ROW > e.scrollTop + e.clientHeight) scrollTo(e, y + ROW - e.clientHeight);
  };
  // Opening a job brings it into view. When the list changes by itself, what he is looking at stays where it is.
  const was = useRef({ id: ui.id, items, find: ui.find, view: ui.view, look: ui.look, first: true });
  useLayoutEffect(() => {
    const e = scroller.current, old = was.current; was.current = { id: ui.id, items, find: ui.find, view: ui.view, look: ui.look, first: false }; if (!e) return;
    if (old.first || old.id !== ui.id || old.find !== ui.find || old.view !== ui.view || old.look !== ui.look) return reveal(ui.id);
    if (old.items === items) return;
    const now = new Map(items.map((x, i) => [x.head === undefined ? x.job.id : -1, i])), before = slice(old.items, 0, 0), y = ui.top;
    const seen = old.items.flatMap((x, i) => x.head === undefined && now.has(x.job.id) && before.topOf(i) >= y && before.topOf(i) < y + e.clientHeight ? [s.topOf(now.get(x.job.id)!) - before.topOf(i)] : []).sort((a, b) => a - b);
    // Follow what most of the visible jobs did, so one that was sorted elsewhere doesn't take the list with it.
    if (seen.length && y > 0) scrollTo(e, y + seen[seen.length >> 1]!);
  }, [ui.id, items]);

  const pick = (id: number | undefined) => { if (id !== undefined) set({ id }); };
  const slide = (id: number, right: boolean) => {
    const e = scroller.current?.querySelector(`[data-id="${id}"]`); if (!e || calm()) return;
    const r = e.getBoundingClientRect(), ghost = e.cloneNode(true) as HTMLElement; ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true'); ghost.className += ' ghost';
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transform: '' }); document.body.append(ghost);
    ghost.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${right ? 50 : -50}px)` }], { duration: 160, easing: 'ease-out' }).finished.finally(() => ghost.remove());
  };
  const decide = (j: JobRow, d: Decision, label: string, patch: Partial<JobRow>) => {
    const stays = viewOf({ ...j, ...patch }) === ui.view, next = after(list, j.id), { view, find, look } = ui;
    if (!stays) { slide(j.id, d !== 'skip'); set({ id: next }); }
    void act.change({ label, path: `/jobs/${j.id}/status`, data: { status: d }, job: { id: j.id, patch }, back: () => { keep('jobs', look); set({ id: j.id, view, find, look }); } });
  };
  const does = {
    skip: (j: JobRow) => decide(j, 'skip', `Skipped ${j.company}`, { status: 'skipped', step: null }),
    keep: (j: JobRow) => j.kept ? decide(j, 'unkeep', `Moved ${j.company} back to New`, { kept: false }) : decide(j, 'keep', `Kept ${j.company}`, { kept: true }),
    restore: (j: JobRow) => decide(j, 'restore', `${j.company} is back in ${j.kept ? 'Kept' : 'New'}`, { status: j.score === null ? 'discovered' : 'scored' }),
    applied: (j: JobRow) => decide(j, 'applied', `${j.company} moved to Applied`, { status: 'applied', step: null }),
  };
  const main = useRef<() => void>(() => {});
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement, inSearch = t === search.current;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[role=dialog]') || (t.closest('input, textarea, select') && !inSearch)) return;
      const go = (n: number) => { e.preventDefault(); pick(list[Math.max(0, Math.min(list.length - 1, list.indexOf(row!) + n))]?.id); };
      if (e.key === 'ArrowDown') return go(1); if (e.key === 'ArrowUp') return go(-1);
      if (inSearch) { if (e.key === 'Enter') { e.preventDefault(); search.current!.blur(); } if (e.key === 'Escape') { set({ find: '' }); search.current!.blur(); } return; }
      if (e.key === '/') { e.preventDefault(); search.current?.focus(); return; }
      if (!row || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 's' && ui.view !== 'skipped') { e.preventDefault(); does.skip(row); } else if (k === 'k' && ui.view !== 'skipped') { e.preventDefault(); does.keep(row); }
      else if (e.key === 'Enter' && !t.closest('button, a, summary, [role=menu]')) { e.preventDefault(); main.current(); }
    };
    window.addEventListener('keydown', down); return () => window.removeEventListener('keydown', down);
  });
  const counts = useMemo(() => { const n = { new: 0, kept: 0, skipped: 0 }; for (const j of jobs) { const v = viewOf(j); if (v) n[v]++; } return n; }, [jobs]);
  const sift = (o: Partial<Look>) => { const look = { ...ui.look, ...o }; keep('jobs', look); place_.current = 0; if (scroller.current) scroller.current.scrollTop = 0; set({ look, id: undefined }); };
  const mine = useMemo(() => jobs.filter((j) => viewOf(j) === ui.view), [jobs, ui.view]), chosen = FILTERS.filter((f) => ui.look[f]).length, [sifting, setSifting] = useState(chosen > 0);
  const nextToAdd = (id: number) => { const i = list.findIndex((j) => j.id === id); return [...list.slice(i + 1), ...list.slice(0, i)].find((j) => j.step === 'add'); };

  return <div className="jobs">
    <section className="list" aria-label="Job list">
      <div className="tools"><div className="sift"><input ref={search} type="search" placeholder="Search  /" aria-label="Search jobs" value={ui.find} onChange={(e) => set({ find: e.target.value })} />
          <select aria-label="Sort by" value={ui.look.sort} onChange={(e) => sift({ sort: e.target.value as Sort })}>{Object.entries(SORTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="sift"><div className="chips tabs" role="group" aria-label="Show">{VIEWS.map(([v, l]) => <button key={v} aria-pressed={ui.view === v} onClick={() => { set({ view: v, id: undefined }); place_.current = 0; if (scroller.current) scroller.current.scrollTop = 0; }}>{l} <small>{counts[v]}</small></button>)}</div>
          <button aria-expanded={sifting} onClick={() => setSifting(!sifting)}>Filter{!!chosen && ` (${chosen})`}</button></div>
        {sifting && <div className="filters">{FILTERS.map((f) => <Choose key={f} f={f} look={ui.look} jobs={mine} set={(v) => sift({ [f]: v })} />)}</div>}
        {(!!chosen || !!ui.find) && <p className="between"><small role="status">{searching && !list.length ? 'Searching…' : `${list.length} of ${mine.length}`}</small>{!!chosen && <button className="text" onClick={() => sift({ ...PLAIN, sort: ui.look.sort })}>Clear</button>}</p>}</div>
      <div className="scroll" ref={scroller} onScroll={(e) => { ui.top = e.currentTarget.scrollTop; setTop(ui.top); }} tabIndex={0} role="listbox" aria-label="Jobs" aria-activedescendant={row ? `job-${row.id}` : undefined}>
        <div style={{ height: s.total, position: 'relative' }}>{items.slice(s.from, s.to).map((x, i) => { const style = { transform: `translateY(${s.topOf(s.from + i)}px)` };
          return x.head !== undefined ? <div className="group" role="presentation" key={x.head} style={style}>{x.head} <small>{x.count}</small></div> : <Row key={x.job.id} j={x.job} on={x.job === row} style={style} pick={pick} at={list.indexOf(x.job) + 1} of={list.length} />; })}</div></div>
    </section>
    <article className="open" aria-label="Open job">{row ? <Open key={row.id} j={row} act={act} does={does} main={main} name={name} find={ui.find} toAdd={jobs.filter((x) => x.step === 'add').length} nextToAdd={nextToAdd} pick={pick} /> : searching ? <Special title="Searching"><Bar label="Searching" /></Special> : <Nothing ui={ui} scanning={scanning} any={jobs.length > 0} chosen={mine.length > 0 && chosen > 0} unfilter={() => sift({ ...PLAIN, sort: ui.look.sort })} clear={() => set({ find: '' })} elsewhere={ui.find ? VIEWS.flatMap(([v, l]) => { const n = v === ui.view ? 0 : jobsIn(arrange(jobs, v, ui.find, Date.now(), ui.look, hits)).length; return n ? [{ label: `See ${n} in ${l}`, go: () => set({ view: v, id: undefined }) }] : []; }) : []} />}</article>
  </div>;
}

const NAMES: Record<Filter, string> = { place: 'Place', length: 'Length', work: 'Work type', match: 'Match' };
const VALUES: Record<Filter, [string, string][]> = { place: [], length: [['4', '4 months'], ['8', '8 months'], ['12', '12 months'], ['16', '16 months']], work: Object.entries(WORK), match: [['good', 'Good match'], ['ok', 'Okay match'], ['weak', 'Weak match']] };
/** One filter. Each choice says how many jobs it would show. */
function Choose({ f, look, jobs, set }: { f: Filter; look: Look; jobs: JobRow[]; set: (v: string) => void }) {
  const n = useMemo(() => counted(jobs, look, f), [jobs, look, f]), now = look[f];
  // GTA first, then the cities with the most jobs.
  const known = f === 'place' ? [...n].filter(([v]) => v !== UNKNOWN).sort((a, b) => Number(b[0] === 'GTA') - Number(a[0] === 'GTA') || b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]): [string, string] => [v, v]) : VALUES[f];
  const all: [string, string][] = [...known, [UNKNOWN, f === 'match' ? 'Not rated yet' : 'Not stated']], options = all.filter(([v]) => n.get(v) || v === now); if (now && !options.some(([v]) => v === now)) options.push([now, now]);
  return <label><small>{NAMES[f]}</small><select aria-label={NAMES[f]} value={now} onChange={(e) => set(e.target.value)}><option value="">Any</option>{options.map(([v, l]) => <option key={v} value={v}>{l} ({n.get(v) ?? 0})</option>)}</select></label>;
}

function Row({ j, on, style, pick, at, of }: { j: JobRow; on: boolean; style: React.CSSProperties; pick: (id: number) => void; at: number; of: number }) {
  return <div className="row" role="option" id={`job-${j.id}`} data-id={j.id} aria-selected={on} aria-setsize={of} aria-posinset={at} style={style} onClick={() => pick(j.id)}>
    <Logo company={j.company} src={j.logo} size={36} /><span className="what"><b>{j.title}</b><small>{[j.company, place(j), length(j)].filter(Boolean).join(' · ')}</small></span>
    <span className="end"><Match job={j} words={false} />{j.closesAt !== null && <small className="soon"><span className="hidden">Closes </span>{day(j.closesAt)}</small>}</span></div>;
}

function Nothing({ ui, scanning, any, clear, elsewhere, chosen, unfilter }: { chosen: boolean; unfilter: () => void; elsewhere: { label: string; go: () => void }[]; ui: JobsUi; scanning: boolean; any: boolean; clear: () => void }) {
  if (ui.find) return <Special title="Nothing matches that"><p>{elsewhere.length ? 'It’s in another list.' : chosen ? 'Your filters are on, so they may be hiding it.' : 'Try a company, a place, a skill or part of a title.'}</p><div className="acts">{chosen && <button className={elsewhere.length ? '' : 'go'} onClick={unfilter}>Clear the filters</button>}{elsewhere.map((x) => <button className="go" key={x.label} onClick={x.go}>{x.label}</button>)}<button className={elsewhere.length || chosen ? '' : 'go'} onClick={clear}>Clear the search</button></div></Special>;
  if (chosen) return <Special title="No jobs fit those filters"><p>Many posts leave out the length or work type. “Not stated” shows those.</p><button className="go" onClick={unfilter}>Clear the filters</button></Special>;
  if (ui.view === 'kept') return <Special title="Nothing kept yet"><p>Press <kbd>K</kbd> on a job to keep it for later.</p></Special>;
  if (ui.view === 'skipped') return <Special title="Nothing skipped yet"><p>Jobs you skip wait here, in case you change your mind.</p></Special>;
  if (scanning) return <Special title="Looking for jobs"><p>The first ones show up in about a minute.</p><Bar label="Looking for jobs" /></Special>;
  return any ? <Special title="You’re through the pile"><p>No new jobs right now. JobPilot looks again every hour while it’s open.</p></Special> : <Special title="No jobs found yet"><p>Nothing fits what you’re looking for. Under Me, try more places or any length.</p></Special>;
}

type Does = Record<'skip' | 'keep' | 'restore' | 'applied', (j: JobRow) => void>;
const LABEL: Record<Step, string> = { add: 'Add description', reading: 'Reading the job page…', make: 'Make my resume', making: 'Making your resume…', check: 'Check my resume', open: 'Open application', applied: 'I applied' };

function Open({ j, act, does, main, name, find, toAdd, nextToAdd, pick }: { j: JobRow; act: Actions; does: Does; main: React.RefObject<() => void>; name: string; find: string; toAdd: number; nextToAdd: (id: number) => JobRow | undefined; pick: (id: number) => void }) {
  const [full, setFull] = useState<JobFull>(), [error, setError] = useState(''), [lost, setLost] = useState(''), [menu, setMenu] = useState(false), [busy, setBusy] = useState(''), [copying, setCopying] = useState(false), [box, setBox] = useState<string | null>(null), [doubt, setDoubt] = useState<string | null>(null), [reading, setReading] = useState(false), [tick, setTick] = useState(0);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { let on = true, again = 0; get<JobFull>(`/jobs/${j.id}`).then((x) => { if (on) { setFull(x); setLost(''); } }, (e) => { if (on) { setLost((e as Error).message); again = window.setTimeout(() => setTick((n) => n + 1), 3000); } }); return () => { on = false; clearTimeout(again); }; }, [j.id, j.status, j.score, j.resumeAt, j.step, tick]);
  const step = j.step, web = /^https?:/.test(j.url), link = web && <a href={j.url} target="_blank" rel="noreferrer">Open the posting</a>;

  const save = (text: string) => {
    const next = nextToAdd(j.id); setDoubt(null); setBox(null); setCopying(false);
    void act.change({ label: next ? `Saved ${j.company}. Next: ${next.company}` : `Saved ${j.company}`, path: `/jobs/${j.id}/description`, data: { text }, job: { id: j.id, patch: { described: true, step: 'make', status: 'described', working: 'score' } }, back: () => pick(j.id) });
    if (next) pick(next.id);
  };
  const offer = (text: string) => { const t = text.trim(); if (t.length < 50) { setError('That’s too short to be a job description. Copy the whole page with ⌘A, then ⌘C.'); return; } setError(''); if (looksLikeJob(t, j)) save(t); else setDoubt(t); };
  const go = async () => {
    if (busy || (menu && !step)) return; setMenu(false); setError('');
    if (step === 'add') {
      if (box !== null) return offer(box);
      if (!copying) { if (web) window.open(j.url, '_blank', 'noopener,noreferrer'); setCopying(true); return; }
      try { offer(await navigator.clipboard.readText()); } catch { setBox(''); setError('The browser didn’t allow reading what you copied. Paste it below instead.'); }
    } else if (step === 'make') void act.change({ label: `Making a resume for ${j.company}`, path: `/jobs/${j.id}/tailor`, job: { id: j.id, patch: { step: 'making', working: 'tailor' } } }).then((ok) => { if (ok) setTick((n) => n + 1); });
    else if (step === 'check') { if (!reading) { setReading(true); return; } if (!full?.resume) return; setReading(false); void act.change({ label: `Checked your resume for ${j.company}`, path: `/jobs/${j.id}/status`, data: { status: 'checked' }, job: { id: j.id, patch: { step: 'open', checkedAt: j.resumeAt } } }); }
    else if (step === 'open') {
      setBusy('Opening the form…');
      try { const fill = await send<JobFull['fill']>('POST', `/jobs/${j.id}/fill`); await act.refresh(); if (alive.current) { setFull((f) => f && { ...f, fill }); setTick((n) => n + 1); } } catch (e) { if (alive.current) setError((e as Error).message); } finally { if (alive.current) setBusy(''); }
    } else if (step === 'applied') does.applied(j);
  };
  main.current = () => void go();
  const label = busy || (step === 'add' && (copying || box !== null) ? 'Save what I copied' : step === 'check' && reading ? 'It’s all true' : step && LABEL[step]), idle = !busy && step !== 'reading' && step !== 'making' && !(step === 'check' && reading && !full?.resume);
  const download = async () => { setMenu(false); try { const u = URL.createObjectURL(await pdf(j.id)), a = document.createElement('a'); a.href = u; a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '_')}_Resume.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10_000); } catch (e) { setError((e as Error).message); } };
  const gone = j.status === 'skipped' || j.status === 'closed', a = full?.assessment, r = full?.resume;

  return <div className="inner">
    <header className="head"><Logo company={j.company} src={j.logo} size={72} /><div><h1>{j.title}</h1><p>{j.company}</p><Match job={j} /></div></header>
    <div className="acts">
      {gone ? <button className="go" onClick={() => does.restore(j)}>Bring it back</button> : <>{step && <button className="go" disabled={!idle} onClick={() => void go()}>{label}{idle && <kbd>↵</kbd>}</button>}<button onClick={() => does.skip(j)}>Skip<kbd>S</kbd></button><button onClick={() => does.keep(j)}>{j.kept ? 'Back to New' : 'Keep'}<kbd>K</kbd></button></>}
      <span className="more" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); } }}><button aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}>•••</button>{menu && <span className="menu">{link}
        {r && <button onClick={() => void download()}>Download my resume</button>}{(step === 'open' || step === 'applied') && <button onClick={() => { setMenu(false); setReading(!reading); }}>{reading ? 'Hide my resume' : 'Read my resume again'}</button>}
        {r && step !== 'making' && !gone && <button onClick={() => { setMenu(false); void act.change({ label: `Making a new resume for ${j.company}`, path: `/jobs/${j.id}/tailor`, job: { id: j.id, patch: { step: 'making', working: 'tailor' } } }); }}>Make a new resume</button>}
        {step === 'add' && <button onClick={() => { setMenu(false); setCopying(true); setBox(''); }}>Paste it into a box</button>}{!gone && <button onClick={() => { setMenu(false); does.applied(j); }}>I already applied</button>}</span>}</span>
    </div>
    <dl className="facts"><div><dt>Where</dt><dd>{j.locations.length ? j.locations.slice(0, 3).join('; ') : 'Not stated'}{j.locations.length > 3 && ` and ${j.locations.length - 3} more`}{j.placeUnclear && <em> Check this</em>}</dd></div><div><dt>How long</dt><dd>{length(j) ?? <em>Not stated</em>}</dd></div>{j.work && <div><dt>Work type</dt><dd>{WORK[j.work]}</dd></div>}
      {j.closesAt !== null && <div><dt>{j.closesAt < Date.now() ? 'Closed' : 'Closes'}</dt><dd><b>{day(j.closesAt)}</b></dd></div>}{j.postedAt !== null && <div><dt>Posted</dt><dd>{posted(j.postedAt)}</dd></div>}</dl>
    {lost && <p className="problem inline" role="alert">{lost}</p>}
    {error && <p className="problem inline" role="alert">{error} {step === 'open' && web && <>You can still {link} and apply there.</>}</p>}
    {j.statusReason && !gone && !error && step !== 'add' && j.status !== 'tailored' && <p className="problem inline">{j.statusReason}</p>}
    {j.status === 'closed' && <p className="soft">{j.statusReason ?? 'This job has closed.'}</p>}

    {step === 'add' && <section className="block"><h2>{copying ? 'Copy the whole page, then come back' : j.statusReason ?? 'This job needs its description'}</h2>
      <ol className="how"><li className={copying ? 'did' : 'now'}>Open the posting</li><li className={copying ? 'now' : ''}>Press <kbd>⌘A</kbd> then <kbd>⌘C</kbd></li><li>Save it here</li></ol>
      {doubt !== null && <div className="doubt" role="alert"><p><b>This doesn’t mention {j.company} or the job title.</b> Is it the right page? It starts with “{doubt.slice(0, 90)}…”</p><button onClick={() => save(doubt)}>Yes, save it</button> <button onClick={() => setDoubt(null)}>No, I’ll copy again</button></div>}
      {box !== null && <textarea autoFocus rows={7} aria-label="Job description" value={box} onChange={(e) => setBox(e.target.value)} />}
      <p className="soft">{copying && link ? <>Closed it by mistake? {link}</> : <>{j.estimate !== null && 'The match above is a guess from the title. '}{toAdd === 1 ? 'This is the last one.' : `${toAdd} jobs need this. After each one, the next opens by itself.`}</>}</p></section>}
    {step === 'reading' && <Bar label="Reading the job page" />}
    {step === 'making' && <section className="block"><h2>Making your resume</h2><Bar label="Making your resume" /><p className="soft">This takes a minute or two. Keep going through jobs, and it will be here when it’s done.</p></section>}
    {step === 'check' && !reading && <section className="block"><h2>Your resume is ready</h2><p>Some lines were reworded for this job. Read them before you use it.</p></section>}
    {step === 'open' && !reading && <section className="block"><h2>Resume checked</h2><p>JobPilot opens the form in Chrome and fills in what it knows. You look it over and send it yourself.</p></section>}
    {step === 'applied' && full?.fill && !reading && <Form fill={full.fill} again={async () => { setBusy('Filling the page…'); try { const fill = await send<JobFull['fill']>('POST', `/jobs/${j.id}/fill`); if (alive.current) setFull((f) => f && { ...f, fill }); } catch (e) { if (alive.current) setError((e as Error).message); } finally { if (alive.current) setBusy(''); } }} busy={!!busy} />}
    {reading && r && <Lines id={j.id} resume={r} changed={async () => { setTick((n) => n + 1); await act.refresh(); }} />}

    {!reading && a && <div className="why"><section><h2>Why it fits</h2>{a.reasons.length ? <ul className="yes">{a.reasons.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="soft">Nothing stood out.</p>}</section><section><h2>Watch out for</h2>{a.gaps.length ? <ul className="no">{a.gaps.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="soft">Nothing found.</p>}</section></div>}
    {!a && step === 'make' && j.status !== 'failed' && <p className="soft">{matchWords(j)}. JobPilot is reading the description to rate it.</p>}
    {full?.description && !reading && <Description text={full.description} find={find} />}
    {j.source === 'coawp' && <p className="soft credit">Found on <a href="https://coawp.com" target="_blank" rel="noreferrer">coawp.com</a></p>}
  </div>;
}

function Form({ fill, again, busy }: { fill: NonNullable<JobFull['fill']>; again: () => Promise<void>; busy: boolean }) {
  const left = [...fill.left].sort((a, b) => Number(b.required) - Number(a.required));
  return <section className="block"><h2>The form is open in Chrome</h2><p>{fill.filled.length} {fill.filled.length === 1 ? 'box is' : 'boxes are'} filled in. Look it over, answer what’s left, and send it there yourself.</p>
    {!!left.length && <><h3>Left for you</h3><ul className="todo">{left.map((x, i) => <Left key={x.label + i} x={x} />)}</ul></>}
    <p className="soft">Does the form have another page? Go to it in Chrome, then <button className="text" disabled={busy} onClick={() => void again()}>fill this page too</button></p>
    <details><summary>See what was filled in</summary><ul>{fill.filled.map((x, i) => <li key={i}>{x.label}: {x.value}</li>)}</ul></details></section>;
}
function Left({ x }: { x: NonNullable<JobFull['fill']>['left'][number] }) {
  const [text, setText] = useState(''), [said, setSaid] = useState('');
  return <li><b>{x.label}{x.required && ' (required)'}</b> <span className="soft">{x.why}</span>
    {x.savable && <form onSubmit={async (e) => { e.preventDefault(); try { await send('POST', '/answers/saved', { question: x.label, answer: text }); setSaid('Saved for next time'); } catch (z) { setSaid((z as Error).message); } }}><input aria-label={`Answer to reuse for ${x.label}`} placeholder="Save an answer for next time" value={text} onChange={(e) => { setText(e.target.value); setSaid(''); }} required /><button>Save</button><span role="status">{said}</span></form>}</li>;
}
