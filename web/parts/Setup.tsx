'use client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, take, type Setup as Answers } from '../lib/api.ts';

const YEARS = ['First', 'Second', 'Third', 'Fourth', 'Fifth or later'],
  LENGTHS = [4, 8, 12, 16],
  LANGUAGES = ['English', 'French'],
  STATUS = [
    ['citizen', 'Citizen'],
    ['resident', 'Permanent resident'],
    ['permit', 'Study or work permit'],
    ['other', 'Something else'],
  ] as const;
const flip = <T,>(all: T[], x: T) => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);

/** Pick one, and pick it again to take it back. Nothing chosen always means "I haven't said". */
function One<T>({
  name,
  value,
  options,
  set,
}: {
  name: string;
  value: T | null;
  options: readonly (readonly [T, string])[];
  set: (v: T | null) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{name}</legend>
      {options.map(([v, say]) => (
        <button
          type="button"
          key={say}
          className={v === value ? 'button on' : 'button'}
          aria-pressed={v === value}
          onClick={() => set(v === value ? null : v)}
        >
          {say}
        </button>
      ))}
    </fieldset>
  );
}
function Many<T>({
  name,
  value,
  options,
  set,
}: {
  name: string;
  value: T[];
  options: readonly (readonly [T, string])[];
  set: (v: T[]) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{name}</legend>
      {options.map(([v, say]) => (
        <button
          type="button"
          key={say}
          className={value.includes(v) ? 'button on' : 'button'}
          aria-pressed={value.includes(v)}
          onClick={() => set(flip(value, v))}
        >
          {say}
        </button>
      ))}
    </fieldset>
  );
}
export function Setup({
  first,
  places,
  terms,
  next,
}: {
  first: Answers;
  places: string[];
  terms: string[];
  next: string;
}) {
  const [a, setAll] = useState(first),
    set = (x: Partial<Answers>) => setAll({ ...a, ...x }),
    save = useMutation({
      mutationFn: () => take(api.setup.$put({ json: a })),
      onSuccess: () => location.assign(next),
    });
  return (
    <form
      className="about stack"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <p className="lead">
        Workterm uses this to tell you which jobs you can take. Skip anything you like. It never guesses an answer.
      </p>
      <section>
        <h2>School</h2>
        <One
          name="What year are you in now?"
          value={a.year && Math.min(a.year, 5)}
          options={YEARS.map((y, i) => [i + 1, y] as const)}
          set={(year) => set({ year })}
        />
        <label className="field short">
          When do you graduate?
          <input
            type="month"
            min="2025-01"
            max="2040-12"
            value={a.graduates ?? ''}
            onChange={(e) => set({ graduates: e.target.value || null })}
          />
        </label>
        <One
          name="Are you in a co-op program at your school?"
          value={a.coop}
          options={[
            [true, 'Yes'],
            [false, 'No'],
          ]}
          set={(coop) => set({ coop })}
        />
      </section>
      <section>
        <h2>When and where</h2>
        <Many
          name="Which terms are you free?"
          value={a.terms}
          options={terms.map((t) => [t, t] as const)}
          set={(t) => set({ terms: t })}
        />
        <Many
          name="How long can you work?"
          value={a.months}
          options={LENGTHS.map((n) => [n, `${n} months`] as const)}
          set={(months) => set({ months })}
        />
        <Many
          name="Where can you work?"
          value={a.places}
          options={places.map((p) => [p, p] as const)}
          set={(p) => set({ places: p })}
        />
      </section>
      <section>
        <h2>Languages and driving</h2>
        <Many
          name="Which can you work in?"
          value={a.languages}
          options={LANGUAGES.map((l) => [l, l] as const)}
          set={(languages) => set({ languages })}
        />
        <One
          name="Can you drive on your own?"
          value={a.licence}
          options={[
            [true, 'Yes, I have a licence'],
            [false, 'No'],
          ]}
          set={(licence) => set({ licence })}
        />
      </section>
      <section>
        <h2>Working in Canada</h2>
        <One name="Which fits you?" value={a.status} options={STATUS} set={(status) => set({ status })} />
        <p className="small muted">
          This stays on your account. It’s never sent to the AI, and it never changes the order of jobs.
        </p>
      </section>
      {save.isError && (
        <p className="problem" role="alert">
          {save.error.message}
        </p>
      )}
      <div className="save-bar">
        <button className="button main-action" disabled={save.isPending || save.isSuccess}>
          Save my answers
        </button>
        <a className="button plain" href={next}>
          Not now
        </a>
      </div>
    </form>
  );
}
