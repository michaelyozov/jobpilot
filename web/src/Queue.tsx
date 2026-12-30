import { useEffect, useMemo, useState } from 'react';
import { get, pdf, send, type JobFull, type JobRow } from './api.ts';
import type { JobStatus } from '../../src/core/types.ts';

const STATUS: Record<JobStatus, string> = { discovered: 'Reading description', described: 'Scoring', scored: 'Scored', tailored: 'Resume ready', ready: 'Ready', filling: 'Filling form', applied: 'Applied',
  filtered: 'Filtered out', needs_description: 'Needs description', closed: 'Closed', skipped: 'Skipped', failed: 'Problem' };
const VIEWS: [string, (j: JobRow) => boolean][] = [
  ['All open', (j) => !['applied', 'filtered', 'closed', 'skipped'].includes(j.status)], ['Resume ready', (j) => j.status === 'tailored'],
  ['Needs you', (j) => j.status === 'needs_description' || j.status === 'failed'], ['Skipped or closed', (j) => j.status === 'skipped' || j.status === 'closed']];

const Score = ({ n, guess }: { n: number | null; guess?: number | null }) => n === null && guess != null ? <span className="score low" title="Estimate from the title only" aria-label={`Estimated match ${guess} of 100`}>~{guess}</span> : <span className={`score ${n === null ? '' : n >= 75 ? 'high' : n >= 50 ? 'mid' : 'low'}`} aria-label={n === null ? 'Not scored' : `Match ${n} of 100`}>{n ?? '–'}</span>;

export function Queue({ jobs, onChange }: { jobs: JobRow[]; onChange: () => Promise<void> }) {
  const [view, setView] = useState(0), [text, setText] = useState(''), [id, setId] = useState<number>();
  const rows = useMemo(() => jobs.filter(VIEWS[view]![1]).filter((j) => `${j.company} ${j.title}`.toLowerCase().includes(text.toLowerCase())), [jobs, view, text]);
  const current = rows.find((j) => j.id === id) ?? rows[0];
  return <div className="split">
    <section className="list" aria-label="Jobs">
      <div className="filters">
        <input type="search" placeholder="Search company or title" aria-label="Search company or title" value={text} onChange={(e) => setText(e.target.value)} />
        {<select aria-label="Show" value={view} onChange={(e) => setView(Number(e.target.value))}>{VIEWS.map(([l, f], i) => <option key={l} value={i}>{l} ({jobs.filter(f).length})</option>)}</select>}
      </div>
      {!rows.length && <p className="muted pad">No jobs here yet. Scan for jobs, or widen your search settings.</p>}
      <ul>{rows.map((j) => <li key={j.id}><button className="job" aria-current={current?.id === j.id} onClick={() => setId(j.id)}><Score n={j.score} guess={j.estimate} /><span><b>{j.title}</b><span>{j.company}</span><small className="muted">{STATUS[j.status]}{j.locations[0] && ` · ${j.locations[0]}`}{j.lengths?.length ? ` · ${j.lengths.join(' or ')} months` : j.kind === 'internship' ? ' · length not stated' : ''}{j.placeUnclear && ' · check the location'}</small></span></button></li>)}</ul>
    </section>
    {current && <Detail key={current.id} row={current} onChange={onChange} />}
  </div>;
}

