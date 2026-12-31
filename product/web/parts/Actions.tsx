'use client';
import Link from 'next/link';
import type { Job, Me } from '../lib/api.ts';

/** The one clear next thing to do with a job. */
export function Actions({ job, me }: { job: Job; me: Me }) {
  if (!me) return <Link className="button main-action" href={`/sign-in?next=/jobs/${job.id}`}>See how you match</Link>;
  if (!me.hasProfile) return <Link className="button main-action" href={`/resume?next=/jobs/${job.id}`}>See how you match</Link>;
  return <Link className="button main-action" href={`/write/${job.id}`}>Make my resume</Link>;
}
