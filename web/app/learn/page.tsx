import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Bar } from '../../parts/Bar.tsx';
import { Learn } from '../../parts/Learn.tsx';
import { take } from '../../lib/api.ts';
import { NAME } from '../../lib/brand.ts';
import { engine } from '../../lib/server.ts';

export const metadata: Metadata = { title: `What to learn next · ${NAME}` };
export default async function LearnPage() {
  const me = await take((await engine()).me.$get());
  if (!me) redirect('/sign-in?next=/learn');
  return (
    <>
      <Bar me={me} />
      <main className="desk">
        <Learn hasProfile={me.hasProfile} />
      </main>
    </>
  );
}
