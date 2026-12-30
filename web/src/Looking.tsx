import { useState } from 'react';
import type { Settings } from './api.ts';
import type { Doc } from './saving.ts';
import { Chips, Field, Tags } from './pieces.tsx';
import type { BoardRef } from '../../src/core/types.ts';

const y = new Date().getFullYear();
export const TERMS = [`Winter ${y + 1}`, `Summer ${y + 1}`, `Fall ${y + 1}`], PLACES = ['GTA', 'Ontario', 'Canada'];
const LENGTHS: { value: string; label: string; lengths: number[] }[] = [{ value: '4', label: 'Up to 4 months', lengths: [4] }, { value: '8', label: 'Up to 8 months', lengths: [4, 8] }, { value: '12', label: 'Up to 12 months', lengths: [4, 8, 12] }, { value: 'any', label: 'Any length', lengths: [] }];
const boardFrom = (link: string): BoardRef | null => {
  const m = /(greenhouse|lever|ashbyhq)\.(?:io|co|com)\/(?:v1\/boards\/)?([\w.%-]+)/.exec(link);
  return m ? { provider: m[1] === 'ashbyhq' ? 'ashby' : m[1] as 'greenhouse' | 'lever', board: decodeURIComponent(m[2]!) } : null;
};
type P = { doc: Doc<Settings | undefined> };
const use = ({ doc }: P) => { const s = doc.value!, q = s.search; return { s, q, set: (o: Partial<Settings['search']>) => doc.set({ ...s, search: { ...q, ...o } } as Settings, 'Changed what you’re looking for'), all: (o: Partial<Settings>) => doc.set({ ...s, ...o } as Settings, 'Changed what you’re looking for') }; };

export function When(p: P) { const { q, set } = use(p); return <Chips label="When do you want to start?" options={[...new Set([...TERMS, ...q.terms])].map((t) => ({ value: t, label: t }))} value={q.terms} onChange={(terms) => set({ terms })} />; }
export function Where(p: P) { const { q, set } = use(p); return <Tags label="Where?" hint="A city, a province, a country, or an area like GTA." value={q.places} onChange={(places) => set({ places })} suggest={PLACES} />; }
export function HowLong(p: P) {
  const { q, set } = use(p), now = LENGTHS.find((l) => l.lengths.join() === [...q.lengths].sort((a, b) => a - b).join())?.value;
  return <><Chips label="How long can you work?" options={LENGTHS} value={now ? [now] : []} onChange={(v) => { const l = LENGTHS.find((x) => x.value === v.at(-1)); set({ lengths: l ? l.lengths : [] }); }} /><p className="soft">Jobs that don’t say how long are kept and marked.</p></>;
}
export function More(p: P & { autostart: boolean | null; setAutostart: (on: boolean) => void }) {
  const { s, q, set, all } = use(p), [link, setLink] = useState(''), [bad, setBad] = useState('');
  const add = () => { const b = boardFrom(link); if (!b) { setBad('That isn’t a Greenhouse, Lever or Ashby link. Open one of the company’s jobs and copy its address.'); return; } set({ boards: [...q.boards.filter((x) => x.board !== b.board), b] }); setLink(''); setBad(''); };
  const levels = [[85, 'Only the very best matches'], [70, 'Good matches'], [45, 'Okay matches too']] as const, near = levels.reduce((a, l) => Math.abs(l[0] - s.autoTailorScore) < Math.abs(a[0] - s.autoTailorScore) ? l : a);
  return <details className="morechoices"><summary>More choices</summary>
    <Chips label="Kind of job" options={[{ value: 'internship' as const, label: 'Internships and co-ops' }, { value: 'full_time' as const, label: 'Full time and new grad' }]} value={q.kinds.filter((k) => k !== 'unknown')} onChange={(kinds) => set({ kinds })} />
    <Chips label="Field, or leave empty for all" options={['Software', 'AI/ML/Data', 'Hardware', 'Product', 'Quant', 'IT and security', 'Design'].map((x) => ({ value: x, label: x }))} value={q.categories} onChange={(categories) => set({ categories })} />
    <Chips label="What you’re studying for" options={["Associate's", "Bachelor's", "Master's", 'PhD'].map((x) => ({ value: x, label: x }))} value={q.degrees} onChange={(degrees) => set({ degrees })} />
    <Field label="Include remote jobs in this country" placeholder="For example, Canada" value={q.remoteCountry ?? ''} onSave={(v) => set({ remoteCountry: v || null })} />
    <Tags label="Only titles with one of these words" value={q.titleKeywords} onChange={(titleKeywords) => set({ titleKeywords })} />
    <Tags label="Hide titles with these words" value={q.excludeTitleWords} onChange={(excludeTitleWords) => set({ excludeTitleWords })} suggest={['PhD', 'Senior', 'Sales']} />
    <Tags label="Hide these companies" value={q.excludeCompanies} onChange={(excludeCompanies) => set({ excludeCompanies })} />
    <div className="field"><span className="label">Follow a company</span><small>Paste the address of its job page on Greenhouse, Lever or Ashby. Every opening is checked.</small><form className="remind" onSubmit={(e) => { e.preventDefault(); add(); }}><input aria-label="Company job page address" placeholder="https://jobs.lever.co/company" value={link} onChange={(e) => setLink(e.target.value)} /><button>Follow</button></form>{bad && <p role="alert">{bad}</p>}
      <div className="chips">{q.boards.map((b) => <span className="tag" key={b.provider + b.board}>{b.board}<button type="button" aria-label={`Stop following ${b.board}`} onClick={() => set({ boards: q.boards.filter((x) => x.provider !== b.provider || x.board !== b.board) })}>×</button></span>)}</div></div>
    <label className="field"><span className="label">Make resumes by itself for</span><select value={s.dailyTailorLimit ? near[0] : 0} onChange={(e) => { const v = Number(e.target.value); all(v ? { autoTailorScore: v, dailyTailorLimit: s.dailyTailorLimit || 15 } : { dailyTailorLimit: 0 }); }}>{levels.map(([v, l]) => <option key={v} value={v}>{l}</option>)}<option value={0}>Nothing, I’ll ask for each one</option></select></label>
    {!!s.dailyTailorLimit && <label className="field"><span className="label">At most this many a day</span><select value={s.dailyTailorLimit} onChange={(e) => all({ dailyTailorLimit: Number(e.target.value) })}>{[...new Set([5, 10, 15, 25, 50, s.dailyTailorLimit])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select><small>Each one uses some of your Claude plan.</small></label>}
    {p.autostart !== null && <label className="tick"><input type="checkbox" checked={p.autostart} onChange={(e) => p.setAutostart(e.target.checked)} />Start JobPilot when I log in</label>}
  </details>;
}
