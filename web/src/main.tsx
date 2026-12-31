import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { get, Offline, send, type JobRow, type State } from './api.ts';
import { Applied } from './Applied.tsx';
import { Jobs, type JobsUi } from './Jobs.tsx';
import { readLook, viewOf } from './list.ts';
import { recall } from './remember.ts';
import { Me } from './Me.tsx';
import { Bar, Special } from './pieces.tsx';
import { useDoc, type Undoable } from './saving.ts';
import { Setup } from './Setup.tsx';

type Place = 'jobs' | 'applied' | 'me';
const PLACES: { id: Place; name: string; icon: string }[] = [
  { id: 'jobs', name: 'Jobs', icon: 'M3 7h14v10H3zM7 7V4h6v3M3 11h14' }, { id: 'applied', name: 'Applied', icon: 'M2.500 10 17.500 3 13 17l-3-6z' },
  { id: 'me', name: 'Me', icon: 'M10 3a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M3.500 17.500c.6-4 3-5.500 6.500-5.500s5.900 1.500 6.500 5.500' }];
const KEYS = [['↑ ↓', 'Move through jobs'], ['↵', 'Do the yellow button'], ['S', 'Skip'], ['K', 'Keep for later'], ['U', 'Undo'], ['/', 'Search'], ['?', 'Show these keys']];
const WORK: Record<string, [string, string]> = { estimate: ['list to look over', 'lists to look over'], describe: ['job page to read', 'job pages to read'], score: ['job to rate', 'jobs to rate'], rerate: ['job to rate again', 'jobs to rate again'], tailor: ['resume to make', 'resumes to make'] };
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 120 ? 'an hour ago' : m < 1440 ? `${Math.round(m / 60)} hours ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };

export interface Actions {
  /** Show the change at once, save it behind the scenes, and let the user take it back. */
  change: (o: { label: string; path: string; method?: string; data?: unknown; job?: { id: number; patch: Partial<JobRow> }; back?: () => void }) => Promise<boolean>;
  remember: (u: Undoable) => void; say: (text: string, bad?: boolean) => void; refresh: () => Promise<void>;
}

function App() {
  const [state, setState] = useState<State>(), [jobs, setJobs] = useState<JobRow[]>([]), [due, setDue] = useState(0), [place, setPlace] = useState<Place>('jobs');
  const [offline, setOffline] = useState(''), [toast, setToast] = useState<{ text: string; undo: boolean; bad?: boolean } | null>(null), [keys, setKeys] = useState(false), [seenProblem, setSeenProblem] = useState(0);
  const ui = useRef<JobsUi>({ view: 'new', find: '', id: undefined, top: 0, look: readLook(recall('jobs')) });
  // Answers that were asked for before the latest change are out of date and are thrown away.
  const changes = useRef(0), busy = useRef(0), version = useRef(-1), undos = useRef<Undoable[]>([]), queue = useRef(Promise.resolve()), timer = useRef(0), known = useRef(new Map<number, JobRow>());

  const refresh = useCallback(async () => {
    const at = changes.current, current = () => at === changes.current && !busy.current;
    try {
      const s = await get<State>('/state'); if (!current()) return;
      if (s.version !== version.current) {
        const [j, a] = await Promise.all([get<JobRow[]>('/jobs'), get<{ reminders: { dueAt: number }[]; suggestions: unknown[] }>('/applications')]); if (!current()) return;
        version.current = s.version; setJobs(j); setDue(a.suggestions.length + a.reminders.filter((r) => r.dueAt <= Date.now()).length);
        for (const x of j) if (x.step === 'check' && known.current.get(x.id)?.step === 'making') say(`Your resume for ${x.company} is ready`);
        known.current = new Map(j.map((x) => [x.id, x]));
      }
      setState(s); setOffline('');
    } catch (e) { setOffline(e instanceof Offline ? e.message : `Something went wrong. ${(e as Error).message}`); }
  }, []);
  useEffect(() => { void refresh(); const t = setInterval(() => { if (!document.hidden) void refresh(); }, 2500), wake = () => { if (!document.hidden) void refresh(); }; document.addEventListener('visibilitychange', wake); return () => { clearInterval(t); document.removeEventListener('visibilitychange', wake); }; }, [refresh]);

  const show = useCallback((t: { text: string; undo: boolean; bad?: boolean }) => { setToast(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), t.bad ? 12_000 : 7000); }, []);
  const say = useCallback((text: string, bad = false) => show({ text, undo: false, bad }), [show]);
  const remember = useCallback((u: Undoable) => { undos.current.push(u); if (undos.current.length > 20) undos.current.shift(); if (/^(Removed|Switched)/.test(u.label)) show({ text: u.label, undo: true }); }, [show]);
  const enqueue = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    // One at a time and in order, so an undo can never arrive before the thing it undoes.
    busy.current++; const run = queue.current.then(fn);
    queue.current = run.then(() => {}, () => {}).then(() => { busy.current--; changes.current++; version.current = -1; if (!busy.current) return refresh(); });
    return run;
  }, [refresh]);
  const change = useCallback<Actions['change']>(async ({ label, path, method = 'POST', data, job, back }) => {
    const patch = (p: Partial<JobRow>, id: number) => setJobs((all) => all.map((j) => j.id === id ? { ...j, ...p } : j)), before = job && known.current.get(job.id);
    if (job) { patch(job.patch, job.id); if (before) known.current.set(job.id, { ...before, ...job.patch }); }
    const restore = () => { if (job && before) { patch(before, job.id); known.current.set(job.id, before); } back?.(); };
    const saved = enqueue(() => send<{ undo?: number }>(method, path, data));
    const entry: Undoable = { label, undo: async () => { restore(); const { undo } = await saved; if (undo !== undefined) await enqueue(() => send('POST', `/undo/${undo}`)); } };
    remember(entry); show({ text: label, undo: true });
    try { await saved; return true; } catch (e) { undos.current = undos.current.filter((u) => u !== entry); restore(); say((e as Error).message, true); return false; }
  }, [enqueue, remember, show, say]);
  const undo = useCallback(async () => {
    const u = undos.current.pop(); if (!u) return say('Nothing to undo');
    say(`Undone: ${u.label.charAt(0).toLowerCase()}${u.label.slice(1)}`); try { await u.undo(); } catch (e) { say((e as Error).message, true); }
  }, [say]);
  const act = useMemo<Actions>(() => ({ change, remember, say, refresh }), [change, remember, say, refresh]);
  const saved = useCallback(() => { changes.current++; version.current = -1; return refresh(); }, [refresh]);
  const profile = useDoc('/profile', state?.profile ?? undefined, remember, saved), settings = useDoc('/settings', state?.settings, remember, saved), answers = useDoc('/answers', state?.answers, remember, saved);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select')) return;
      if (e.key === '?') setKeys((k) => !k); else if (e.key === 'Escape') setKeys(false); else if (e.key.toLowerCase() === 'u') { e.preventDefault(); void undo(); }
    };
    window.addEventListener('keydown', down); return () => window.removeEventListener('keydown', down);
  }, [undo]);

  if (!state) return <main className="alone">{offline ? <Special title="JobPilot isn’t running"><p>{offline}</p><button className="go" onClick={() => location.reload()}>Try again</button></Special> : <Special title="Opening JobPilot"><Bar label="Opening" /></Special>}</main>;
  const scan = async () => { try { await send('POST', '/scan'); await saved(); } catch (e) { say((e as Error).message, true); } };
  const message = <div className="toasts" role="status">{toast && <p className={`toast ${toast.bad ? 'bad' : ''}`}><span>{toast.text}</span>{toast.undo && <button onClick={() => void undo()}>Undo <kbd>U</kbd></button>}<button aria-label="Close message" onClick={() => setToast(null)}>×</button></p>}</div>;
  if (!state.profile || (!state.lastScan && !state.scanning)) return <main className="alone"><Setup state={state} settings={settings} act={act} saved={saved} scan={scan} />{message}</main>;

  const working = state.pending.filter((p) => WORK[p.kind]), open = jobs.filter((j) => viewOf(j) === 'new').length, problems = state.lastScan && seenProblem !== state.lastScan.at ? state.lastScan.errors : [];
  const count: Record<Place, number> = { jobs: open, applied: due, me: state.draft ? 1 : 0 };
  return <div className="frame">
    <aside className="side"><strong className="name">JobPilot</strong>
      <nav aria-label="Places">{PLACES.map((p) => <button key={p.id} aria-current={place === p.id ? 'page' : undefined} onClick={() => setPlace(p.id)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d={p.icon} /></svg><span>{p.name}</span>{!!count[p.id] && <i>{count[p.id]}<span className="hidden">{p.id === 'applied' ? ' need you' : ''}</span></i>}</button>)}</nav>
      <div className="now">{state.scanning ? <p>Looking for jobs. You can keep going.</p> : working.length ? <p title="Job sites are read slowly on purpose">Working: {working.map((p) => `${p.count} ${WORK[p.kind]![p.count === 1 ? 0 : 1]}`).join(', ')}</p> : state.lastScan && <p>Looked for jobs {ago(state.lastScan.at)}</p>}
        <button className="text" disabled={state.scanning} onClick={scan}>{state.scanning ? 'Looking…' : 'Look now'}</button><button className="text" onClick={() => setKeys(true)}>Keys <kbd>?</kbd></button></div></aside>
    <main>
      {offline && <p className="problem" role="alert"><b>{offline}</b></p>}
      {place === 'jobs' && !!problems.length && <div className="problem" role="alert"><ul>{problems.map((e) => <li key={e}>{e}</li>)}</ul><button className="text" onClick={() => setSeenProblem(state.lastScan!.at)}>OK</button></div>}
      {place === 'jobs' && <Jobs jobs={jobs} ui={ui.current} act={act} scanning={state.scanning} name={state.profile.contact.name} />}
      {place === 'applied' && <Applied act={act} version={state.version} />}
      {place === 'me' && <Me state={state} profile={profile} settings={settings} answers={answers} act={act} saved={saved} scan={scan} />}
    </main>
    {message}
    {keys && <div className="veil" onClick={() => setKeys(false)}><div className="keys" role="dialog" aria-modal="true" aria-label="Keys" onClick={(e) => e.stopPropagation()}><h2>Keys</h2><dl>{KEYS.map(([k, l]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{l}</dd></div>)}</dl><button autoFocus onClick={() => setKeys(false)}>Close</button></div></div>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
