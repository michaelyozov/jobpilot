import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignIn } from '../../parts/SignIn.tsx';
import { engine } from '../../lib/server.ts';
import { inside } from '../../lib/words.ts';
import { NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Sign in · ${NAME}`, robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; new?: string }> }) {
  const { next, new: fresh } = await searchParams,
    to = next ? inside(next) : null;
  if (await (await (await engine()).me.$get()).json()) redirect(to ?? '/today');
  // Someone sent here from a job is likely new. Someone sent here from their own pages has an account.
  return <SignIn next={to} fresh={!!fresh || /^\/(?:jobs|write)\b/.test(to ?? '')} />;
}
