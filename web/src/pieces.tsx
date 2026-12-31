import { useId, useState, type ReactNode } from 'react';
import type { JobRow } from './api.ts';
import { level, type Level } from './list.ts';

const TILES = ['#7a3b1d', '#1f5c57', '#6b2447', '#2d4a86', '#5b5a1c', '#4a3a78', '#8a2f2f', '#2c5e36'];
/** A company's logo, or a tile with its first letter. The same company always gets the same color. */
export function Logo({ company, src, size }: { company: string; src: string | null; size: number }) {
  const [broken, setBroken] = useState(false), style = { width: size, height: size, borderRadius: size * 0.2 };
  if (src && !broken) return <span className="logo" style={{ ...style, padding: size * 0.09 }}><img src={src} alt="" onError={() => setBroken(true)} /></span>;
  const hue = TILES[[...company].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % TILES.length];
  return <span className="logo tile" aria-hidden="true" style={{ ...style, background: hue, fontSize: size * 0.5 }}>{(/[\p{L}\p{N}]/u.exec(company)?.[0] ?? '?').toUpperCase()}</span>;
}

const WORDS: Record<Level, string> = { good: 'Good match', ok: 'Okay match', weak: 'Weak match' };
export const matchWords = (j: { score: number | null; estimate: number | null }) => j.score !== null ? WORDS[level(j.score)] : j.estimate !== null ? `Guess: ${WORDS[level(j.estimate)].toLowerCase()}` : 'Not rated yet';
/** In words, with solid bars for a real rating and outlined ones for a guess from the title. */
export function Match({ job, words = true }: { job: { score: number | null; estimate: number | null }; words?: boolean }) {
  const n = job.score ?? job.estimate, bars = n === null ? 0 : { good: 3, ok: 2, weak: 1 }[level(n)], text = matchWords(job);
  return <span className={`match ${job.score === null ? 'guess' : level(job.score)}`} title={job.score === null && n !== null ? 'Only the title was read so far' : undefined}>
    <svg viewBox="0 0 16 12" aria-hidden="true">{[0, 1, 2].map((i) => <rect key={i} x={i * 6 + 0.5} y={8.5 - i * 4} width="3" height={3 + i * 4} className={i < bars ? 'on' : ''} />)}</svg><span className={words ? '' : 'hidden'}>{text}</span></span>;
}
export const WORK = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On site' } as const;
export const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
/** Job lists give a bare date, stored as midnight in London. Shown as is, it would be a day early in Canada. */
export const posted = (t: number) => t % 86_400_000 ? day(t) : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const length = (j: Pick<JobRow, 'lengths' | 'kind'>) => j.lengths.length ? `${j.lengths.join(' or ')} months` : j.kind === 'full_time' ? 'Full time' : null;
export const place = (j: Pick<JobRow, 'locations'>) => (j.locations[0] ?? 'Place not stated').replace(/, (Canada|United States|USA)$/, '');

export function Special({ title, children }: { title: string; children: ReactNode }) { return <div className="special"><h1>{title}</h1>{children}</div>; }
export const Bar = ({ label }: { label: string }) => <p className="bar" role="progressbar" aria-label={label}><i /></p>;

export function Chips<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return <div className="field" role="group" aria-label={label}><span className="label">{label}</span><div className="chips">{options.map((o) => { const on = value.includes(o.value); return <button type="button" key={o.value} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}>{o.label}</button>; })}</div></div>;
}
export function Field({ label, value, onSave, ...p }: { label: string; value: string; onSave: (v: string) => void; type?: string; placeholder?: string }) {
  // The parent saves each change. The text being typed stays as typed until the user leaves the box.
  const [typing, setTyping] = useState<string | null>(null);
  return <label className="field"><span className="label">{label}</span><input type={p.type} placeholder={p.placeholder} value={typing ?? value} onFocus={() => setTyping(value)} onBlur={() => setTyping(null)} onChange={(e) => { setTyping(e.target.value); onSave(e.target.value); }} /></label>;
}
/** A list typed as tags: Enter or a comma adds one. */
export function Tags({ label, hint, value, onChange, suggest = [] }: { label: string; hint?: string; value: string[]; onChange: (v: string[]) => void; suggest?: string[] }) {
  const [text, setText] = useState(''), id = useId(), more = suggest.filter((s) => !value.includes(s));
  const add = (t: string) => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setText(''); };
  return <div className="field"><label className="label" htmlFor={id}>{label}</label>{hint && <small>{hint}</small>}
    <div className="tags">{value.map((v) => <span key={v} className="tag">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}>×</button></span>)}
      <input id={id} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => add(text)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } }} /></div>
    {!!more.length && <div className="chips">{more.map((s) => <button type="button" key={s} onClick={() => add(s)}>{s}</button>)}</div>}</div>;
}
