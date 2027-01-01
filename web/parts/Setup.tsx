'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, take, type Reading, type SavedProfile, type Setup as Answers } from '../lib/api.ts';
import { answered, endOf, month, questions, said, type Question } from '../lib/questions.ts';
import { ago } from '../lib/words.ts';
import { useSay } from './Providers.tsx';
import { End, Marked } from './Proof.tsx';
import { Threads } from './Thread.tsx';

const flip = <T,>(all: readonly T[], x: T) => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);

/** One question. Pick an answer again to take it back. Nothing chosen always means "I haven't said". */
export function Choose({
  q,
  a,
  set,
  hide = false,
}: {
  q: Question;
  a: Answers;
  set: (x: Partial<Answers>) => void;
  /** The question is already the heading. */
  hide?: boolean;
}) {
  const now = a[q.key];
  if (q.type === 'month') return <Month q={q} value={now as string | null} set={set} hide={hide} />;
  const on = (v: string | number | boolean) =>
    Array.isArray(now)
      ? (now as unknown[]).includes(v)
      : q.key === 'year' && now
        ? Math.min(Number(now), 5) === v
        : now === v;
  return (
    <fieldset className="choice">
      <legend className={hide ? 'sr' : ''}>{q.ask}</legend>
      {q.options.map(([v, say]) => (
        <button
          type="button"
          key={say}
          className={on(v) ? 'button on' : 'button'}
          aria-pressed={on(v)}
          onClick={() =>
            set({ [q.key]: Array.isArray(now) ? flip(now as unknown[], v) : on(v) ? null : v } as Partial<Answers>)
          }
        >
          {say}
        </button>
      ))}
    </fieldset>
  );
}
/** A month can be half typed, so only a whole one is saved and what was typed stays. */
function Month({
  q,
  value,
  set,
  hide,
}: {
  q: Question;
  value: string | null;
  set: (x: Partial<Answers>) => void;
  hide: boolean;
}) {
  const [typed, setTyped] = useState(value ?? '');
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setTyped(value ?? '');
  }
  return (
    <label className="field short">
      <span className={hide ? 'sr' : ''}>{q.ask}</span>
      <input
        type="month"
        min="2025-01"
        max="2040-12"
        placeholder="2029-04"
        value={typed}
        onChange={(e) => {
          const v = e.target.value;
          setTyped(v);
          if (!v || (/^20\d\d-(0[1-9]|1[0-2])$/.test(v) && v >= '2025-01' && v <= '2040-12'))
            set({ [q.key]: v || null });
        }}
      />
    </label>
  );
}
/** Every answer shows at once and is saved behind it. If saving fails, it goes back and says why. */
function useAnswers(first: Answers) {
  const [a, setAll] = useState(first),
    kept = useRef(first),
    latest = useRef(first),
    waiting = useRef(0),
    [wrong, setWrong] = useState<string | null>(null),
    [saved, setSaved] = useState(0);
  const save = useMutation({
    scope: { id: 'setup' },
    mutationFn: (json: Answers) => take(api.setup.$put({ json })),
    onSuccess: (_, sent) => {
      kept.current = sent;
      // The last one saved is what the account has, even if one before it failed.
      if (waiting.current === 1) {
        latest.current = sent;
        setAll(sent);
      }
      setWrong(null);
      setSaved((n) => n + 1);
    },
    onError: (e) => {
      latest.current = kept.current;
      setAll(kept.current);
      setWrong(e.message);
    },
    onSettled: () => {
      waiting.current--;
    },
  });
  const set = (x: Partial<Answers>) => {
    waiting.current++;
    latest.current = { ...latest.current, ...x };
    setAll(latest.current);
    return save.mutateAsync(latest.current).then(
      () => true,
      () => false,
    );
  };
  return { a, set, wrong, saved, saving: save.isPending };
}

