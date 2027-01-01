import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bar } from '../parts/Bar.tsx';
import { Pitch } from '../parts/Pitch.tsx';
import { example } from '../lib/example.ts';
import { engine } from '../lib/server.ts';

/** For visitors: one real job, one invented student, and the threads between them. */
export default async function Front() {
  const api = await engine(),
    me = await api.me.$get().then((r) => r.json());
  if (me) redirect('/today');
  const [all, real] = await Promise.all([
      api.jobs.$get({ query: { count: '1' } as never }).then((r) => (r.ok ? r.json() : null)),
      example(api).catch(() => null),
    ]),
    total = all && 'total' in all ? all.total : 0;
  return (
    <>
      <Bar me={null} />
      <main className="desk front-page">
        <section className="pitch-say">
          <h1>
            <span>Find a co-op you can take. </span>
            <span>Prove every line you send.</span>
          </h1>
          <div className="line">
            <Link className="button main-action big" href="/jobs">
              See open jobs
            </Link>
            <Link className="button big" href="/sign-in?new=1">
              Make an account
            </Link>
            {total > 1 && <span className="muted">{total.toLocaleString('en-CA')} open in Canada right now</span>}
          </div>
        </section>
        {real && <Pitch job={real.job} pairs={real.pairs} />}
        <footer className="front-foot">
          {real && (
            <p>
              This is a public job post from{' '}
              <a href={real.job.url} target="_blank" rel="noreferrer">
                {real.job.company}
              </a>
              , found on {real.job.sources.map((s) => s.name).join(' and ') || 'their own site'}. They have nothing to
              do with Workterm.
            </p>
          )}
          <p>
            Jobs come from <a href="https://coawp.com">coawp.com</a> (CC BY 4.0) and employers’ own pages. Workterm
            never applies for you.
          </p>
          <p>
            <Link href="/privacy">Privacy</Link>, <Link href="/terms">terms</Link> and{' '}
            <Link href="/reports">reporting a job</Link>
          </p>
        </footer>
      </main>
    </>
  );
}
