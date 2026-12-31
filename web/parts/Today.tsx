'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, take, type Setup } from '../lib/api.ts';
import type { Question } from '../lib/questions.ts';
import { count, type Thing } from '../lib/today.ts';
import { later } from '../lib/tracking.ts';
import { day, place } from '../lib/words.ts';
import { useTracking } from './Applications.tsx';
import { Logo, tint } from './Logo.tsx';
import { End, Note } from './Proof.tsx';
import { Choose } from './Setup.tsx';
import { Threads } from './Thread.tsx';

interface Done {
  text: string;
  /** Puts everything back. Left out where nothing can be undone. */
  undo?: () => Promise<unknown>;
  go?: { to: string; say: string };
}
/** How many can be open at once. */
const FEW = 3;

/** A short letter: what is worth doing today, each with its button right there. */
export function Today({
  name,
  date,
  today,
  things,
  open,
  setup,
  questions,
  quiet,
  keep,
}: {
  name: string;
  date: string;
  today: string;
  things: Thing[];
  /** How many jobs are open in all. */
  open: number;
  setup: Setup;
  questions: Question[];
  /** What is true when there is nothing to do. */
  quiet: string;
  /** What to remember about this visit, on this device only. */
  keep: string;
}) {
  // The page keeps what it opened with. New facts wait for the next visit, so nothing moves under a finger.
  const [all] = useState(things),
    [done, setDone] = useState<Record<string, Done>>({}),
    [lit, setLit] = useState<string | null>(all.find((t) => t.proof)?.id ?? null),
    { change, remove, say } = useTracking(),
    top = useRef<HTMLHeadingElement>(null),
    client = useQueryClient();
  useEffect(() => {
    document.cookie = `seen=${keep}; path=/; max-age=31536000; samesite=lax`;
  }, [keep]);
  const save = useMutation({
    scope: { id: 'setup' },
    mutationFn: (json: Setup) => take(api.setup.$put({ json })),
    onSuccess: () => {
      for (const k of ['me', 'jobs', 'job']) void client.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => say(e.message),
  });
  const put = (x: Setup) =>
    save.mutateAsync(x).then(
      () => true,
      () => false,
    );

  /** Show the result first, then save. If saving fails, the thing comes back, and a message says why. */
  const finish = (t: Thing, d: Done, saving: Promise<boolean>) => {
    setDone((x) => ({ ...x, [t.id]: d }));
    top.current?.focus({ preventScroll: true });
    void saving.then((ok) => ok || back(t.id));
  };
  const back = (id: string) =>
    setDone(({ [id]: _, ...rest }) => {
      return rest;
    });
  // Three open at once. A finished one shrinks to a line, and the next one waiting joins at the end.
  const shown: Thing[] = [];
  let left = 0;
  for (const t of all) {
    if (done[t.id]) shown.push(t);
    else if (left < FEW) {
      shown.push(t);
      left++;
    }
  }
  const waiting = all.length - shown.length,
    first = shown.find((t) => !done[t.id])?.id,
    main = (t: Thing) => (t.id === first ? 'button main-action' : 'button');

  const buttons = (t: Thing): ReactNode => {
    switch (t.kind) {
      case 'step': {
        const a = t.app;
        return (
          <>
            <button
              className={main(t)}
              onClick={() =>
                finish(
                  t,
                  {
                    text: `${a.nextStep || 'That step'} for ${a.company} is done.`,
                    undo: () => change(a.jobId, { nextStep: a.nextStep, nextOn: a.nextOn }),
                    go: { to: `/applications#job-${a.jobId}`, say: 'Add what comes next' },
                  },
                  change(a.jobId, { nextStep: '', nextOn: null }),
                )
              }
            >
              It’s done
            </button>
            <Link className="button" href={`/applications#job-${a.jobId}`}>
              Open it
            </Link>
          </>
        );
      }
      case 'quiet': {
        const a = t.app,
          on = later(today, 7);
        return (
          <>
            <button
              className={main(t)}
              onClick={() =>
                finish(
                  t,
                  {
                    text: `${a.company} will be back here around ${day(on, true)}.`,
                    undo: () => change(a.jobId, { nextStep: a.nextStep, nextOn: a.nextOn }),
                  },
                  change(a.jobId, { nextStep: a.nextStep || 'Check for a reply', nextOn: on }),
                )
              }
            >
              Remind me in a week
            </button>
            <button
              className="button"
              onClick={() =>
                finish(
                  t,
                  {
                    text: `${a.company} is closed on your list.`,
                    undo: () => change(a.jobId, { stage: a.stage, appliedOn: a.appliedOn }),
                  },
                  change(a.jobId, { stage: 'closed' }),
                )
              }
            >
              Close it
            </button>
          </>
        );
      }
      case 'reply': {
        const a = t.app,
          on = later(today, 7);
        return (
          <>
            <Link className={main(t)} href={`/applications#reply-${a.jobId}`}>
              See a message to copy
            </Link>
            <button
              className="button"
              onClick={() =>
                finish(
                  t,
                  {
                    text: `${a.company} will be back here around ${day(on, true)}.`,
                    undo: () => change(a.jobId, { nextStep: a.nextStep, nextOn: a.nextOn }),
                  },
                  change(a.jobId, { nextStep: a.nextStep || 'Check for a reply', nextOn: on }),
                )
              }
            >
              Remind me in a week
            </button>
          </>
        );
      }
      case 'closing': {
        const j = t.job;
        return (
          <>
            <Link className={main(t)} href={`/jobs/${j.id}`}>
              Read the post
            </Link>
            <button
              className="button"
              onClick={() =>
                finish(
                  t,
                  {
                    text: `You applied to ${j.company} today.`,
                    undo: () => (j.stage ? change(j.id, { stage: 'saved', appliedOn: null }) : remove(j.id)),
                    go: { to: `/applications#job-${j.id}`, say: 'See it in Applications' },
                  },
                  change(j.id, { stage: 'applied' }),
                )
              }
            >
              I applied
            </button>
          </>
        );
      }
      case 'fresh': {
        const n = t.jobs.length;
        return (
          <>
            <button
              className={main(t)}
              onClick={() =>
                finish(
                  t,
                  {
                    text: `Saved ${n === 1 ? t.jobs[0]!.title : `${count(n).toLowerCase()} jobs`}.`,
                    undo: () => Promise.all(t.jobs.map((j) => remove(j.id))),
                    go: { to: '/applications', say: 'See them in Applications' },
                  },
                  Promise.all(t.jobs.map((j) => change(j.id, { stage: 'saved' }))).then((x) => x.every(Boolean)),
                )
              }
            >
              {n === 1 ? 'Save it' : n === 2 ? 'Save both' : t.all > n ? 'Save these three' : 'Save all three'}
            </button>
            <Link className="button" href={n === 1 ? `/jobs/${t.jobs[0]!.id}` : '/jobs?take=yes'}>
              {n === 1 ? 'Read it' : t.all > n ? 'See more' : 'See them'}
            </Link>
          </>
        );
      }
      case 'question': {
        const q = questions.find((x) => x.key === t.ask)!;
        if (q.type !== 'one')
          return (
            <Link className={main(t)} href={`/setup?next=/today#${q.key}`}>
              Answer it
            </Link>
          );
        return (
          <div>
            <Choose
              q={q}
              a={setup}
              set={(x) =>
                finish(
                  t,
                  {
                    text: `Got it. That settles ${count(t.clears).toLowerCase()} ${t.clears === 1 ? 'job' : 'jobs'}.`,
                    undo: () => put(setup),
                    go: { to: '/jobs?take=yes', say: 'See jobs you can take' },
                  },
                  put({ ...setup, ...x }),
                )
              }
            />
            {q.key === 'status' && <p className="small muted gap-top">{q.why}</p>}
          </div>
        );
      }
      case 'start':
        return (
          <Link className={main(t)} href="/setup?new=1">
            Answer them
          </Link>
        );
      case 'resume':
        return (
          <Link className={main(t)} href="/resume?next=/today">
            Add my resume
          </Link>
        );
      case 'check':
        return (
          <Link className={main(t)} href="/resume?next=/today">
            Check my resume
          </Link>
        );
    }
  };
  const anyDone = Object.keys(done).length > 0,
    who = name ? `, ${name}` : '';
  return (
    <Threads
      className="leaf letter"
      lit={lit && !done[lit] ? `say ${lit}` : null}
      links={shown
        .filter((t) => t.proof && !done[t.id])
        .map((t) => ({ from: `say ${t.id}`, to: `proof ${t.id}`, state: 'solid' }))}
    >
      <header className="leaf-row letter-top">
        <div>
          <p className="muted">{date}</p>
          <h1 ref={top} tabIndex={-1}>
            {left
              ? `${count(left)} thing${left === 1 ? '' : 's'} ${anyDone ? 'left ' : ''}today${who}`
              : anyDone
                ? `That’s everything${who}`
                : `Nothing needs you today${who}`}
          </h1>
        </div>
      </header>
      {shown.map((t) => {
        const d = done[t.id];
        if (d)
          return (
            <section key={t.id} className="leaf-row thing did">
              <p>
                {d.text}{' '}
                {d.undo && (
                  <button
                    className="link"
                    onClick={() => {
                      back(t.id);
                      void d.undo!();
                    }}
                  >
                    Undo
                  </button>
                )}{' '}
                {d.go && <Link href={d.go.to}>{d.go.say}</Link>}
              </p>
            </section>
          );
        const light = () => t.proof && setLit(t.id);
        return (
          <section key={t.id} className="leaf-row thing" onMouseEnter={light} onFocus={light} onClick={light}>
            <div className="leaf-edge" data-edge>
              <p className="big-words">
                {t.say[0]}
                {t.proof ? <End id={`say ${t.id}`}>{t.say[1]}</End> : t.say[1]}
                {t.say[2]}
              </p>
              {t.kind === 'fresh' && (
                <ul className="named">
                  {t.jobs.map((j) => (
                    <li key={j.id} {...tint(j.hue)}>
                      <Link href={`/jobs/${j.id}`}>
                        <Logo src={j.logo} name={j.company} size={30} />
                        <span>
                          <b>{j.title}</b>
                          <span className="muted">
                            {j.company}, {place(j.locations)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {t.proof && (
              <aside className="leaf-note" aria-label="Where this comes from">
                <Note proof={t.proof} id={`proof ${t.id}`} />
              </aside>
            )}
            <div className="thing-act line">{buttons(t)}</div>
          </section>
        );
      })}
      <footer className="leaf-row letter-end">
        <p className="muted">
          {!all.length && `${quiet} `}
          {waiting > 0 &&
            `${count(waiting)} more ${waiting === 1 ? 'is' : 'are'} waiting after ${left === 1 ? 'this' : 'these'}. `}
          {open > 0 ? (
            <>
              {all.length > 0 && !waiting && 'Nothing else needs you. '}
              <Link href="/jobs">All {open.toLocaleString('en-CA')} open jobs</Link> are there when you want them.
            </>
          ) : (
            'No jobs are here yet. Workterm checks for new ones every hour.'
          )}
          <Link className="learn-link" href="/learn">
            What should I learn next?
          </Link>
        </p>
      </footer>
    </Threads>
  );
}
