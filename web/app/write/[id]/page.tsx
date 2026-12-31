import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Write } from '../../../parts/Write.tsx';
import { take } from '../../../lib/api.ts';
import { engine } from '../../../lib/server.ts';
import { NAME } from '../../../lib/brand.ts';

export const metadata: Metadata = { title: `Write for a job · ${NAME}` };
export default async function WritePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ letter?: string }>;
}) {
  const { id } = await params,
    letter = !!(await searchParams).letter,
    api = await engine(),
    param = { id };
  if (!/^\d{1,9}$/.test(id)) notFound();
  const me = await take(api.me.$get());
  if (!me) redirect(`/sign-in?next=/write/${id}`);
  if (!me.hasProfile) redirect(`/resume?next=/write/${id}`);
  const r = await api.jobs[':id'].$get({ param });
  if (!r.ok) notFound();
  const job = await take(Promise.resolve(r)),
    saved = await take(api.profile.$get());
  if (!saved) redirect(`/resume?next=/write/${id}`);
  return (
    <Write
      key={letter ? 'letter' : 'resume'}
      job={job}
      me={me}
      letter={letter}
      resume={letter ? null : await take(api.jobs[':id'].resume.$get({ param }))}
      first={letter ? await take(api.jobs[':id'].letter.$get({ param })) : null}
      profile={saved.profile}
      today={new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'long' })}
    />
  );
}
