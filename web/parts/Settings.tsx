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
    [password, setPassword] = useState('');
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
        <ul className="sources">
          {sources
            .filter((s) => s.found || s.problem)
            .map((s) => (
              <li key={s.name}>
                <b>{s.name}</b>
                <span className="num">
                  {s.found} {s.found === 1 ? 'job' : 'jobs'}
                </span>
                <span className={s.problem ? 'alert' : 'muted'} suppressHydrationWarning>
                  {s.checkedAt ? `Checked ${ago(s.checkedAt)}` : 'Not checked yet'}
                  {s.problem && ', then failed'}
                </span>
              </li>
            ))}
        </ul>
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
