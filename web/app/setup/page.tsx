import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AREAS } from '../../../server/areas.ts';
import { Page } from '../../parts/Bar.tsx';
import { Setup } from '../../parts/Setup.tsx';
import { take } from '../../lib/api.ts';
import { engine } from '../../lib/server.ts';
import { NAME } from '../../lib/brand.ts';
import { inside, nextTerms } from '../../lib/words.ts';

export const metadata: Metadata = { title: `About you · ${NAME}` };
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const api = await engine(),
    me = await (await api.me.$get()).json(),
    next = inside((await searchParams).next ?? '') ?? '/jobs';
  if (!me) redirect(`/sign-in?next=/setup`);
  return (
    <Page me={me} title="About you">
      <Setup
        first={(await take(api.setup.$get())).setup}
        places={[...AREAS]}
        terms={nextTerms(new Date())}
        next={next}
      />
    </Page>
  );
}
