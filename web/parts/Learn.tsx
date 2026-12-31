'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api, take } from '../lib/api.ts';
import { place } from '../lib/words.ts';
import { Logo, tint } from './Logo.tsx';

const FEW = 5;
const num = (n: number) => n.toLocaleString('en-CA');

/** The jobs behind a number, a few at a time. One that has closed since is left out. */
function Named({ ids, skill }: { ids: number[]; skill: string }) {
  const [n, more] = useState(FEW),
    here = ids.slice(0, n),
    jobs = useQuery({
      queryKey: ['named', here],
      queryFn: () =>
        Promise.all(
          here.map((id) =>
            take(api.jobs[':id'].$get({ param: { id: String(id) } })).catch((e: { status?: number }) => {
              if (e.status === 404) return null;
              throw e;
            }),
          ),
        ),
      placeholderData: (was) => was,
    });
  if (jobs.isError)
    return (
      <div className="problem" role="alert">
        <p>{jobs.error.message}</p>
        <button className="button slim gap-top" onClick={() => void jobs.refetch()}>
          Try again
        </button>
      </div>
    );
  if (!jobs.data)
    return (
      <p className="muted gap-top" role="status">
        Getting the jobs
      </p>
    );
  return (
    <>
      <ul className="named" aria-label={`Jobs that ask for ${skill}`}>
        {jobs.data.map(
          (j) =>
            j && (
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
            ),
        )}
      </ul>
      {ids.length > n && (
        <button className="button slim gap-top" onClick={() => more(n + FEW)}>
          Show {Math.min(FEW, ids.length - n)} more
        </button>
      )}
    </>
  );
}
function Step({ skill, jobs, at }: { skill: string; jobs: number[]; at: number }) {
  const [open, setOpen] = useState(false),
    n = (text: string) => (
      <button className="link" aria-expanded={open} aria-label={`${text}, see them`} onClick={() => setOpen(!open)}>
        {text}
      </button>
    );
  return (
    <li>
      <p className="big-words">
        {at === 0 ? (
          <>
            <b>{skill}</b> would complete {n(`${num(jobs.length)} more ${jobs.length === 1 ? 'job' : 'jobs'}`)} you
            could take.
          </>
        ) : at === 1 ? (
          <>
            <b>{skill}</b> is next, with {n(num(jobs.length))}.
          </>
        ) : (
          <>
            Then <b>{skill}</b>, with {n(num(jobs.length))}.
          </>
        )}
      </p>
      {open && <Named ids={jobs} skill={skill} />}
    </li>
  );
}
/** Which skill to learn next. The engine works it out. Until it can, this page claims nothing. */
export function Learn({ hasProfile }: { hasProfile: boolean }) {
  const { data, error, refetch } = useQuery({ queryKey: ['learn'], queryFn: () => take(api.learn.$get()) });
  return (
    <div className="leaf plain-leaf">
      <div className="leaf-row letter-top learn-next">
        <h1>What should I learn next?</h1>
        {error ? (
          <div className="problem" role="alert">
            <p>{error.message}</p>
            <button className="button slim gap-top" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        ) : !data ? (
          <p className="big-words muted" role="status">
            Looking at the open jobs
          </p>
        ) : !data.ready ? (
          <p className="big-words">
            Coming soon. This page will show which skills would complete the most jobs you could take.
          </p>
        ) : !hasProfile ? (
          <>
            <p className="big-words">Add your resume first, so Workterm can see which skills you already show.</p>
            <div className="line">
              <Link className="button main-action" href="/resume?next=/learn">
                Add my resume
              </Link>
            </div>
          </>
        ) : !data.steps.length ? (
          <p className="big-words">
            {data.open
              ? 'No skill stands out right now.'
              : 'Nothing to suggest right now. No open job you could take is missing only a skill.'}
          </p>
        ) : (
          <>
            <ol className="learn-steps">
              {data.steps.map((s, i) => (
                <Step key={s.skill} {...s} at={i} />
              ))}
            </ol>
            <p className="muted">
              Complete means your resume would show every skill the post says you must have. Each number counts on the
              skills above it too. It’s only about what the posts ask for, not who gets hired.
            </p>
          </>
        )}
        <p>
          <Link href="/jobs">See open jobs</Link>
        </p>
      </div>
    </div>
  );
}
