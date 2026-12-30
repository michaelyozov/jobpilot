import { useState } from 'react';
import { send, type Profile } from './api.ts';
import { Tags, Text } from './fields.tsx';

type Entry = Profile['experience'][number];
const swap = <T,>(a: T[], i: number, v: T | null) => v === null ? a.filter((_, n) => n !== i) : a.map((x, n) => n === i ? v : x);

export function ProfilePage({ saved, onSaved }: { saved: Profile | null; onSaved: () => Promise<void> }) {
  const [p, setP] = useState(saved), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [flags, setFlags] = useState<string[]>([]);
  const load = async (f?: File) => {
    if (!f) return; setBusy(true); setMsg('');
    try { const r = await send<{ profile: Profile; unverified: string[] }>('POST', '/import', f); setP(r.profile); setFlags(r.unverified); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const upload = <label className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]); }}>
    <b>{busy ? 'Reading your resume…' : p ? 'Replace from a resume file' : 'Choose your resume, or drop it here'}</b><span className="muted">PDF, Word or text. Its text is sent to Claude to organize it.</span>
    <input type="file" accept=".pdf,.docx,.txt,.md" disabled={busy} onChange={(e) => { load(e.target.files?.[0]); e.target.value = ''; }} /></label>;
  if (!p) return <div className="page"><h1>Start with your resume</h1><p>JobPilot finds matching jobs and adapts your resume to each one, using only facts you confirm. You review and submit every application.</p>{upload}{msg && <p className="notice bad" role="alert">{msg}</p>}</div>;

  const c = p.contact, contact = (o: Partial<typeof c>) => setP({ ...p, contact: { ...c, ...o } });
  const entries = (key: 'experience' | 'projects', title: string, org: string) => <div className="card"><h2>{title}</h2>
    {p[key].map((e, i) => { const up = (o: Partial<Entry> | null) => setP({ ...p, [key]: swap(p[key], i, o && { ...e, ...o }) });
      return <fieldset key={e.id || i} className="entry"><div className="cols"><Text label={key === 'projects' ? 'Project name' : 'Job title'} value={e.title} onText={(v) => up({ title: v })} /><Text label={org} value={e.org} onText={(v) => up({ org: v })} />
        <Text label="Dates" value={e.dates} onText={(v) => up({ dates: v })} /><Text label="Details line" value={e.note} onText={(v) => up({ note: v })} /></div>
        <span className="label">What you did</span>{e.bullets.map((b, n) => <div className="inline" key={b.id || `new${n}`}><textarea aria-label={`${e.title} point ${n + 1}`} rows={2} value={b.text} onChange={(x) => up({ bullets: swap(e.bullets, n, { ...b, text: x.target.value }) })} /><button type="button" aria-label={`Remove point ${n + 1}`} onClick={() => up({ bullets: swap(e.bullets, n, null) })}>×</button></div>)}
        <button type="button" onClick={() => up({ bullets: [...e.bullets, { id: '', text: '' }] })}>Add a point</button> <button type="button" onClick={() => up(null)}>Remove {key === 'projects' ? 'project' : 'job'}</button></fieldset>; })}
    <button type="button" onClick={() => setP({ ...p, [key]: [...p[key], { id: '', title: '', org: '', dates: '', note: '', bullets: [{ id: '', text: '' }] }] })}>Add {key === 'projects' ? 'a project' : 'a job'}</button></div>;
  return <form className="page" onSubmit={async (e) => { e.preventDefault(); try { setP(await send<Profile>('PUT', '/profile', p)); setFlags([]); setMsg('Saved'); await onSaved(); } catch (x) { setMsg((x as Error).message); } }}>
    <h1>{saved ? 'Your profile' : 'Check that everything is right'}</h1><p>Tailored resumes can only use what's here. Add projects, coursework and results that your one-page resume leaves out: more true detail means better tailoring.</p>
    {!!flags.length && <div className="notice"><b>Check these against your original. They weren't found word for word:</b><ul>{flags.map((f) => <li key={f}>{f}</li>)}</ul></div>}
    <div className="card"><h2>Contact</h2><div className="cols"><Text label="Name" required value={c.name} onText={(name) => contact({ name })} /><Text label="Email" type="email" value={c.email} onText={(email) => contact({ email })} />
      <Text label="Phone" value={c.phone} onText={(phone) => contact({ phone })} /><Text label="Location" value={c.location} onText={(location) => contact({ location })} /></div><Tags label="Links" value={c.links} onChange={(links) => contact({ links })} />
      <label>Summary<textarea rows={3} value={p.summary} onChange={(e) => setP({ ...p, summary: e.target.value })} /></label></div>
    <div className="card"><h2>Education</h2>{p.education.map((e, i) => { const up = (o: Partial<typeof e> | null) => setP({ ...p, education: swap(p.education, i, o && { ...e, ...o }) });
      return <fieldset className="entry" key={e.id || i}><div className="cols"><Text label="Degree" value={e.degree} onText={(degree) => up({ degree })} /><Text label="School" value={e.school} onText={(school) => up({ school })} /><Text label="Dates" value={e.dates} onText={(dates) => up({ dates })} /></div>
        <Tags label="Coursework, awards or GPA" value={e.details} onChange={(details) => up({ details })} /><button type="button" onClick={() => up(null)}>Remove school</button></fieldset>; })}
      <button type="button" onClick={() => setP({ ...p, education: [...p.education, { id: '', degree: '', school: '', dates: '', details: [] }] })}>Add a school</button></div>
    <div className="card"><h2>Skills</h2>{p.skills.map((g, i) => <fieldset className="entry" key={i}><Text label="Group" value={g.group} onText={(group) => setP({ ...p, skills: swap(p.skills, i, { ...g, group }) })} /><Tags label="Skills" value={g.items} onChange={(items) => setP({ ...p, skills: swap(p.skills, i, { ...g, items }) })} /></fieldset>)}
      <button type="button" onClick={() => setP({ ...p, skills: [...p.skills, { group: '', items: [] }] })}>Add a group</button></div>
    {entries('projects', 'Projects', 'Organization (optional)')}{entries('experience', 'Experience', 'Employer')}
    <div className="save"><button className="primary" disabled={busy}>{saved ? 'Save' : 'This is correct, continue'}</button><span role="status">{msg}</span></div>{upload}
  </form>;
}
