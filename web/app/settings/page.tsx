import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Bar } from '../../parts/Bar.tsx';
import { Settings } from '../../parts/Settings.tsx';
import { engine } from '../../lib/server.ts';
import { DESIGN, NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Settings · ${NAME}` };
export default async function SettingsPage() {
  const api = await engine(),
    me = await (await api.me.$get()).json();
  if (!me) redirect('/sign-in?next=/settings');
  const jar = await cookies();
  return (
    <>
      <Bar me={me} />
      <main className="desk">
        <Settings
          me={me}
          design={jar.get('design')?.value ?? DESIGN}
          mode={jar.get('mode')?.value ?? 'auto'}
          sources={await (await api.sources.$get()).json()}
        />
      </main>
    </>
  );
}