function Detail({ row, onChange }: { row: JobRow; onChange: () => Promise<void> }) {
  const [job, setJob] = useState<JobFull>(), [url, setUrl] = useState(''), [paste, setPaste] = useState(''), [error, setError] = useState(''), [tick, setTick] = useState(0), [filling, setFilling] = useState(false);
  const waiting = !!job?.tailoring;
  useEffect(() => { let on = true; get<JobFull>(`/jobs/${row.id}`).then((j) => on && setJob(j), (e) => on && setError(e.message)); return () => { on = false; }; }, [row.id, row.status, row.score, tick]);
  useEffect(() => { if (!waiting) return; const t = setInterval(() => setTick((n) => n + 1), 3000); return () => clearInterval(t); }, [waiting]);
  const made = job?.resume?.at;
  useEffect(() => { if (!made) return; let u = '', on = true; pdf(row.id).then((b) => { if (on) setUrl(u = URL.createObjectURL(b)); }, (e) => setError(e.message)); return () => { on = false; if (u) URL.revokeObjectURL(u); }; }, [row.id, made]);
  if (!job) return <section className="detail">{error || 'Loading…'}</section>;
  const act = async (path: string, data?: unknown) => { setError(''); try { await send('POST', `/jobs/${job.id}/${path}`, data); await onChange(); setTick((n) => n + 1); } catch (e) { setError((e as Error).message); } };
  const r = job.resume, own = new Map(r && [...r.profile.projects, ...r.profile.experience].flatMap((e) => e.bullets.map((b) => [b.id, b.text] as const)));
  const fill = async () => { setFilling(true); await act('fill'); setFilling(false); };
  const fromClipboard = async () => { try { const text = await navigator.clipboard.readText(); await act('description', { text }); } catch { setError('Chrome could not read the clipboard. Paste into the box instead.'); } };
  const done = ['applied', 'skipped', 'closed'].includes(job.status);
  return <section className="detail" aria-label="Job details">
    <h1>{job.title}</h1><p className="muted">{job.company}{!!job.locations.length && ` · ${job.locations.join('; ')}`}</p>
    <div className="actions">
      {r && !done && <button className="primary" disabled={filling} onClick={fill}>{filling ? 'Filling the form…' : job.fill ? 'Fill the page showing now' : 'Fill application'}</button>}
      {job.url && <a className={`button ${r ? '' : 'primary'}`} href={job.url} target="_blank" rel="noreferrer">Open posting</a>}
      {url && <a className="button" href={url} download={`${r!.profile.contact.name.replace(/[^\p{L}\p{N}]+/gu, '_')}_Resume.pdf`}>Download resume</a>}
      {!done && job.description && <button disabled={waiting} onClick={() => act('tailor')}>{waiting ? 'Tailoring…' : r ? 'Tailor again' : 'Tailor resume'}</button>}
      {done ? <button onClick={() => act('status', { status: 'restore' })}>Move back to jobs</button> : <><button onClick={() => act('status', { status: 'applied' })}>I applied</button><button onClick={() => act('status', { status: 'skipped' })}>Skip</button></>}
    </div>
    {error && <p className="notice bad" role="alert">{error}</p>}
    {job.status === 'failed' && <p className="notice bad">{job.statusReason}</p>}
    {job.status === 'needs_description' && <form className="card" onSubmit={(e) => { e.preventDefault(); act('description', { text: paste }); }}><h2>This job needs its description</h2><p className="muted">{job.statusReason}</p>
      <ol><li>Choose “Open posting” above.</li><li>Select all and copy: ⌘A, then ⌘C.</li><li>Come back and choose “Add from clipboard”.</li></ol><p><button type="button" className="primary" onClick={fromClipboard}>Add from clipboard</button></p>
      <label>Or paste it here<textarea rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} required minLength={50} /></label><button>Save and score</button></form>}
    {job.fill && !done && <Filled job={job} act={() => act('status', { status: 'applied' })} />}
    {job.assessment && <div className="card"><h2><Score n={job.score} /> Match</h2><div className="cols"><div><h3>Why it fits</h3><ul>{job.assessment.reasons.map((x) => <li key={x}>{x}</li>)}</ul></div>
      <div><h3>Gaps to know about</h3>{job.assessment.gaps.length ? <ul>{job.assessment.gaps.map((x) => <li key={x}>{x}</li>)}</ul> : <p>None found.</p>}</div></div></div>}
    {r && <div className="card"><h2>Screening check</h2>
      <p>{r.screening.covered.length} of {r.screening.covered.length + r.screening.unused.length + r.screening.absent.length} keywords from this post are in your resume. {r.screening.readable ? 'Software can read all of its text.' : <b>Some text may not be readable by screening software. Check the PDF.</b>}</p>
      {([['In your resume', r.screening.covered], ['In your profile, not this resume', r.screening.unused], ['Not in your profile', r.screening.absent]] as const).map(([label, ks]) => !!ks.length && <div key={label}><h3>{label}</h3><p>{ks.map((k) => k.term + (k.required ? ' (required)' : '')).join(', ')}</p></div>)}
      {!!r.screening.absent.length && <p className="muted">If you have real experience with any of these, add it to your profile and tailor again.</p>}</div>}
    {r && <div className="card"><h2>Check your resume</h2><p className="notice"><b>Read every changed line.</b> The checker misses some made-up claims.</p>
      {!!r.reverted.length && <p className="notice">Some drafted wording wasn't supported by your profile, so your original wording was used.</p>}
      {r.trimmed > 0 && <p className="notice">{r.trimmed} lower-priority {r.trimmed === 1 ? 'line was' : 'lines were'} removed to fit one page.</p>}
      <table><thead><tr><th>Tailored</th><th>Your original</th></tr></thead><tbody>
        <tr><td>{r.draft.summary}</td><td>{r.profile.summary}</td></tr>
        {[...r.draft.projects, ...r.draft.experience].flatMap((e) => e.bullets.map((b, i) => { const o = b.sources.map((s) => own.get(s)).join(' '); return <tr key={e.id + i}><td>{b.text}</td><td>{o === b.text ? <span className="muted">Unchanged</span> : o}</td></tr>; }))}
      </tbody></table>{url && <iframe title="Resume preview" src={url} />}</div>}
    {job.description && <details className="card"><summary>Job description</summary><p className="pre">{job.description}</p></details>}
  </section>;
}

function Filled({ job, act }: { job: JobFull; act: () => Promise<void> }) {
  const f = job.fill!, todo = [...f.left].sort((a, b) => Number(b.required) - Number(a.required));
  return <div className="card"><h2>Application form</h2><p>{f.filled.length} fields filled in the Chrome window. Check them, answer what's left, then submit it there yourself. If the form has more pages, go to the next one and choose “Fill the page showing now”.</p>
    {!!todo.length && <><h3>Left for you</h3>{todo.map((x, i) => <Left key={x.label + i} x={x} />)}</>}
    <details><summary>What was filled</summary><ul>{f.filled.map((x, i) => <li key={i}>{x.label}: {x.value}</li>)}</ul></details>
    <p><button onClick={() => act()}>I submitted it</button></p></div>;
}
function Left({ x }: { x: NonNullable<JobFull['fill']>['left'][number] }) {
  const [text, setText] = useState(''), [msg, setMsg] = useState('');
  return <div className="left"><b>{x.label}{x.required && ' *'}</b> <span className="muted">{x.why}</span>
    {x.savable && <form className="inline" onSubmit={async (e) => { e.preventDefault(); try { await send('POST', '/answers/saved', { question: x.label, answer: text }); setMsg('Saved for next time'); } catch (z) { setMsg((z as Error).message); } }}><input aria-label={`Answer to reuse for ${x.label}`} placeholder="Save an answer to reuse" value={text} onChange={(e) => setText(e.target.value)} required /><button>Save</button><span role="status">{msg}</span></form>}</div>;
}
