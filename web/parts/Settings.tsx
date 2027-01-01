'use client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, take, type Me } from '../lib/api.ts';
import { DESIGNS, MODES } from '../lib/brand.ts';
import { forgetAll } from '../lib/kept.ts';
import { ago } from '../lib/words.ts';

const SAY: Record<string, string> = {
  daylight: 'Daylight',
  timetable: 'Timetable',
  evening: 'Evening',
  auto: 'Like my computer',
  light: 'Light',
  dark: 'Dark',
};
const FEW = 10;
/** Small companies rarely make it onto lists, so anyone can point Workterm at one. */
function AddCompany() {
  const [url, setUrl] = useState(''),
    [company, setCompany] = useState('');
  const add = useMutation({
    mutationFn: () => take(api.sources.$post({ json: { url, company } })),
    onSuccess: () => {
      setUrl('');
      setCompany('');
    },
  });
  return (
    <form
      className="stack narrow gap-top"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
    >
      <h3>Know a company that’s missing?</h3>
      <label className="field">
        Company name
        <input required minLength={2} maxLength={60} value={company} onChange={(e) => setCompany(e.target.value)} />
      </label>
      <label className="field">
        Link to its job page
        <input
          required
          inputMode="url"
          maxLength={500}
          placeholder="jobs.lever.co/company"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      {add.isError && (
        <p className="problem" role="alert">
          {add.error.message}
        </p>
      )}
      {add.isSuccess && (
        <p role="status">
          {add.data.already
            ? 'Workterm already reads that page.'
            : 'Added. If it has student jobs in Canada, they show up in a few minutes.'}
        </p>
      )}
      <div className="line">
        <button className="button" disabled={add.isPending}>
          Add company
        </button>
      </div>
    </form>
  );
}
export function Settings({
  me,
  design,
  mode,
  sources,
}: {
  me: NonNullable<Me>;
  design: string;
  mode: string;
  sources: { name: string; checkedAt: string | null; problem: boolean; found: number }[];
}) {
  const [look, setLook] = useState({ design, mode }),
    [sure, setSure] = useState(false),
    [password, setPassword] = useState(''),
    [every, setEvery] = useState(false),
    shown = sources.filter((s) => s.found || s.problem);
  const choose = (k: 'design' | 'mode', v: string) => {
    document.cookie = `${k}=${v}; path=/; max-age=31536000; samesite=lax`;
    setLook({ ...look, [k]: v });
    const e = document.documentElement;
    if (k === 'design') e.dataset.design = v;
    else if (v === 'auto') delete e.dataset.mode;
    else e.dataset.mode = v;
  };
  // The next person on this computer starts with no last visit.
  const leave = () => {
    document.cookie = 'seen=; path=/; max-age=0; samesite=lax';
    forgetAll();
    location.assign('/');
  };
  const out = useMutation({ mutationFn: () => take(api.session.$delete()), onSuccess: leave }),
    gone = useMutation({
      mutationFn: () => take(api.account.$delete({ json: { password } })),
      onSuccess: leave,
    });
  return (
    <div className="leaf plain-leaf rules">
      <h1>Settings</h1>
      <section>
        <h2>Account</h2>
        <p>
          <b>{me.email}</b>
        </p>
        <div className="line">
          <button className="button" disabled={out.isPending || out.isSuccess} onClick={() => out.mutate()}>
            Sign out
          </button>
          <a className="button" href="/api/account/data" download>
            Download my data
          </a>
        </div>
        {out.isError && (
          <p className="problem" role="alert">
            {out.error.message}
          </p>
        )}
      </section>
      <section>
        <h2>About you</h2>
        <p className="muted">These decide which jobs you can take.</p>
        <a className="button" href="/setup?next=/settings">
          Change my answers
        </a>
      </section>
      <section>
        <h2>Look</h2>
        {(
          [
            ['design', 'Design', DESIGNS],
            ['mode', 'Light or dark', MODES],
          ] as const
        ).map(([k, name, all]) => (
          <fieldset key={k} className="choice">
            <legend>{name}</legend>
            {all.map((v) => (
              <label key={v} className={look[k] === v ? 'on' : ''}>
                <input type="radio" name={k} checked={look[k] === v} onChange={() => choose(k, v)} />
                {SAY[v]}
              </label>
            ))}
          </fieldset>
        ))}
      </section>
      <section>
        <h2>Job sources</h2>
        <p className="muted">
          Workterm reads {sources.length.toLocaleString('en-CA')} job pages. The ones with student jobs in Canada come
          first.
        </p>
        <ul className="sources">
          {shown.slice(0, every ? undefined : FEW).map((s) => (
            <li key={s.name}>
              <b>{s.name}</b>
              <span className="num">
                {s.found} {s.found === 1 ? 'job' : 'jobs'}
              </span>
              <span className={s.problem ? 'alert' : 'muted'} suppressHydrationWarning>
                {s.checkedAt
                  ? `Checked ${ago(s.checkedAt)}${s.problem ? ', then failed' : ''}`
                  : 'Couldn’t be read yet'}
              </span>
            </li>
          ))}
        </ul>
        {shown.length > FEW && (
          <button className="link gap-top" aria-expanded={every} onClick={() => setEvery(!every)}>
            {every ? 'Show fewer' : `Show all ${shown.length}`}
          </button>
        )}
        <AddCompany />
      </section>
      <section>
        <h2>Delete my account</h2>
        <p className="muted">Your resume, letters and applications go too. This can’t be undone.</p>
        {!sure ? (
          <button className="button danger" onClick={() => setSure(true)}>
            Delete my account
          </button>
        ) : (
          <form
            className="stack narrow"
            onSubmit={(e) => {
              e.preventDefault();
              gone.mutate();
            }}
          >
            <label className="field">
              Your password, to be sure
              <input
                type="password"
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {gone.isError && (
              <p className="problem" role="alert">
                {gone.error.message}
              </p>
            )}
            <div className="line">
              <button className="button danger" disabled={gone.isPending}>
                Delete everything
              </button>
              <button type="button" className="button plain" onClick={() => setSure(false)}>
                Keep my account
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
