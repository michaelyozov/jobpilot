import { useState } from 'react';
import type { Settings, State } from './api.ts';
import type { Actions } from './main.tsx';
import { HowLong, When, Where } from './Looking.tsx';
import { Review, Upload } from './Me.tsx';
import type { Doc } from './saving.ts';

/** First run: a resume, three questions, then jobs. */
export function Setup({ state, settings, act, saved, scan }: { state: State; settings: Doc<Settings | undefined>; act: Actions; saved: () => Promise<void>; scan: () => Promise<void> }) {
  const [at, setAt] = useState(0), [busy, setBusy] = useState(false);
  if (state.draft) return <Review draft={state.draft} act={act} saved={saved} old={{ value: undefined, set: () => {}, flush: async () => {}, status: '' }} />;
  if (!state.profile) return <div className="special"><h1>Start with your resume</h1><p>JobPilot finds jobs and fits your resume to each one, using only what’s true. You send every application yourself.</p><Upload first done={saved} /></div>;
  const Question = [When, Where, HowLong][at]!, last = at === 2, q = settings.value!.search, empty = at === 0 ? !q.terms.length : at === 1 ? !q.places.length : false;
  const next = async () => { if (!last) { setAt(at + 1); return; } setBusy(true); await settings.flush(); await scan(); setBusy(false); };
  return <form className="special ask" onSubmit={(e) => { e.preventDefault(); void next(); }}><h1 className="step">Question {at + 1} of 3</h1><Question doc={settings} />{settings.status.startsWith('Not') && <p className="problem inline" role="alert">{settings.status}</p>}
    <div className="acts">{at > 0 && <button type="button" onClick={() => setAt(at - 1)}>Back</button>}<button className="go" disabled={busy}>{busy ? 'Starting…' : last ? 'Find jobs' : empty ? 'Skip this one' : 'Next'}</button></div></form>;
}
