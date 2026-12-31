'use client';
import { Bookmark, Check } from 'lucide-react';
import Link from 'next/link';
import type { Job, Me } from '../lib/api.ts';
import { STAGE } from '../lib/tracking.ts';
import { useTracking } from './Applications.tsx';

/** The one clear next thing to do with a job, then saving it and saying you applied. */
export function Actions({ job, me }: { job: Job; me: Me }) {
  const { change, remove, say } = useTracking(),
    id = job.id,
    s = job.stage;
  if (!me)
    return (
      <Link className="button main-action" href={`/sign-in?next=/jobs/${id}`}>
        See how you match
      </Link>
    );
  return (
    <>
      {me.hasProfile ? (
        <Link className="button main-action" href={`/write/${id}`}>
          Make my resume
        </Link>
      ) : (
        <Link className="button main-action" href={`/resume?next=/jobs/${id}`}>
          See how you match
        </Link>
      )}
      {s && s !== 'saved' ? (
        <Link className="button on" href="/applications">
          <Check size={16} aria-hidden />
          {STAGE[s]}
        </Link>
      ) : (
        <>
          <button
            className={s ? 'button on' : 'button'}
            aria-pressed={!!s}
            onClick={() => {
              if (s) {
                say('Taken off your list');
                remove(id);
              } else {
                change(id, { stage: 'saved' });
                say('Saved to Applications');
              }
            }}
          >
            <Bookmark size={16} aria-hidden />
            {s ? 'Saved' : 'Save'}
          </button>
          <button
            className="button"
            onClick={() => {
              change(id, { stage: 'applied' });
              say('Marked as applied today', () => change(id, { stage: 'saved', appliedOn: null }));
            }}
          >
            I applied
          </button>
        </>
      )}
    </>
  );
}
