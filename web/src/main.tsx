import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { get, send, type JobRow, type State } from './api.ts';
import { Queue } from './Queue.tsx';
import { ProfilePage } from './Profile.tsx';
import { SearchPage } from './Search.tsx';
import { Tracker } from './Tracker.tsx';
import { AnswersPage } from './Answers.tsx';
import { EmailPage } from './Email.tsx';

type Tab = 'queue' | 'applied' | 'search' | 'answers' | 'email' | 'profile';
const LABELS: Record<Tab, string> = { queue: 'Jobs', applied: 'Applications', search: 'Search settings', answers: 'Form answers', email: 'Email', profile: 'Your profile' };
const WORK: Record<string, string> = { estimate: 'list to rank', describe: 'descriptions to read', score: 'jobs to score', tailor: 'resumes to tailor' };

function App() {
  const [state, setState] = useState<State>(), [jobs, setJobs] = useState<JobRow[]>([]), [tab, setTab] = useState<Tab>('queue'), [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try { const [s, j] = await Promise.all([get<State>('/state'), get<JobRow[]>('/jobs')]); setState(s); setJobs(j); setError(''); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 4000); return () => clearInterval(t); }, [refresh]);
  if (!state) return <main className="center">{error || 'Loading…'}</main>;

  const setup = !state.profile ? 'profile' : !state.lastScan && !state.scanning ? 'search' : null;
  const shown: Tab = setup === 'profile' ? 'profile' : setup === 'search' && tab !== 'profile' ? 'search' : tab;
  const scan = async () => { try { await send('POST', '/scan'); setTab('queue'); await refresh(); } catch (e) { setError((e as Error).message); } };
  return <>
    <header><strong className="logo">JobPilot</strong>
      {setup ? <span className="muted">Setup: step {setup === 'profile' ? 1 : 2} of 2</span>
        : <nav>{(Object.keys(LABELS) as Tab[]).map((t) => <button key={t} aria-current={shown === t ? 'page' : undefined} onClick={() => setTab(t)}>{LABELS[t]}</button>)}</nav>}
      {!setup && <button className="primary push" disabled={state.scanning} onClick={scan}>{state.scanning ? 'Scanning…' : 'Scan for jobs'}</button>}
    </header>
    {error && <p className="notice bad" role="alert">{error}</p>}
    {!!state.pending.length && <p className="notice" role="status">Working: {state.pending.map((p) => `${p.count} ${WORK[p.kind] ?? p.kind}`).join(', ')}. Job sites are read slowly on purpose. You can keep using the app.</p>}
    {state.lastScan?.errors.map((e) => <p key={e} className="notice bad">A source could not be read. {e}</p>)}
    <main>
      {shown === 'profile' && <ProfilePage saved={state.profile} onSaved={refresh} />}
      {shown === 'search' && <SearchPage saved={state.settings} autostart={state.autostart} first={!!setup} onSaved={async () => { await refresh(); if (setup) await scan(); }} />}
      {shown === 'queue' && <Queue jobs={jobs} onChange={refresh} />}
      {shown === 'applied' && <Tracker onChange={refresh} />}
      {shown === 'answers' && <AnswersPage saved={state.answers} onSaved={refresh} />}
      {shown === 'email' && <EmailPage email={state.email} checking={state.checkingEmail} onChange={refresh} />}
    </main></>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
