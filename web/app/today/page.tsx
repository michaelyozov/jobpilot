import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AREAS } from '../../../server/areas.ts';
import { Bar } from '../../parts/Bar.tsx';
import { Today } from '../../parts/Today.tsx';
import { take, type JobCard } from '../../lib/api.ts';
import { NAME } from '../../lib/brand.ts';
import { questions } from '../../lib/questions.ts';
import { engine } from '../../lib/server.ts';
import { calm, dateIn, things, visit, type Facts, type Thing } from '../../lib/today.ts';
import { nextTerms } from '../../lib/words.ts';

export const metadata: Metadata = { title: `Today · ${NAME}` };
const PAGE = 100,
  /** The newest thousand is plenty to find three. What closes soon is asked for on its own. */
  PAGES = 10;
type Api = Awaited<ReturnType<typeof engine>>;
async function openJobs(api: Api): Promise<{ jobs: JobCard[]; total: number }> {
  const get = (q: Record<string, string>) =>
      take(api.jobs.$get({ query: { count: String(PAGE), ...q } as never })) as Promise<{
        jobs: JobCard[];
        total: number;
      }>,
    [first, soon] = await Promise.all([get({}), get({ sort: 'closing' })]),
    more = Math.min(Math.ceil(first.total / PAGE), PAGES) - 1,
    rest = await Promise.all(
      Array.from({ length: Math.max(0, more) }, (_, i) => get({ from: String((i + 1) * PAGE) })),
    ),
    seen = new Map([first, ...rest, soon].flatMap((p) => p.jobs).map((j) => [j.id, j]));
  return { jobs: [...seen.values()], total: first.total };
}
/** What closes soon is proven by the sentence in the post, which only the whole job has. */
async function proven(api: Api, all: Thing[]): Promise<Thing[]> {
  return Promise.all(
    all.map(async (t) => {
      if (t.kind !== 'closing') return t;
      const f = await take(api.jobs[':id'].$get({ param: { id: String(t.job.id) } })).then(
        (j) => j.facts.deadline,
        () => null,
      );
      return f
        ? {
            ...t,
            proof: {
              text: f.quote,
              hit: dateIn(f.quote, f.value),
              where: /^Listed as/.test(f.quote) ? 'From the list this job is on' : `From ${t.job.company}’s post`,
              own: false,
            },
          }
        : t;
    }),
  );
}
async function Letter({ hasProfile }: { hasProfile: boolean }) {
  const api = await engine(),
    [tracked, setup, saved, reading, { jobs, total }, jar] = await Promise.all([
      take(api.applications.$get()),
      take(api.setup.$get()).then((s) => s.setup),
      hasProfile ? take(api.profile.$get()) : null,
      take(api.profile.reading.$get()),
      openJobs(api),
      cookies(),
    ]),
    now = new Date(),
    { since, keep } = visit(jar.get('seen')?.value, now, Math.max(0, ...jobs.map((j) => j.id))),
    facts: Facts = {
      today: tracked.today,
      applications: tracked.all,
      jobs,
      setup,
      questions: questions([...AREAS], nextTerms(now)),
      hasProfile,
      toCheck: reading?.state === 'done' && !!reading.read,
      since,
    };
  return (
    <Today
      name={saved?.profile.contact.name.trim().split(/\s+/)[0] ?? ''}
      date={new Date(`${tracked.today}T12:00Z`).toLocaleDateString('en-CA', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      })}
      today={tracked.today}
      things={await proven(api, things(facts))}
      open={total}
      setup={setup}
      questions={facts.questions}
      quiet={calm(since)}
      keep={keep}
    />
  );
}
export default async function TodayPage() {
  const me = await take((await engine()).me.$get());
  if (!me) redirect('/sign-in?next=/today');
  return (
    <>
      <Bar me={me} />
      <main className="desk">
        <Suspense
          fallback={
            <div className="leaf letter waiting" role="status">
              <span className="sr">Looking at your day</span>
              <i />
              <i />
              <i />
            </div>
          }
        >
          <Letter hasProfile={me.hasProfile} />
        </Suspense>
      </main>
    </>
  );
}
