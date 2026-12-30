import { useState } from 'react';
import { send, type Answers } from './api.ts';
import { Tags, Text } from './fields.tsx';

export function AnswersPage({ saved, onSaved }: { saved: Answers; onSaved: () => Promise<void> }) {
  const [a, setA] = useState(saved), [msg, setMsg] = useState('');
  const set = (o: Partial<Answers>) => { setA({ ...a, ...o }); setMsg(''); };
  return <form className="page" onSubmit={async (e) => { e.preventDefault(); try { await send('PUT', '/answers', a); setMsg('Saved'); await onSaved(); } catch (x) { setMsg((x as Error).message); } }}>
    <h1>Form answers</h1><p>JobPilot uses these to fill applications. Anything left empty is left for you on the form. Personal and legal questions, such as gender, disability or consent, are never filled.</p>
    <div className="card"><Text label="Country you live in" value={a.country} onText={(country) => set({ country })} />
      <Tags label="Countries where you can work without sponsorship" hint="Used to answer work permission questions. Add only countries where this is true." value={a.workCountries} onChange={(workCountries) => set({ workCountries })} suggest={['Canada', 'United States']} />
      <div className="cols"><Text label="Degree level" placeholder="For example, Bachelor's Degree" value={a.degreeLevel} onText={(degreeLevel) => set({ degreeLevel })} /><Text label="Earliest start date" value={a.startDate} onText={(startDate) => set({ startDate })} /><Text label="Salary expectation" value={a.salary} onText={(salary) => set({ salary })} />
        <label>Willing to relocate<select value={a.relocate} onChange={(e) => set({ relocate: e.target.value as Answers['relocate'] })}><option value="">Leave it for me</option><option>Yes</option><option>No</option></select></label></div></div>
    <div className="card"><h2>Saved answers</h2><p className="muted">Used when a form asks exactly the same question.</p>{a.saved.map((s, i) => <div className="inline" key={i}><Text label="Question" value={s.question} onText={(question) => set({ saved: a.saved.map((x, n) => n === i ? { ...x, question } : x) })} /><Text label="Answer" value={s.answer} onText={(answer) => set({ saved: a.saved.map((x, n) => n === i ? { ...x, answer } : x) })} /><button type="button" aria-label="Remove answer" onClick={() => set({ saved: a.saved.filter((_, n) => n !== i) })}>×</button></div>)}
      <button type="button" onClick={() => set({ saved: [...a.saved, { question: '', answer: '' }] })}>Add an answer</button></div>
    <div className="save"><button className="primary">Save</button><span role="status">{msg}</span></div></form>;
}
