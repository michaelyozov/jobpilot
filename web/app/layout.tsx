import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { Providers } from '../parts/Providers.tsx';
import { DESIGN, DESIGNS, MODES, NAME } from '../lib/brand.ts';
import '../theme/base.css';
import '../theme/verdict.css';
import '../theme/paper.css';
import '../theme/today.css';
import '../theme/track.css';
import '../theme/daylight.css';
import '../theme/timetable.css';
import '../theme/evening.css';

export const metadata: Metadata = {
  title: NAME,
  description: 'Internships and co-ops in Canada, with the facts, and an honest resume for each one.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export default async function Layout({ children }: { children: ReactNode }) {
  const jar = await cookies(),
    pick = <T extends string>(all: readonly T[], v: string | undefined, or: T) => all.find((x) => x === v) ?? or,
    mode = pick(MODES, jar.get('mode')?.value, 'auto');
  return (
    <html
      lang="en-CA"
      data-design={pick(DESIGNS, jar.get('design')?.value, DESIGN)}
      data-mode={mode === 'auto' ? undefined : mode}
    >
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
