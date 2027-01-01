import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Page } from '../../parts/Bar.tsx';
import { Resume } from '../../parts/Resume.tsx';
import { take } from '../../lib/api.ts';
import { engine } from '../../lib/server.ts';
import { NAME } from '../../lib/brand.ts';
import { inside } from '../../lib/words.ts';

export const metadata: Metadata = { title: `Resume · ${NAME}` };
export default async function ResumePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const api = await engine(),
    { next } = await searchParams,
    to = next ? inside(next) : null,
    me = await take(api.me.$get());
  if (!me) redirect(`/sign-in?next=${encodeURIComponent(`/resume${to ? `?next=${to}` : ''}`)}`);
  const [saved, reading] = await Promise.all([take(api.profile.$get()), take(api.profile.reading.$get())]);
  return (
    <Page me={me} title={saved ? 'Your resume' : 'Add your resume'}>
      <Resume who={me.email} saved={saved} reading={reading} next={to} />
    </Page>
  );
}
