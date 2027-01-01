import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Bar } from '../../parts/Bar.tsx';
import { Start } from '../../parts/Start.tsx';
import { take } from '../../lib/api.ts';
import { NAME } from '../../lib/brand.ts';
import { engine } from '../../lib/server.ts';
import { inside } from '../../lib/words.ts';

export const metadata: Metadata = { title: `Start here · ${NAME}` };
export default async function StartPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const api = await engine(),
    { next } = await searchParams,
    to = next ? inside(next) : null,
    me = await take(api.me.$get());
  if (!me) redirect('/sign-in?next=/start');
  const [starters, saved] = await Promise.all([take(api.starters.$get()), take(api.profile.$get())]);
  return (
    <>
      <Bar me={me} />
      <main className="desk">
        <Start starters={starters} named={!!saved?.profile.contact.name} who={me.email} next={to} />
      </main>
    </>
  );
}
