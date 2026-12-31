'use client';
import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Bookmark, Check, ExternalLink, X } from 'lucide-react';
import Link from 'next/link';
import { useRef } from 'react';
import { api, take, type Job, type JobCard, type JobList, type Me } from '../lib/api.ts';
import { STAGE, type StageName } from '../lib/tracking.ts';
import { useSay } from './Providers.tsx';

type Kept = Pick<JobCard, 'id' | 'stage'>;
/** Notes and dates of jobs taken off the list in this visit, so putting one back brings them along. */
const notes = new Map<number, object>();
/** Changes where a job is on your list. It shows at once, and goes back with the reason if saving fails. */
export function useKeep() {
  const client = useQueryClient(),
    say = useSay();
  const show = (id: number, stage: StageName | null) => {
    client.setQueryData<Job>(['job', id], (j) => j && { ...j, stage });
    client.setQueriesData<InfiniteData<JobList, number>>(
      { queryKey: ['jobs'] },
      (l) =>
        l && {
          ...l,
          pages: l.pages.map((p) => ({ ...p, jobs: p.jobs.map((j) => (j.id === id ? { ...j, stage } : j)) })),
        },
    );
  };
  const keep = useMutation({
    scope: { id: 'track' },
    mutationFn: async ({ job, to }: { job: Kept; to: StageName | null }): Promise<unknown> => {
      const param = { id: String(job.id) };
      if (to) {
        const json = { ...notes.get(job.id), stage: to, ...(to === 'saved' && { appliedOn: null }) };
        return take(api.applications[':id'].$put({ param, json }));
      }
      const mine = (await take(api.applications.$get())).all.find((a) => a.jobId === job.id);
      if (mine) {
        const { nextStep, nextOn, notes: text, seenCount } = mine;
        notes.set(job.id, { nextStep, nextOn, notes: text, seenCount });
      }
      return take(api.applications[':id'].$delete({ param }));
    },
    onError: (e, { job }) => {
      show(job.id, job.stage);
      say(`That didn’t save. ${e.message}`);
    },
    onSuccess: (_, { job, to }) => void (to && notes.delete(job.id)),
    onSettled: () => void client.invalidateQueries({ queryKey: ['applications'] }),
  });
  return (job: Kept, to: StageName | null) => {
    // An older answer still on its way would put the old state back for a moment.
    void client.cancelQueries({ queryKey: ['job', job.id] });
    void client.cancelQueries({ queryKey: ['jobs'] });
    show(job.id, to);
    keep.mutate({ job: { id: job.id, stage: job.stage }, to });
  };
}
const back = (id: number) => `next=/jobs/${id}`;
export interface Doing {
  save: () => void;
  skip: () => void;
  apply: () => void;
  /** Set when there is a question on the page to answer. */
  answer: (() => void) | null;
}
/** The one clear next thing, with skip and save beside it. On a phone this sits under the thumb. */
export function Actions({ job, me, on, skipped }: { job: Job; me: Me; on: Doing; skipped: boolean }) {
  const s = job.stage,
    unread = job.detail !== 'read',
    cannot = job.verdict?.answer === 'cannot' || job.closed;
  return (
    <div className="actions">
      {!cannot && (
        <button className="button" onClick={on.skip} aria-keyshortcuts="x">
          <X size={16} aria-hidden />
          {skipped ? 'Bring back' : 'Skip'} <kbd aria-hidden>X</kbd>
        </button>
      )}
      {s && s !== 'saved' ? (
        <Link className="button on" href="/applications">
          <Check size={16} aria-hidden />
          {STAGE[s]}
        </Link>
      ) : (
        me && (
          <button
            className={s ? 'button on saved' : 'button'}
            aria-pressed={!!s}
            aria-keyshortcuts="s"
            onClick={on.save}
          >
            <Bookmark size={16} aria-hidden />
            {s ? 'Saved' : 'Save'} <kbd aria-hidden>S</kbd>
          </button>
        )
      )}
      {cannot ? (
        <button className="button main-action" onClick={on.skip} aria-keyshortcuts="x">
          {skipped ? 'Bring it back' : 'Skip to the next one'} <kbd aria-hidden>X</kbd>
        </button>
      ) : !me ? (
        <Link className="button main-action" href={`/sign-in?${back(job.id)}`}>
          See how you match
        </Link>
      ) : on.answer ? (
        <button className="button main-action" onClick={on.answer}>
          Answer {job.verdict!.reasons.length > 1 ? 'them' : 'it'}
        </button>
      ) : unread ? (
        <a className="button main-action" href={job.url} target="_blank" rel="noreferrer">
          Open the post <ExternalLink size={15} aria-hidden />
        </a>
      ) : me.hasProfile ? (
        <Link className="button main-action" href={`/write/${job.id}`}>
          Make my resume
        </Link>
      ) : (
        <Link className="button main-action" href={`/resume?${back(job.id)}`}>
          See how you match
        </Link>
      )}
    </div>
  );
}
/** What isn't the main thing right now, but still has to be within reach. */
export function AlsoDo({ job, me, on }: { job: Job; me: Me; on: Pick<Doing, 'apply' | 'answer'> }) {
  const unread = job.detail !== 'read',
    cannot = job.verdict?.answer === 'cannot' || job.closed,
    main = !cannot && !on.answer && !unread;
  return (
    <div className="also">
      {(cannot || on.answer || !unread) && (
        <a href={job.url} target="_blank" rel="noreferrer">
          Open the post <ExternalLink size={14} aria-hidden />
        </a>
      )}
      {me?.hasProfile && !main && <Link href={`/write/${job.id}`}>Make my resume{cannot ? ' anyway' : ''}</Link>}
      {me && !me.hasProfile && !main && <Link href={`/resume?${back(job.id)}`}>See how you match</Link>}
      {!me && !main && <Link href={`/sign-in?${back(job.id)}`}>See how you match</Link>}
      {me && (!job.stage || job.stage === 'saved') && (
        <button className="link" onClick={on.apply}>
          I applied
        </button>
      )}
    </div>
  );
}
const FAR = 84;
/** Swipe right to save, left to skip. The buttons on the job do the same. Up and down still scrolls. */
export function useSwipe(act: (way: 'save' | 'skip', el: HTMLElement) => void) {
  const at = useRef<{ x: number; y: number; el: HTMLElement; on: boolean } | null>(null),
    swiped = useRef(-1000);
  const end = (go: boolean, x = 0) => {
    const d = at.current;
    at.current = null;
    if (!d?.on) return;
    swiped.current = performance.now();
    d.el.style.removeProperty('--drag');
    delete d.el.dataset.swipe;
    if (go && Math.abs(x - d.x) >= FAR) act(x > d.x ? 'save' : 'skip', d.el);
  };
  return {
    /** True right after a swipe, so letting go doesn't also open the job. */
    justSwiped: () => performance.now() - swiped.current < 400,
    onTouchStart: (e: React.TouchEvent) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-swipes]'),
        t = e.touches[0]!;
      // The edges belong to the browser's own "go back".
      if (!el || e.touches.length > 1 || t.clientX < 24 || t.clientX > innerWidth - 24) return;
      if ((e.target as Element).closest('input, textarea, select')) return;
      at.current = { x: t.clientX, y: t.clientY, el, on: false };
    },
    onTouchMove: (e: React.TouchEvent) => {
      const d = at.current,
        t = e.touches[0]!;
      if (!d) return;
      const x = t.clientX - d.x,
        y = t.clientY - d.y;
      if (!d.on) {
        if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) at.current = null;
        if (Math.abs(x) < 14 || Math.abs(x) < Math.abs(y) * 1.5) return;
        d.on = true;
      }
      d.el.style.setProperty('--drag', `${x}px`);
      d.el.dataset.swipe = `${x > 0 ? 'save' : 'skip'}${Math.abs(x) >= FAR ? ' far' : ''}`;
    },
    onTouchEnd: (e: React.TouchEvent) => end(true, e.changedTouches[0]!.clientX),
    onTouchCancel: () => end(false),
  };
}
