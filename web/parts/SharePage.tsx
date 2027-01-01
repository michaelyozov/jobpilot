'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState, useSyncExternalStore } from 'react';
import type { InferResponseType } from 'hono/client';
import { belongs, hide, saidBy, shown } from '../../server/proofs.ts';
import { api, take, type Job, type MyResume, type Profile } from '../lib/api.ts';
import { BackTo, Tabs } from './Desk.tsx';
import { Moved, useProofs, type MyProof } from './MyProof.tsx';
import { useSay } from './Providers.tsx';
import { Shared } from './Shared.tsx';

type Resume = NonNullable<MyResume['resume']>;
export type MyShare = InferResponseType<(typeof api)['jobs'][':id']['share']['$get'], 200>;
const OFF: MyShare = { on: false, token: null, proofs: [] };

/** Every change shows at once. They are saved one after another, and put back if saving fails. */
function useShare(id: string, first?: MyShare) {
  const client = useQueryClient(),
    key = ['share', id],
    param = { id },
    q = useQuery({
      queryKey: key,
      queryFn: () => take(api.jobs[':id'].share.$get({ param })),
      refetchOnWindowFocus: false,
      ...(first && { initialData: first }),
    }),
    now = () => client.getQueryData<MyShare>(key) ?? OFF,
    line = useRef<Promise<unknown>>(Promise.resolve()),
    known = useRef(q.data),
    last = useRef(0),
    [state, set] = useState<'saved' | 'waiting' | 'failed'>('saved'),
    [problem, setProblem] = useState('');
  const change = (to: Partial<MyShare>, fresh = false) => {
    if (!last.current) known.current = q.data;
    const next = { ...now(), ...to },
      mine = ++last.current;
    client.setQueryData(key, next);
    set('waiting');
    setProblem('');
    const done = line.current.then(async () => {
      try {
        known.current = await take(
          api.jobs[':id'].share.$put({ param, json: { on: next.on, proofs: next.proofs, fresh } }),
        );
        if (mine !== last.current) return true;
        client.setQueryData(key, known.current);
        set('saved');
        return true;
      } catch (e) {
        if (mine === last.current) {
          client.setQueryData(key, known.current ?? OFF);
          set('failed');
        }
        setProblem((e as Error).message);
        return false;
      }
    });
    line.current = done;
    return done;
  };
  return { q, now: q.data ?? OFF, state, problem, change };
}
const useOrigin = () =>
  useSyncExternalStore(
    () => () => {},
    () => location.origin,
    () => '',
  );

