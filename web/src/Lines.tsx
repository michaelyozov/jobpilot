import { useEffect, useState } from 'react';
import { pdf, send, type SavedResume } from './api.ts';

/** Every reworded line beside the user's own, and the finished page. */
export function Lines({ id, resume: r, changed }: { id: number; resume: SavedResume; changed: () => Promise<void> }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [url, setUrl] = useState(''), [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; let u = '', on = true; pdf(id).then((b) => { if (on) setUrl(u = URL.createObjectURL(b)); }, (e) => setError((e as Error).message)); return () => { on = false; setUrl(''); if (u) URL.revokeObjectURL(u); }; }, [id, r.at, open]);
  const facts = new Map([...r.profile.projects, ...r.profile.experience].flatMap((e) => e.bullets.map((b) => [b.id, b.text] as const))), names = new Map([...r.profile.projects, ...r.profile.experience].map((e) => [e.id, [e.title, e.org].filter(Boolean).join(', ')]));
  const swap = async (line: string, own: boolean) => { setBusy(line); setError(''); try { await send('POST', `/jobs/${id}/line`, { line, own }); await changed(); } catch (e) { setError((e as Error).message); } finally { setBusy(''); } };
  const line = (key: string, now: string, own: string) => { const mine = r.mine?.[key] !== undefined, fresh = now !== own; return <li key={key}><p>{fresh ? <mark>{now}</mark> : now}</p>
    {fresh && <p className="from">You wrote: {own} <button className="text" disabled={!!busy} onClick={() => void swap(key, true)}>{busy === key ? 'Changing…' : 'Use mine'}</button></p>}{mine && !fresh && <p className="from">This is your own line. <button className="text" disabled={!!busy} onClick={() => void swap(key, false)}>{busy === key ? 'Changing…' : 'Use the new one'}</button></p>}</li>; };
  const s = r.screening, terms = (l: string, ks: typeof s.covered) => !!ks.length && <div><dt>{l}</dt><dd>{ks.map((k) => k.term).join(', ')}</dd></div>;
  return <section className="check"><h2>Read the marked lines</h2><p className="soft">The checker can miss a made-up claim, so you have the last word. Your own line is under each one.</p>
    {error && <p className="problem inline" role="alert">{error}</p>}
    {!!r.reverted.length && <p className="note">Some new wording wasn’t backed by your resume, so your own was used.</p>}
    {r.trimmed > 0 && <p className="note">{r.trimmed} {r.trimmed === 1 ? 'line was' : 'lines were'} left out to fit one page.</p>}
    {!s.readable && <p className="problem inline">Some of the text may be hard for hiring software to read. Look at the finished page below.</p>}
    {(r.draft.summary || r.profile.summary) && <><h3>Summary</h3><ol>{line('summary', r.draft.summary, r.profile.summary)}</ol></>}
    {[...r.draft.projects, ...r.draft.experience].map((e) => <div key={e.id}><h3>{names.get(e.id)}</h3><ol>{e.bullets.map((b) => line(b.sources.join('+'), b.text, b.sources.map((x) => facts.get(x) ?? '').join(' ').trim()))}</ol></div>)}
    <dl className="terms">{terms('They ask for, and your resume has', s.covered)}{terms('True for you, but not on this resume', s.unused)}{terms('They ask for, and you don’t list', s.absent)}</dl>
    <details onToggle={(e) => setOpen(e.currentTarget.open)}><summary>See the finished page</summary>{url && <iframe title="Finished resume" src={url} />}</details></section>;
}
