import { useState } from 'react';
import type { Profile } from './api.ts';

type Entry = Profile['experience'][number];
type Set = (p: Profile, label: string) => void;
const swap = <T,>(a: T[], i: number, v: T | null) => v === null ? a.filter((_, n) => n !== i) : a.map((x, n) => n === i ? v : x);
/** The next free name of its kind. Facts keep their names for good, so older resumes still trace back to them. */
export const freeId = (p: Profile, kind: string): string => { const used = new Set([...JSON.stringify(p).matchAll(/"id":"([a-z]+\d+)"/g)].map((m) => m[1])); let n = 1; while (used.has(kind + n)) n++; return kind + n; };
/** Split on commas, but not inside brackets: "Python (pandas, NumPy), SQL" is two skills. */
export const splitList = (s: string): string[] => s.split(/,(?![^()]*\))/).map((x) => x.trim()).filter(Boolean);

/** A line of text that turns into a box when clicked. Enter or leaving it saves, Escape puts it back. */
function Line({ value, onSave, empty, label, long, className = '', flag, start = false, end }: { value: string; onSave: (v: string) => void; empty: string; label: string; long?: boolean; className?: string; flag?: boolean; start?: boolean; end?: () => void }) {
  const [text, setText] = useState<string | null>(start ? value : null);
  const stop = (save: boolean) => { if (text === null) return; const v = text.trim(); setText(null); if (save && v !== value) onSave(v); end?.(); };
  if (text === null) return <button type="button" className={`line ${className} ${value ? '' : 'blank'} ${flag ? 'flag' : ''}`} aria-label={`${label}: ${value || `${empty} (empty)`}. Edit`} onClick={() => setText(value)}>{value || empty}</button>;
  const p = { className: `line ${className}`, 'aria-label': label, value: text, autoFocus: true, onBlur: () => stop(true), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); stop(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(false); } } };
  return long ? <textarea {...p} rows={Math.max(1, Math.ceil(text.length / 80))} onChange={(e) => setText(e.target.value)} /> : <input {...p} onChange={(e) => setText(e.target.value)} />;
}
function AddLine({ label, onAdd }: { label: string; onAdd: (v: string) => void }) {
  const [on, setOn] = useState(false);
  return on ? <Line start long value="" empty="" label={label} onSave={onAdd} end={() => setOn(false)} /> : <button type="button" className="text plus" onClick={() => setOn(true)}>{label}</button>;
}
const Cut = ({ label, onClick }: { label: string; onClick: () => void }) => <button type="button" className="cut" aria-label={`Remove ${label}`} title="Remove" onClick={onClick}>×</button>;

