'use client';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, CalendarDays, FileText, Search, Settings2, SquareKanban } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, take, type Me } from '../lib/api.ts';

export const useMe = (first?: Me) =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => take(api.me.$get()),
    ...(first !== undefined && { initialData: first }),
  });
export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Workterm">
      work<i>term</i>
    </Link>
  );
}
const TABS = [
  ['/today', 'Today', CalendarDays],
  ['/jobs', 'Jobs', Briefcase],
  ['/applications', 'Applications', SquareKanban],
  ['/resume', 'Resume', FileText],
  ['/settings', 'Settings', Settings2],
] as const;

export function Bar({ me: first, search }: { me: Me; search?: { value: string; set: (v: string) => void } }) {
  const path = usePathname(),
    router = useRouter(),
    { data: me } = useMe(first),
    box = useRef<HTMLInputElement>(null),
    [typed, setTyped] = useState('');
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) {
        e.preventDefault();
        box.current?.focus();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    <header className="bar">
      <Brand />
      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (!search) router.push(`/jobs?q=${encodeURIComponent(typed)}`);
          else box.current?.blur();
        }}
      >
        <Search size={18} aria-hidden />
        <input
          ref={box}
          type="search"
          name="q"
          autoComplete="off"
          aria-label="Search jobs"
          placeholder="Job, company, skill or place"
          value={search?.value ?? typed}
          onChange={(e) => (search?.set ?? setTyped)(e.target.value)}
        />
      </form>
      <nav className="nav" aria-label="Main">
        {TABS.filter(([to]) => me || to === '/jobs').map(([to, name, Icon]) => (
          <Link key={to} href={to} aria-current={path.startsWith(to) ? 'page' : undefined}>
            <Icon size={18} aria-hidden />
            {name}
          </Link>
        ))}
        {!me && (
          <Link href="/sign-in">
            <span>Sign in</span>
          </Link>
        )}
      </nav>
    </header>
  );
}
export function Page({
  me,
  title,
  aside,
  children,
}: {
  me: Me;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <Bar me={me} />
      <main className="page">
        <div className="page-head">
          <h1>{title}</h1>
          {aside}
        </div>
        {children}
      </main>
    </>
  );
}
