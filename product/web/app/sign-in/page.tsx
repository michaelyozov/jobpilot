import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignIn } from '../../parts/SignIn.tsx';
import { engine } from '../../lib/server.ts';
import { NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Sign in · ${NAME}`, robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; new?: string }> }) {
  const { next, new: fresh } = await searchParams, to = next && /^\/(?![/\\])[\w/?=&%-]*$/.test(next) ? next : '/jobs'; if (await (await (await engine()).me.$get()).json()) redirect(to);
  return <SignIn next={to} fresh={!!fresh || !!next} />;
}
