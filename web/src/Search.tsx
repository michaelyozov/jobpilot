import { useState } from 'react';
import { send, type Settings } from './api.ts';
import { Tags, Text } from './fields.tsx';
import { WORK_LENGTHS } from '../../src/core/lengths.ts';
import type { BoardRef, JobKind } from '../../src/core/types.ts';

const y = new Date().getFullYear();
const boardFrom = (link: string): BoardRef | null => {
  const m = /(greenhouse|lever|ashbyhq)\.(?:io|co|com)\/(?:v1\/boards\/)?([\w.%-]+)/.exec(link);
  return m ? { provider: m[1] === 'ashbyhq' ? 'ashby' : m[1] as 'greenhouse' | 'lever', board: decodeURIComponent(m[2]!) } : null;
};
export function SearchPage({ saved, autostart, first, onSaved }: { saved: Settings; autostart: boolean | null; first: boolean; onSaved: () => Promise<void> }) {
  const [s, setS] = useState(saved), [link, setLink] = useState(''), [msg, setMsg] = useState('');
  const q = s.search, set = (o: Partial<Settings['search']>) => setS({ ...s, search: { ...q, ...o } });
  const kind = (k: JobKind, label: string) => <label className="check"><input type="checkbox" checked={q.kinds.includes(k)} onChange={(e) => set({ kinds: e.target.checked ? [...q.kinds, k] : q.kinds.filter((x) => x !== k) })} />{label}</label>;
  const addBoard = () => { const b = boardFrom(link); if (!b) return setMsg('Paste a Greenhouse, Lever or Ashby job page link.'); set({ boards: [...q.boards.filter((x) => x.board !== b.board), b] }); setLink(''); setMsg(''); };
  return <form className="page" onSubmit={async (e) => { e.preventDefault(); try { await send('PUT', '/settings', s); setMsg('Saved'); await onSaved(); } catch (x) { setMsg((x as Error).message); } }}>
    <h1>What are you looking for?</h1><p className="muted">Leave a box empty to accept anything.</p>
    <div className="card"><fieldset><legend>Job type</legend>{kind('internship', 'Internships and co-ops')}{kind('full_time', 'Full-time and new grad')}</fieldset>
      <Tags label="Start terms" value={q.terms} onChange={(terms) => set({ terms })} suggest={[`Winter ${y + 1}`, `Summer ${y + 1}`, `Fall ${y + 1}`]} />
      <fieldset><legend>Work term length</legend><small className="muted">Jobs that don't say are kept and marked.</small>{WORK_LENGTHS.map((n) => <label className="check" key={n}><input type="checkbox" checked={q.lengths.includes(n)} onChange={(e) => set({ lengths: e.target.checked ? [...q.lengths, n] : q.lengths.filter((x) => x !== n) })} />{n === 4 ? 'Up to 4 months' : `${n - 3} to ${n} months`}</label>)}</fieldset>
      <Tags label="Places" hint="Cities, provinces, countries, or regions such as GTA. Press Enter after each." value={q.places} onChange={(places) => set({ places })} />
      <Text label="Also include remote jobs in this country" placeholder="For example, Canada" value={q.remoteCountry ?? ''} onText={(v) => set({ remoteCountry: v || null })} /></div>
    <div className="card"><Tags label="Fields" value={q.categories} onChange={(categories) => set({ categories })} suggest={['Software', 'AI/ML/Data', 'Hardware', 'Product', 'Quant', 'IT and security', 'Design']} />
      <Tags label="Your degree level" value={q.degrees} onChange={(degrees) => set({ degrees })} suggest={["Associate's", "Bachelor's", "Master's", 'PhD']} />
      <Tags label="Title must include one of" value={q.titleKeywords} onChange={(titleKeywords) => set({ titleKeywords })} />
      <Tags label="Hide titles with" value={q.excludeTitleWords} onChange={(excludeTitleWords) => set({ excludeTitleWords })} suggest={['PhD', 'Senior', 'Sales']} />
      <Tags label="Hide companies" value={q.excludeCompanies} onChange={(excludeCompanies) => set({ excludeCompanies })} /></div>
    <div className="card"><h2>Follow companies</h2><p className="muted">Checks every opening on a company's Greenhouse, Lever or Ashby page. Works for any kind of job.</p>
      <div className="inline"><Text label="Company job page link" value={link} onText={setLink} placeholder="https://jobs.lever.co/company" /><button type="button" onClick={addBoard}>Add</button></div>
      <div className="tags plain">{q.boards.map((b) => <span className="tag" key={b.provider + b.board}>{b.board}<button type="button" aria-label={`Remove ${b.board}`} onClick={() => set({ boards: q.boards.filter((x) => x !== b) })}>×</button></span>)}</div></div>
    <div className="card"><h2>Automatic tailoring</h2><p className="muted">Tailoring uses your Claude plan. You can always tailor any job yourself.</p>
      <div className="cols"><Text label="Tailor jobs scoring at least" type="number" min={0} max={100} value={s.autoTailorScore} onText={(v) => setS({ ...s, autoTailorScore: Number(v) })} />
        <Text label="Most per day" type="number" min={0} max={200} value={s.dailyTailorLimit} onText={(v) => setS({ ...s, dailyTailorLimit: Number(v) })} /></div></div>
    {autostart !== null && !first && <div className="card"><h2>Running in the background</h2><label className="check"><input type="checkbox" checked={autostart} onChange={async (e) => { try { await send('PUT', '/autostart', { on: e.target.checked }); await onSaved(); } catch (x) { setMsg((x as Error).message); } }} />Start JobPilot when I log in</label><p className="muted">While it runs, JobPilot scans daily, checks connected email and shows reminders.</p></div>}
    <p className="muted">Job lists: <a href="https://github.com/SimplifyJobs/Summer2027-Internships" target="_blank" rel="noreferrer">SimplifyJobs</a> and <a href="https://coawp.com" target="_blank" rel="noreferrer">coawp.com</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, reformatted).</p>
    <div className="save"><button className="primary">{first ? 'Save and find jobs' : 'Save'}</button><span role="status">{msg}</span></div>
  </form>;
}
