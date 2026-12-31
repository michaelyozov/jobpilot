import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Shared } from '../../../parts/Shared.tsx';
import { take, Trouble } from '../../../lib/api.ts';
import { engine } from '../../../lib/server.ts';

type Props = { params: Promise<{ token: string }> };
const shared = cache(async (token: string) => {
  const api = await engine();
  try {
    return await take(api.shared[':token'].$get({ param: { token } }));
  } catch (e) {
    if (e instanceof Trouble && [400, 404].includes(e.status)) return null;
    throw e;
  }
});
/** Kept out of search, and the links on it don't say where they were opened from. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await shared((await params).token);
  return {
    title: s ? s.name : 'Nothing here',
    description: s ? `What ${s.name} did, and what shows it.` : null,
    robots: { index: false, follow: false, noarchive: true },
    referrer: 'no-referrer',
  };
}
export default async function ProofPage({ params }: Props) {
  const s = await shared((await params).token);
  if (!s) notFound();
  return (
    <main className="shared-page">
      <div className="shared-sheet">
        <Shared {...s} />
      </div>
    </main>
  );
}