/** Every answer on one page, for changing them later. */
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
  const { a, set, wrong, saved, saving } = useAnswers(first);
  return (
    <div className="leaf letter answers">
      <header className="leaf-row letter-top">
        <div>
          <h1>About you</h1>
          <p className="lead">This decides which jobs you can take. Skip anything. Workterm never guesses.</p>
        </div>
      </header>
      {questions(places, terms).map((q) => (
        <section key={q.key} id={q.key} className="leaf-row ask">
          <Choose q={q} a={a} set={set} />
          <p className="leaf-note why-asked">{q.why}</p>
        </section>
      ))}
      <footer className="leaf-row ask-end">
        <div>
          {wrong && (
            <p className="problem" role="alert">
              That answer wasn’t saved. {wrong}
            </p>
          )}
          <div className="line">
            <a className="button main-action" href={next}>
              Done
            </a>
            <span className="muted" role="status">
              {saving ? 'Saving' : saved ? 'Saved' : 'Answers save as you pick them'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** The first five minutes: the resume, then one question at a time while the facts add up beside it. */
export function FirstRun({
  first,
  places,
  terms,
  profile,
  reading: started,
  later,
  next,
}: {
  first: Answers;
  places: string[];
  terms: string[];
  profile: SavedProfile;
  reading: Reading;
  /** They have been asked about a resume already, and have none yet. */
  later: boolean;
  next: string;
}) {
  const all = questions(places, terms),
    { a, set, wrong } = useAnswers(first),
    say = useSay(),
    // Coming back later carries on at the first question without an answer.
    begin = Math.max(
      0,
      all.findIndex((q) => !answered(first, q.key)),
    ),
    [at, setAt] = useState(profile || started || later ? begin : -1),
    head = useRef<HTMLHeadingElement>(null),
    moved = useRef(false);
  const reading = useQuery({
    queryKey: ['reading'],
    queryFn: () => take(api.profile.reading.$get()),
    initialData: started,
    refetchInterval: (r) => (r.state.data?.state === 'running' ? 2000 : false),
  }).data;
  const told = JSON.stringify(a),
    fits = useQuery({
      queryKey: ['jobs', 'fits', told],
      queryFn: async () => {
        const n = async (q: object) => (await take(api.jobs.$get({ query: { count: '1', ...q } as never }))).total;
        const [mine, open] = await Promise.all([n({ take: 'yes' }), n({})]);
        return { mine, open };
      },
      // Asked again only once the answer is saved, or the number would be the old one.
      enabled: false,
      placeholderData: (x) => x,
    });
  const { refetch } = fits;
  useEffect(() => {
    void refetch();
  }, [refetch]);
  useEffect(() => {
    if (moved.current) head.current?.focus({ preventScroll: true });
    moved.current = true;
  }, [at]);
  const q = all[at],
    go = (to: number) => {
      if (to >= all.length) location.assign(next);
      else setAt(to);
    };
  const answer = async (x: Partial<Answers>) => {
    const here = at,
      only = q!.type === 'one',
      taken = Object.values(x)[0] === null,
      saving = set(x);
    // The last question waits for its save, because leaving the page would stop it.
    if (only && !taken && here < all.length - 1) go(here + 1);
    const ok = await saving;
    if (!ok) {
      setAt(here);
      return;
    }
    if (only && !taken && here === all.length - 1) go(all.length);
    else void refetch();
  };
  const school = profile?.profile.education.find((e) => endOf(e.dates)) ?? profile?.profile.education[0],
    end = school ? endOf(school.dates) : null,
    // The words in the resume that say when it ends, like "Apr 2029".
    ends = end ? (/\S+ 20\d\d$/.exec(school!.dates.trim())?.[0] ?? '') : '',
    offer = q?.key === 'graduates' && end && a.graduates !== end ? end : null,
    p = profile?.profile,
    lines = p
      ? [
          school && [school.degree, school.school, school.dates].filter(Boolean).join(', '),
          p.skills
            .flatMap((s) => s.items)
            .slice(0, 8)
            .join(', '),
          ...[...p.projects, ...p.experience].slice(0, 3).map((e) => [e.title, e.org].filter(Boolean).join(', ')),
        ].filter((x): x is string => !!x)
      : [];
  return (
    <Threads
      className="leaf letter first-run"
      links={offer ? [{ from: 'graduates', to: 'degree', state: 'solid' }] : []}
      lit={offer ? 'graduates' : null}
    >
      <div className="leaf-row">
        <section className="one-ask leaf-edge" data-edge>
          {!q ? (
            <>
              <p className="muted">About two minutes</p>
              <h1 ref={head} tabIndex={-1}>
                Start with your resume
              </h1>
              <p className="big-words">Workterm lines up your own words with what each job asks for.</p>
              <div className="line thumb">
                <Link className="button big main-action" href="/resume?next=/setup%3Fnew=1">
                  Add my resume
                </Link>
                <Link className="button big" href={`/start?next=${encodeURIComponent('/setup?new=1&resume=later')}`}>
                  I don’t have one yet
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="muted">
                Question {at + 1} of {all.length}
              </p>
              <h1 ref={head} tabIndex={-1}>
                {q.ask}
              </h1>
              <p className="why-asked">{q.why}</p>
              {offer && (
                <div className="offer">
                  <p>
                    Your resume says <End id="graduates">{month(offer)}</End>. Is that right?
                  </p>
                  <button
                    className="button big"
                    onClick={async () => {
                      const here = at;
                      go(at + 1);
                      if (await set({ graduates: offer })) void refetch();
                      else setAt(here);
                    }}
                  >
                    Yes, {month(offer)}
                  </button>
                </div>
              )}
              <Choose key={q.key} q={q} a={a} set={answer} hide />
              {wrong && (
                <p className="problem" role="alert">
                  That answer wasn’t saved. {wrong}
                </p>
              )}
              <div className="line thumb">
                <button
                  className={answered(a, q.key) ? 'button big main-action' : 'button big'}
                  onClick={() => go(at + 1)}
                >
                  {answered(a, q.key) ? (at === all.length - 1 ? 'See jobs I can take' : 'Next') : 'Skip'}
                </button>
                {(at > 0 || !profile) && (
                  <button className="button big plain" onClick={() => go(at - 1)}>
                    Back
                  </button>
                )}
                {at < all.length - 1 && (
                  <a className="end-early" href={next}>
                    Show me jobs now
                  </a>
                )}
              </div>
            </>
          )}
        </section>
        <aside className="leaf-note so-far" aria-label="What Workterm knows about you">
          {fits.data && q && (
            <p className="count" role="status">
              <b className="num">{fits.data.mine}</b> of {fits.data.open} open jobs could fit you
            </p>
          )}
          {lines.length > 0 && (
            <>
              <h2>From your resume</h2>
              <ul>
                {lines.map((l, i) => (
                  <li key={l} className="own-words">
                    {offer && ends && i === 0 ? <Marked text={l} hit={ends} id="degree" /> : l}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!profile && reading?.state === 'running' && (
            <p className="from" suppressHydrationWarning>
              Reading your resume. Started {ago(reading.startedAt)}.
            </p>
          )}
          {!profile && reading?.state === 'done' && (
            <p>
              Your resume is read. <Link href="/resume?next=/setup%3Fnew=1">Check the lines</Link>
            </p>
          )}
          {!profile && reading?.state === 'failed' && (
            <p>
              Your resume couldn’t be read. <Link href="/resume?next=/setup%3Fnew=1">Try again</Link>
            </p>
          )}
          {all.some((x) => answered(a, x.key)) && (
            <>
              <h2>You told us</h2>
              <ul>
                {all
                  .filter((x) => answered(a, x.key))
                  .map((x) => (
                    <li key={x.key}>
                      <button
                        className="told"
                        aria-label={`Change ${x.short}: ${said(x, a)}`}
                        onClick={() => {
                          go(all.indexOf(x));
                          say('Pick again to change it');
                        }}
                      >
                        <span className="muted">{x.short}</span> {said(x, a)}
                      </button>
                    </li>
                  ))}
              </ul>
            </>
          )}
          {!lines.length && !reading && !all.some((x) => answered(a, x.key)) && (
            <p className="from">What you tell us shows up here. Nothing is guessed.</p>
          )}
        </aside>
      </div>
    </Threads>
  );
}
