import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Applications } from '../../parts/Applications.tsx';
import { Bar } from '../../parts/Bar.tsx';
import { take } from '../../lib/api.ts';
import { engine } from '../../lib/server.ts';
import { NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Applications · ${NAME}` };
export default async function ApplicationsPage() {
  const api = await engine(),
    me = await take(api.me.$get());
  if (!me) redirect('/sign-in?next=/applications');
  const [first, saved] = await Promise.all([
    take(api.applications.$get()),
    me.hasProfile ? take(api.profile.$get()) : null,
  ]);
  return (
    <>
      <Bar me={me} />
      <main className="desk track-desk">
        <Applications first={first} name={saved?.profile.contact.name.trim() ?? ''} />
      </main>
    </>
  );
}
