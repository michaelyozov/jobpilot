import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AREAS } from '../../../server/areas.ts';
import { Bar } from '../../parts/Bar.tsx';
import { FirstRun, Setup } from '../../parts/Setup.tsx';
import { take } from '../../lib/api.ts';
import { engine } from '../../lib/server.ts';
import { NAME } from '../../lib/brand.ts';
import { inside, nextTerms } from '../../lib/words.ts';

export const metadata: Metadata = { title: `About you · ${NAME}` };
export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; new?: string; resume?: string }>;
}) {
  const api = await engine(),
    me = await take(api.me.$get()),
    { next, new: fresh, resume } = await searchParams,
    back = inside(next ?? '');
  if (!me) redirect('/sign-in?next=/setup');
  const { setup: first } = await take(api.setup.$get()),
    places = [...AREAS],
    terms = nextTerms(new Date());
  if (!fresh)
    return (
      <>
        <Bar me={me} />
        <main className="desk">
          <Setup first={first} places={places} terms={terms} next={back ?? '/today'} />
        </main>
      </>
    );
  const [profile, reading] = await Promise.all([take(api.profile.$get()), take(api.profile.reading.$get())]);
  return (
    <>
      <Bar me={me} />
      <main className="desk">
        <FirstRun
          first={first}
          places={places}
          terms={terms}
          profile={profile}
          reading={reading}
          later={resume === 'later'}
          next={back ?? '/jobs?take=yes'}
        />
      </main>
    </>
  );
}
