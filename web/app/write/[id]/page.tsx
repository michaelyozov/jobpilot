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
  searchParams: Promise<{ letter?: string; proof?: string; notes?: string }>;
}) {
  const { id } = await params,
    want = await searchParams,
    view = want.letter ? 'letter' : want.proof ? 'proof' : want.notes ? 'notes' : 'resume',
    letter = view === 'letter',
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
  // The page can still ask for these itself, so it opens without them.
  const proofs = letter ? undefined : await take(api.proofs.$get()).catch(() => undefined),
    share = view === 'proof' ? await take(api.jobs[':id'].share.$get({ param })).catch(() => undefined) : undefined;
  return (
    <Write
      key={view}
      job={job}
      me={me}
      view={view}
      resume={letter ? null : await take(api.jobs[':id'].resume.$get({ param }))}
      first={letter ? await take(api.jobs[':id'].letter.$get({ param })) : null}
      profile={saved.profile}
      today={new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'long' })}
      proofs={proofs}
      share={share}
    />
  );
}