export function Resume({ value: p, set, flagged = [] }: { value: Profile; set: Set; flagged?: string[] }) {
  const odd = new Set(flagged), c = p.contact, contact = (o: Partial<typeof c>) => set({ ...p, contact: { ...c, ...o } }, 'Changed your contact details');
  const entries = (key: 'projects' | 'experience', title: string, thing: string) => <section><h3>{title}</h3>{p[key].map((e, i) => {
    const up = (o: Partial<Entry> | null, label = `Changed ${e.title || thing}`) => set({ ...p, [key]: swap(p[key], i, o && { ...e, ...o }) }, label);
    return <div className="entry" key={e.id || i}><div className="between"><Line className="strong" value={e.title} empty={key === 'projects' ? 'Project name' : 'Job title'} label={key === 'projects' ? 'Project name' : 'Job title'} flag={odd.has(e.title)} onSave={(v) => up({ title: v })} /><span className="when"><Line value={e.dates} empty="Dates" label="Dates" onSave={(dates) => up({ dates })} /><Cut label={e.title || thing} onClick={() => up(null, `Removed ${e.title || thing}`)} /></span></div>
      <div className="soft">{(e.org || key === 'experience') && <Line value={e.org} empty="Employer" label={key === 'projects' ? 'Organization' : 'Employer'} flag={odd.has(e.org)} onSave={(org) => up({ org })} />}{(e.note || key === 'projects') && <Line value={e.note} empty="Tools used" label="Tools used" flag={odd.has(e.note)} onSave={(note) => up({ note })} />}</div>
      <ul>{e.bullets.map((b, n) => <li key={b.id || n}><Line long value={b.text} empty="" label={`${e.title}, line ${n + 1}`} flag={odd.has(b.text)} onSave={(text) => up({ bullets: swap(e.bullets, n, text ? { ...b, text } : null) }, text ? 'Changed a line' : 'Removed a line')} /><Cut label={`line ${n + 1} of ${e.title}`} onClick={() => up({ bullets: swap(e.bullets, n, null) }, 'Removed a line')} /></li>)}</ul>
      <AddLine label="Add a line" onAdd={(text) => text && up({ bullets: [...e.bullets, { id: freeId(p, 'f'), text }] }, 'Added a line')} /></div>; })}
    <button type="button" className="text plus" onClick={() => set({ ...p, [key]: [...p[key], { id: freeId(p, key === 'projects' ? 'p' : 'e'), title: '', org: '', dates: '', note: '', bullets: [] }] }, `Added ${thing}`)}>Add {thing}</button></section>;
  return <div className="resume">
    <div className="top"><Line className="big" value={c.name} empty="Your name" label="Name" onSave={(name) => name && contact({ name })} /><div><Line value={c.location} empty="City" label="City" onSave={(location) => contact({ location })} /><Line value={c.phone} empty="Phone" label="Phone" onSave={(phone) => contact({ phone })} /><Line value={c.email} empty="Email" label="Email" onSave={(email) => contact({ email })} /><Line value={c.links.join(', ')} empty="Links" label="Links, with commas between" onSave={(v) => contact({ links: splitList(v) })} /></div></div>
    <section><h3>Summary</h3><Line long value={p.summary} empty="Add a sentence or two about you, or leave this out" label="Summary" flag={odd.has(p.summary)} onSave={(summary) => set({ ...p, summary }, 'Changed your summary')} /></section>
    <section><h3>Education</h3>{p.education.map((e, i) => { const up = (o: Partial<typeof e> | null, label = 'Changed your education') => set({ ...p, education: swap(p.education, i, o && { ...e, ...o }) }, label);
      return <div className="entry" key={e.id || i}><div className="between"><Line className="strong" value={e.degree} empty="Degree" label="Degree" flag={odd.has(e.degree)} onSave={(degree) => up({ degree })} /><span className="when"><Line value={e.dates} empty="Dates" label="Dates" onSave={(dates) => up({ dates })} /><Cut label={e.school || 'school'} onClick={() => up(null, `Removed ${e.school || 'a school'}`)} /></span></div><div className="soft"><Line value={e.school} empty="School" label="School" flag={odd.has(e.school)} onSave={(school) => up({ school })} /></div>
        <ul>{e.details.map((x, n) => <li key={n}><Line long value={x} empty="" label={`${e.school}, line ${n + 1}`} flag={odd.has(x)} onSave={(v) => up({ details: swap(e.details, n, v || null) })} /><Cut label={`line ${n + 1} of ${e.school}`} onClick={() => up({ details: swap(e.details, n, null) }, 'Removed a line')} /></li>)}</ul><AddLine label="Add coursework, an award or a GPA" onAdd={(x) => x && up({ details: [...e.details, x] })} /></div>; })}
      <button type="button" className="text plus" onClick={() => set({ ...p, education: [...p.education, { id: freeId(p, 'd'), degree: '', school: '', dates: '', details: [] }] }, 'Added a school')}>Add a school</button></section>
    {entries('projects', 'Projects', 'a project')}{entries('experience', 'Experience', 'a job')}
    <section><h3>Skills</h3>{p.skills.map((g, i) => <div className="skills" key={i}><Line className="strong" value={g.group} empty="Group" label="Skill group" onSave={(group) => set({ ...p, skills: swap(p.skills, i, { ...g, group }) }, 'Changed your skills')} /><Line long value={g.items.join(', ')} empty="Skills, with commas between" label={`${g.group || 'Skills'}, with commas between`} onSave={(v) => set({ ...p, skills: swap(p.skills, i, { ...g, items: splitList(v) }) }, 'Changed your skills')} /><Cut label={g.group || 'group'} onClick={() => set({ ...p, skills: swap(p.skills, i, null) }, `Removed ${g.group || 'a skill group'}`)} /></div>)}
      <button type="button" className="text plus" onClick={() => set({ ...p, skills: [...p.skills, { group: '', items: [] }] }, 'Added a skill group')}>Add a group of skills</button></section>
  </div>;
}