/** Choosing what others see, next to exactly what they see. Off until the student turns it on. */
export function SharePage({
  r,
  job,
  latest,
  proofs: p0,
  share: s0,
}: {
  r: Resume;
  job: Job;
  /** Their resume as it is now, which may say more than the one for this job. */
  latest: Profile;
  proofs?: MyProof[] | undefined;
  share?: MyShare | undefined;
}) {
  const id = String(job.id),
    mine = useProofs(id, p0),
    share = useShare(id, s0),
    say = useSay(),
    origin = useOrigin(),
    choices = useRef<HTMLFieldSetElement>(null),
    field = useRef<HTMLInputElement>(null),
    { on, token, proofs } = share.now;
  const { draft, profile } = r,
    bullets = [...draft.projects, ...draft.experience].flatMap((e) => e.bullets),
    lineOf = (x: MyProof) => bullets.find((b) => b.sources.includes(belongs(profile, x) ?? ''))?.text,
    lines = shown(
      draft,
      profile,
      mine.all.filter((x) => proofs.includes(x.id) && !x.broken),
    ),
    link = `${origin}/p/${token}`,
    here = /^https?:\/\/(localhost|127\.)/.test(origin),
    /** Proof whose line changed has to be looked at again before it can be picked. */
    moved = mine.all.filter((x) => x.moved),
    still = mine.all.filter((x) => !x.moved),
    ready = !share.q.isPending && !mine.loading,
    trouble = share.q.isError && !share.q.data ? share.q.error.message : mine.problem;
  const pick = (x: MyProof, yes: boolean) => {
    const next = yes ? [...proofs, x.id] : proofs.filter((n) => n !== x.id);
    if (on && !next.some((n) => mine.all.some((y) => y.id === n)))
      return say('The page is on, so it has to show one thing. Turn it off first');
    void share.change({ proofs: next });
  };
  const turnOn = () => {
    if (lines.length) return void share.change({ on: true });
    say(mine.all.length ? 'Pick at least one thing to show first' : 'Attach something to a line first');
    (choices.current?.querySelector('input:enabled') as HTMLElement | null)?.focus();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      say('Link copied');
    } catch {
      field.current?.select();
      say('Your browser didn’t allow it. Copy the link from the box');
    }
  };
  const fresh = async () => {
    if (!confirm('Get a new address? The old link stops working right away, for everyone who has it.')) return;
    if (await share.change({}, true)) say('This is your new address. The old one is gone');
  };
  return (
    <>
      <div className="desk-strip">
        <div>
          <h1 aria-live="polite">
            {!ready || trouble
              ? 'Your proof page'
              : !on
                ? 'Your proof page is off. Only you can see it'
                : lines.length
                  ? `Your proof page is on. ${here ? 'The link opens it' : 'Anyone with the link can open it'}`
                  : 'Your proof page has nothing to show, so it’s closed'}
          </h1>
          <p>
            <BackTo job={job} />
          </p>
        </div>
        {ready && !trouble && (
          <div className="desk-go">
            <span role="status" className={share.state === 'failed' ? 'alert small' : 'muted small'}>
              {share.state === 'waiting' ? 'Saving' : share.state === 'failed' ? 'Not saved' : ''}
            </span>
            {on && (
              <button className="button" onClick={() => void share.change({ on: false })}>
                Turn it off
              </button>
            )}
            {on && lines.length > 0 ? (
              <button className="button main-action" aria-disabled={!token} onClick={() => token && void copy()}>
                Copy the link
              </button>
            ) : (
              !on && (
                <button className="button main-action" onClick={turnOn}>
                  Turn it on
                </button>
              )
            )}
          </div>
        )}
      </div>
      {share.problem && (
        <p className="problem share-wrong" role="alert">
          That didn’t save, so nothing changed. {share.problem}
        </p>
      )}
      <div className="desk-grid share-grid">
        <Tabs id={job.id} on="proof" />
        <section className="share-side" aria-label="What this page shows">
          {trouble ? (
            <div role="alert">
              <p className="alert">{trouble}</p>
              <button
                className="button slim"
                onClick={() => {
                  mine.again();
                  void share.q.refetch();
                }}
              >
                Try again
              </button>
            </div>
          ) : !ready ? (
            <p role="status">Getting what you attached</p>
          ) : (
            <>
              {mine.all.length > 0 ? (
                <fieldset ref={choices}>
                  <legend>Choose what shows</legend>
                  {still.map((x) => {
                    const text = lineOf(x),
                      no = x.broken
                        ? 'The link stopped working, so nobody is shown it'
                        : !text && 'Its line isn’t on this resume';
                    return (
                      <label key={x.id} className="share-pick">
                        <input
                          type="checkbox"
                          checked={proofs.includes(x.id)}
                          disabled={!!no && !proofs.includes(x.id)}
                          onChange={(e) => pick(x, e.target.checked)}
                        />
                        <span>
                          {x.label}
                          <small className={x.broken ? 'alert' : undefined}>{no || text}</small>
                        </span>
                      </label>
                    );
                  })}
                  {mine.all.some((x) => x.broken) && <Link href={`/write/${id}`}>Replace a link on your resume</Link>}
                  {moved.length > 0 && (
                    <ul className="share-moved">
                      {moved.map((x) => (
                        <li key={x.id}>
                          <Moved x={x} mine={mine} gone={!saidBy(latest, x.fact)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </fieldset>
              ) : (
                <div>
                  <h2>Nothing attached yet</h2>
                  <p>On your resume, pick a line and attach a link, or a person who said yes to being asked.</p>
                  <Link className="button slim" href={`/write/${id}`}>
                    Go to my resume
                  </Link>
                </div>
              )}
              {on && token && (
                <div>
                  <label className="field">
                    Link to your page
                    <input ref={field} readOnly value={link} onFocus={(e) => e.target.select()} />
                  </label>
                  <p className="line">
                    <a href={`/p/${token}`} target="_blank" rel="noopener noreferrer">
                      Open it
                    </a>
                    <button className="link" onClick={() => void fresh()}>
                      Get a new address
                    </button>
                  </p>
                  {here && <p>This copy of Workterm runs on your computer, so the link only opens here.</p>}
                </div>
              )}
              <div>
                <h2>Never shown</h2>
                <p>Your email, phone number and address, or which job you made this for.</p>
                <p>It stays out of search, and nobody records who opens it. Changes to your resume show here too.</p>
              </div>
            </>
          )}
        </section>
        <section className="shared-sheet" aria-label="What others will see">
          {lines.length > 0 ? (
            <Shared name={hide(profile.contact.name)} lines={lines} title="h2" />
          ) : (
            <p className="shared-none">
              {ready && !trouble
                ? 'What you choose shows up here, exactly as others will see it.'
                : 'Your page will show up here.'}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
