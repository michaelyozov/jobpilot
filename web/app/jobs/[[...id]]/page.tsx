import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { Jobs } from '../../../parts/Jobs.tsx';
import { take, type Trouble } from '../../../lib/api.ts';
import { opening } from '../../../lib/opening.ts';
import { engine } from '../../../lib/server.ts';
import { NAME, PAGE } from '../../../lib/brand.ts';

interface Props {
  params: Promise<{ id?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}
const load = cache(async (id: string) => {
  const r = await (await engine()).jobs[':id'].$get({ param: { id } });
  return r.ok ? await r.json() : null;
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params,
    j = id?.[0] ? await load(id[0]) : null;
  if (!j || 'problem' in j) return { title: `Internships and co-ops in Canada · ${NAME}` };
  return {
    title: `${j.title} at ${j.company} · ${NAME}`,
    description: [
      j.locations.join(' or '),
      j.facts.pay?.value,
      j.facts.term?.value,
      j.deadline && `apply by ${j.deadline}`,
    ]
      .filter(Boolean)
      .join(', '),
    robots: j.closed ? { index: false } : undefined,
  };
}
export default async function Page({ params, searchParams }: Props) {
  const { id } = await params,
    asked = await searchParams,
    api = await engine();
  if (id && (id.length > 1 || !/^\d{1,9}$/.test(id[0]!))) notFound();
  const query = Object.fromEntries(
    Object.entries(asked).filter((e): e is [string, string] => typeof e[1] === 'string'),
  );
  const [list, me] = await Promise.all([
    take(api.jobs.$get({ query: { ...query, from: '0', count: String(PAGE) } as never })).catch((e: Trouble) => {
      if (e.status === 400) redirect(id?.[0] ? `/jobs/${id[0]}` : '/jobs');
      throw e;
    }),
    api.me.$get().then((r) => r.json()),
  ]);
  const first = opening(list.jobs),
    want = id?.[0] ?? (first ? String(first.id) : null),
    job = want ? await load(want) : null;
  if (id && !job) notFound();
  // What they said about themselves and their resume sit next to the post, so both come with the page.
  const [setup, profile] = me
    ? await Promise.all([
        take(api.setup.$get()).then(
          (r) => r.setup,
          () => null,
        ),
        me.hasProfile ? take(api.profile.$get()).catch(() => null) : null,
      ])
    : [null, null];
  return <Jobs first={list} firstJob={job && !('problem' in job) ? job : null} me={me} about={{ setup, profile }} />;
}
