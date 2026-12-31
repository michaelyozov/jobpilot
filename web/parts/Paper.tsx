import Link from 'next/link';
import type { ReactNode } from 'react';
import { Bar } from './Bar.tsx';
import { engine } from '../lib/server.ts';
import '../theme/plain.css';

const ALL = [
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['/reports', 'Reporting a job'],
] as const;
/** A page of plain words. All three are drafts until a lawyer has read them. */
export async function Paper({ at, title, children }: { at: string; title: string; children: ReactNode }) {
  const me = await (await (await engine()).me.$get()).json();
  return (
    <>
      <Bar me={me} />
      <main className="plain-page">
        <p className="plain-draft">Draft from December 31, 2026. A lawyer hasn’t checked it yet.</p>
        <h1>{title}</h1>
        {children}
        <nav aria-label="More pages like this">
          {ALL.filter(([to]) => to !== at).map(([to, name]) => (
            <Link key={to} href={to}>
              {name}
            </Link>
          ))}
        </nav>
      </main>
    </>
  );
}
