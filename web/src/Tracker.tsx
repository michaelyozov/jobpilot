import { useCallback, useEffect, useState } from 'react';
import { get, send, type Application, type Tracked } from './api.ts';
import { Text } from './fields.tsx';
import type { Stage } from '../../src/core/tracker.ts';

const STAGE: Record<Stage, string> = { applied: 'Applied', assessment: 'Assessment', interview: 'Interview', offer: 'Offer', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function Tracker({ onChange }: { onChange: () => Promise<void> }) {
  const [d, setD] = useState<Tracked>(), [error, setError] = useState(''), [adding, setAdding] = useState(false), [form, setForm] = useState({ company: '', title: '', url: '' });
  const load = useCallback(() => get<Tracked>('/applications').then(setD, (e) => setError(e.message)), []);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  const act = async (method: string, path: string, data?: unknown) => { setError(''); try { await send(method, path, data); await load(); await onChange(); return true; } catch (e) { setError((e as Error).message); return false; } };
  if (!d) return <p className="center">{error || 'Loading…'}</p>;
  const due = d.reminders.filter((r) => r.dueAt <= Date.now());
  return <div className="page wide"><div className="title"><h1>Applications</h1><button onClick={() => setAdding(!adding)}>Add one yourself</button></div>
    {error && <p className="notice bad" role="alert">{error}</p>}
    {adding && <form className="card" onSubmit={async (e) => { e.preventDefault(); if (await act('POST', '/applications', form)) { setForm({ company: '', title: '', url: '' }); setAdding(false); } }}><div className="cols">
      <Text label="Company" required value={form.company} onText={(company) => setForm({ ...form, company })} /><Text label="Job title" required value={form.title} onText={(title) => setForm({ ...form, title })} /><Text label="Link (optional)" type="url" value={form.url} onText={(url) => setForm({ ...form, url })} /></div><button className="primary">Add application</button></form>}
    {!!d.suggestions.length && <div className="card"><h2>Updates found in your email</h2>{d.suggestions.map((s) => <div className="item" key={s.id}><div><b>{s.company}, {s.title}</b><p>{s.summary}</p><small className="muted">{day(s.at)} · {s.sender} · {s.subject}{!s.sureOfJob && ' · You applied to several jobs here, so check that this is the right one.'}</small></div>
      <div className="actions"><button className="primary" onClick={() => act('POST', `/suggestions/${s.id}`, { accept: true })}>Move to {STAGE[s.stage]}</button><button onClick={() => act('POST', `/suggestions/${s.id}`, { accept: false })}>Dismiss</button></div></div>)}</div>}
    {!!due.length && <div className="card"><h2>Due now</h2>{due.map((r) => <div className="item" key={r.id}><div><b>{r.company}, {r.title}</b><p>{r.text}</p></div><button onClick={() => act('POST', `/reminders/${r.id}/done`)}>Done</button></div>)}</div>}
    {!d.applications.length && <p className="muted">When you choose “I applied” on a job, it appears here with a follow-up reminder.</p>}
    {(Object.keys(STAGE) as Stage[]).map((s) => { const apps = d.applications.filter((a) => a.stage === s); return !!apps.length && <section key={s}><h2>{STAGE[s]} ({apps.length})</h2>{apps.map((a) => <Card key={a.jobId} a={a} next={d.reminders.filter((r) => r.jobId === a.jobId)} act={act} />)}</section>; })}
  </div>;
}

function Card({ a, next, act }: { a: Application; next: Tracked['reminders']; act: (m: string, p: string, d?: unknown) => Promise<boolean> }) {
  const [notes, setNotes] = useState(a.notes), [text, setText] = useState(''), [date, setDate] = useState('');
  return <details className="card app"><summary><span><b>{a.title}</b> <span className="muted">{a.company} · applied {day(a.appliedAt)}{next[0] && ` · reminder ${day(next[0].dueAt)}`}</span></span></summary>
    <div className="cols"><label>Stage<select value={a.stage} onChange={(e) => act('PUT', `/applications/${a.jobId}`, { stage: e.target.value })}>{Object.entries(STAGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <div><span className="label">History</span><ul>{a.history.map((h, i) => <li key={i}>{STAGE[h.stage]}, {day(h.at)}{h.source === 'email' && ' (from email)'}</li>)}</ul></div></div>
    <label>Notes<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== a.notes && act('PUT', `/applications/${a.jobId}`, { notes })} /></label>
    {next.map((r) => <div className="item" key={r.id}><span>{day(r.dueAt)}: {r.text}</span><button onClick={() => act('POST', `/reminders/${r.id}/done`)}>Done</button></div>)}
    <form className="inline" onSubmit={async (e) => { e.preventDefault(); if (await act('POST', `/applications/${a.jobId}/reminders`, { text, dueAt: new Date(`${date}T09:00`).getTime() })) { setText(''); setDate(''); } }}><Text label="New reminder" required value={text} onText={setText} /><Text label="Date" type="date" required value={date} onText={setDate} /><button>Add</button></form>
    {a.url && <a href={a.url} target="_blank" rel="noreferrer">Open posting</a>}</details>;
}
