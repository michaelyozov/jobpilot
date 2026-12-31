import { useState } from 'react';
import { send, type Answers, type Draft, type Profile, type Settings, type State } from './api.ts';
import type { Actions } from './main.tsx';
import type { Doc } from './saving.ts';
import { HowLong, More, When, Where } from './Looking.tsx';
import { Bar, Field, Tags } from './pieces.tsx';
import { Resume } from './Resume.tsx';

const Status = ({ doc }: { doc: Doc<any> }) => <span role="status" className={doc.status.startsWith('Not') ? 'bad' : 'soft'}>{doc.status}</span>;
export const Credit = () => <p className="soft credit">Jobs come from <a href="https://coawp.com" target="_blank" rel="noreferrer">coawp.com</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, reformatted) and <a href="https://github.com/SimplifyJobs/Summer2027-Internships" target="_blank" rel="noreferrer">SimplifyJobs</a>.</p>;

export function Upload({ done, first }: { done: () => Promise<void>; first?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [over, setOver] = useState(false);
  const load = async (f?: File) => { if (!f) return; setBusy(true); setError(''); try { await send('POST', '/import', f); await done(); } catch (e) { setError(`Couldn’t read that file. ${(e as Error).message}`); } finally { setBusy(false); } };
  return <div>{busy ? <><p>Reading your resume. This takes about a minute.</p><Bar label="Reading your resume" /></> : <label className={`drop ${first ? 'first' : ''} ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); }}><b>{first ? 'Drop your resume here, or click to choose' : 'Use a new resume file'}</b><small>PDF, Word or text. Its text goes to Claude to be organized.</small><input type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} /></label>}
    {error && <p className="problem inline" role="alert">{error}</p>}</div>;
}
/** An imported resume, checked by the user before anything uses it. */
export function Review({ draft, act, saved, old }: { draft: Draft; act: Actions; saved: () => Promise<void>; old: Doc<Profile | undefined> }) {
  const [p, setP] = useState(draft.profile), [busy, setBusy] = useState(false), left = draft.unverified;
  const change = (v: Profile, label: string) => { const was = p, put = (x: Profile) => { setP(x); return send('PUT', '/draft', { profile: x, unverified: left }); }; act.remember({ label, undo: () => put(was) }); put(v).catch((e) => act.say((e as Error).message, true)); };
  const done = async (use: boolean) => { setBusy(true); try { if (use && old.value) { old.set(p, 'Switched to your new resume'); await send('PUT', '/draft', {}); } else if (use) await send('PUT', '/profile', p); else await send('PUT', '/draft', {}); await saved(); } catch (e) { act.say((e as Error).message, true); setBusy(false); } };
  return <section className="review"><h1>Is this right?</h1><p>JobPilot only uses what’s here. Click any line to fix it, and add true things your one page left out.</p>
    {!!left.length && <p className="note"><b>Check the {left.length === 1 ? 'marked line' : `${left.length} marked lines`}.</b> {left.length === 1 ? 'It isn’t' : 'They aren’t'} word for word in your file.</p>}
    <h2 className="hidden">Your resume</h2><Resume value={p} set={change} flagged={left} /><div className="acts stick"><button className="go" disabled={busy} onClick={() => void done(true)}>This is right</button>{old.value && <button disabled={busy} onClick={() => void done(false)}>Keep my old one</button>}</div></section>;
}

export function Me({ state, profile, settings, answers, act, saved, scan }: { state: State; profile: Doc<Profile | undefined>; settings: Doc<Settings | undefined>; answers: Doc<Answers | undefined>; act: Actions; saved: () => Promise<void>; scan: () => Promise<void> }) {
  const a = answers.value!, set = (o: Partial<Answers>) => answers.set({ ...a, ...o }, 'Changed your answers');
  if (state.draft) return <div className="page"><Review draft={state.draft} act={act} saved={saved} old={profile} /></div>;
  return <div className="page"><header className="title"><h1>Me</h1></header><div className="me">
    <section><h2>My resume <Status doc={profile} /></h2><p className="soft">Click any line to change it. The more true detail here, the better your resumes. A few minutes after you stop, your jobs are rated again, the best ones first.</p><Resume value={profile.value!} set={profile.set as (p: Profile, l: string) => void} /><Upload done={saved} /></section>
    <div className="column">
      <section><h2>What I’m looking for <Status doc={settings} /></h2><When doc={settings} /><Where doc={settings} /><HowLong doc={settings} />
        <More doc={settings} autostart={state.autostart} setAutostart={(on) => { send('PUT', '/autostart', { on }).then(saved, (e) => act.say((e as Error).message, true)); }} /><p><button disabled={state.scanning} onClick={() => void scan()}>{state.scanning ? 'Looking for jobs…' : 'Look for jobs with these'}</button></p><Credit /></section>
      <section><h2>Answers for forms <Status doc={answers} /></h2><p className="soft">Used to fill in applications. Anything empty is left for you. Questions about gender, disability or consent are never filled in.</p>
        <Tags label="Countries where you can work without a sponsor" hint="Add only the ones where this is true." value={a.workCountries} onChange={(workCountries) => set({ workCountries })} suggest={['Canada', 'United States']} />
        <Field label="Country you live in" value={a.country} onSave={(country) => set({ country })} /><Field label="Degree" placeholder="For example, Bachelor’s Degree" value={a.degreeLevel} onSave={(degreeLevel) => set({ degreeLevel })} /><Field label="Earliest start date" value={a.startDate} onSave={(startDate) => set({ startDate })} /><Field label="Pay you’d ask for" value={a.salary} onSave={(salary) => set({ salary })} />
        <label className="field"><span className="label">Willing to move?</span><select value={a.relocate} onChange={(e) => set({ relocate: e.target.value as Answers['relocate'] })}><option value="">Leave it for me</option><option>Yes</option><option>No</option></select></label>
        {!!a.saved.length && <h3>Saved from earlier forms</h3>}{a.saved.map((s, i) => <div className="saved" key={s.question}><Field label={s.question} value={s.answer} onSave={(answer) => { if (answer.trim()) set({ saved: a.saved.map((x, n) => n === i ? { ...x, answer } : x) }); }} /><button aria-label={`Remove the answer to ${s.question}`} onClick={() => set({ saved: a.saved.filter((_, n) => n !== i) })}>×</button></div>)}</section>
      <Email state={state} saved={saved} /></div></div></div>;
}

function Email({ state, saved }: { state: State; saved: () => Promise<void> }) {
  const [address, setAddress] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), e = state.email;
  const run = async (method: string, path: string, data?: unknown) => { setBusy(true); setError(''); try { await send(method, path, data); setPassword(''); await saved(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } };
  return <section><h2>Email</h2>{error && <p className="problem inline" role="alert">{error}</p>}
    {e ? <><p>Connected to {e.address}. {state.checkingEmail ? 'Checking now…' : e.at ? `Last checked ${new Date(e.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.` : 'Not checked yet.'}</p>{e.error && <p className="problem inline">{e.error}</p>}<p><button disabled={busy || state.checkingEmail} onClick={() => void run('POST', '/email/check')}>Check now</button> <button disabled={busy} onClick={() => void run('DELETE', '/email')}>Disconnect</button></p></>
      : <p>JobPilot can spot replies from companies you applied to, and find jobs in alert emails from LinkedIn, Indeed and Glassdoor.</p>}
    <details><summary>{e ? 'What it reads' : 'Connect Gmail'}</summary>
      {!e && <form onSubmit={(x) => { x.preventDefault(); void run('PUT', '/email', { address, password }); }}><ol className="steps"><li>Turn on 2-Step Verification for your Google account.</li><li>Make an app password at <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">myaccount.google.com/apppasswords</a>.</li><li>Paste it here.</li></ol><Field label="Gmail address" type="email" value={address} onSave={setAddress} /><Field label="App password" type="password" value={password} onSave={setPassword} /><button className="go" disabled={busy || !address || !password}>{busy ? 'Connecting…' : 'Connect'}</button></form>}
      <p className="soft">It reads job alerts from those three sites, and emails that name a company you applied to. Their text goes to Claude. It never opens other email, sends or deletes. App passwords do allow full access, so yours stays in macOS Keychain, and you can cancel it in your Google account at any time.</p></details></section>;
}
