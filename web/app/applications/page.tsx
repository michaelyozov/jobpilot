import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Applications } from '../../parts/Applications.tsx';
import { Page } from '../../parts/Bar.tsx';
import { take } from '../../lib/api.ts';
import { engine } from '../../lib/server.ts';
import { NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Applications · ${NAME}` };
export default async function ApplicationsPage() {
  const api = await engine(),
    me = await take(api.me.$get());
  if (!me) redirect('/sign-in?next=/applications');
  return (
    <Page me={me} title="Applications">
      <Applications first={await take(api.applications.$get())} />
    </Page>
  );
}
