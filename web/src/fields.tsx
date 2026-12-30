import { useId, useState, type InputHTMLAttributes } from 'react';

export function Text({ label, onText, ...p }: { label: string; onText: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'>) {
  return <label>{label}<input {...p} onChange={(e) => onText(e.target.value)} /></label>;
}
/** A list typed as tags: Enter or comma adds one. */
export function Tags({ label, hint, value, onChange, suggest = [] }: { label: string; hint?: string; value: string[]; onChange: (v: string[]) => void; suggest?: string[] }) {
  const [text, setText] = useState(''), id = useId();
  const add = (t: string) => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setText(''); };
  const more = suggest.filter((s) => !value.includes(s));
  return <div className="field"><label htmlFor={id}>{label}</label>{hint && <small className="muted">{hint}</small>}
    <div className="tags">{value.map((v) => <span key={v} className="tag">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}>×</button></span>)}
      <input id={id} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => add(text)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } }} /></div>
    {!!more.length && <div className="suggest">{more.map((s) => <button type="button" key={s} onClick={() => add(s)}>+ {s}</button>)}</div>}</div>;
}
