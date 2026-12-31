import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bar } from '../parts/Bar.tsx';
import { JobView } from '../parts/JobView.tsx';
import { Logo } from '../parts/Logo.tsx';
import { engine } from '../lib/server.ts';
import { place } from '../lib/words.ts';

/** For visitors: the real product with real jobs, and nothing to sign up for yet. */
export default async function Front() {
  const api = await engine(),
    [me, list] = await Promise.all([
      api.me.$get().then((r) => r.json()),
      api.jobs.$get({ query: { pay: 'yes', count: '24' } as never }).then((r) => (r.ok ? r.json() : null)),
    ]);
  if (me) redirect('/jobs');
  const jobs = list && 'jobs' in list ? list.jobs : [],
    all = await api.jobs.$get({ query: { count: '1' } as never }).then((r) => (r.ok ? r.json() : null)),
    total = all && 'total' in all ? all.total : 0;
  const star = [...jobs].sort(
      (a, b) =>
        Number(!!b.logo) +
        Number(b.hue !== null) +
        Number(!!b.term) +
        Number(!!b.work) -
        Number(!!a.logo) -
        Number(a.hue !== null) -
        Number(!!a.term) -
        Number(!!a.work),
    )[0],
    got = star
      ? await api.jobs[':id'].$get({ param: { id: String(star.id) } }).then((r) => (r.ok ? r.json() : null))
      : null;
  return (
    <>
      <Bar me={null} />
      <main className="front">
        <section className="front-top">
          <h1>Find a co-op that is really open. Send a resume that is really you.</h1>
          <p>
            {total
              ? `${total.toLocaleString('en-CA')} open student jobs in Canada, checked every hour.`
              : 'Student jobs in Canada, checked every hour.'}{' '}
            Every fact shows the sentence it came from. Every resume line traces back to something you did.
          </p>
          <div className="line">
            <Link className="button main-action big" href="/jobs">
              See open jobs
            </Link>
            <Link className="button big" href="/sign-in?new=1">
              Make an account
            </Link>
          </div>
        </section>
        {got && !('problem' in got) && (
          <section className="front-real" aria-label="A real job from today">
            <div className="front-list">
              {jobs
                .filter((j) => j.id !== got.id)
                .slice(0, 7)
                .map((j) => (
                  <Link key={j.id} className="row" href={`/jobs/${j.id}`}>
                    <Logo src={j.logo} name={j.company} />
                    <span className="row-main">
                      <span className="row-title">{j.title}</span>
                      <span className="row-sub">
                        {j.company} · {place(j.locations)}
                      </span>
                    </span>
                    <span className="row-end">{j.pay?.replace(' an hour', '/h').replace(/ \(.*/, '')}</span>
                  </Link>
                ))}
              <Link className="link more" href="/jobs?pay=yes">
                All jobs that state their pay
              </Link>
            </div>
            <div className="front-job">
              <JobView job={got} />
            </div>
          </section>
        )}
        <footer className="front-end muted small">
          Jobs come from <a href="https://coawp.com">coawp.com</a> (CC BY 4.0) and employers’ own job pages. Workterm
          never applies for you, and never shows a number it can’t explain.
        </footer>
      </main>
    </>
  );
}
