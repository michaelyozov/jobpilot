'use client';
import { keepPreviousData, useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowLeft, ChevronDown, X } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, take, type Job, type JobCard, type JobList, type Me } from '../lib/api.ts';
import { ago, age, day, daysTo, place } from '../lib/words.ts';
import { PAGE } from '../lib/brand.ts';
import { Bar, useMe } from './Bar.tsx';
import { Actions } from './Actions.tsx';
import { JobView } from './JobView.tsx';
import { Match } from './Match.tsx';
import { VerdictLine } from './Verdict.tsx';
import { Logo, tint } from './Logo.tsx';

const AREAS = [
  'GTA',
  'Ontario',
  'Quebec',
  'British Columbia',
  'Alberta',
  'Manitoba',
  'Saskatchewan',
  'Atlantic Canada',
  'Waterloo Region',
  'Greater Vancouver',
  'Ottawa',
  'Montreal',
  'Remote',
];
const PICKS = [
  [
    'sort',
    'Newest first',
    [
      ['closing', 'Closing soon'],
      ['match', 'Best match'],
    ],
  ],
  ['place', 'Anywhere in Canada', AREAS.map((a) => [a, a])],
  [
    'term',
    'Any term',
    [
      ['Winter 2027', 'Winter 2027'],
      ['Summer 2027', 'Summer 2027'],
      ['Fall 2027', 'Fall 2027'],
    ],
  ],
  [
    'months',
    'Any length',
    [
      ['4', '4 months'],
      ['8', '8 months'],
      ['12', '12 months'],
      ['16', '16 months'],
    ],
  ],
  [
    'work',
    'Any work type',
    [
      ['In person', 'In person'],
      ['Hybrid', 'Hybrid'],
      ['Remote', 'Remote'],
    ],
  ],
  ['pay', 'Any pay', [['yes', 'Pay is stated']]],
  ['take', 'Any job', [['yes', 'Only jobs I can take']]],
] as const;
type Filters = Partial<Record<'q' | 'sort' | 'place' | 'term' | 'months' | 'work' | 'pay' | 'take', string>>;
const KEYS = ['q', 'sort', 'place', 'term', 'months', 'work', 'pay', 'take'] as const;
const read = (s: URLSearchParams): Filters =>
  Object.fromEntries(KEYS.flatMap((k) => (s.get(k) ? [[k, s.get(k)!]] : [])));
const ask = (f: Filters, from: number) =>
  take(api.jobs.$get({ query: { ...f, from: String(from), count: String(PAGE) } as never }));

function RowEnd({ j }: { j: JobCard }) {
  const left = j.deadline ? daysTo(j.deadline) : null;
  return (
    <span className="row-end" suppressHydrationWarning>
      {left !== null && left >= 0 ? (
        <span className={left < 8 ? 'alert' : ''}>
          {left === 0 ? 'Closes today' : left === 1 ? 'Closes tomorrow' : `Closes ${day(j.deadline!)}`}
        </span>
      ) : (
        <span>{age(j.postedAt)}</span>
      )}
      <span className={j.stage && j.stage !== 'saved' ? '' : 'fit'}>
        {j.stage && j.stage !== 'saved'
          ? 'Applied'
          : j.match
            ? `${j.match.met} of ${j.match.of}`
            : j.stage === 'saved'
              ? 'Saved'
              : ''}
      </span>
    </span>
  );
}
export function Jobs({ first, firstJob, me: firstMe }: { first: JobList; firstJob: Job | null; me: Me }) {
  const params = useSearchParams(),
    path = usePathname(),
    chosen = Number(path.split('/')[2]) || null,
    { data: me } = useMe(firstMe);
  const [filters, setFilters] = useState<Filters>(() => read(new URLSearchParams(params))),
    later = useDeferredValue(filters),
    start = useRef(JSON.stringify(filters)),
    [born] = useState(() => Date.now());
  const list = useInfiniteQuery({
    queryKey: ['jobs', later],
    queryFn: ({ pageParam }) => ask(later, pageParam),
    initialPageParam: 0,
    getNextPageParam: (_: JobList, all: JobList[]) => {
      const n = all.reduce((t, p) => t + p.jobs.length, 0);
      return n < all[0]!.total ? n : undefined;
    },
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
    ...(JSON.stringify(later) === start.current && {
      initialData: { pages: [first], pageParams: [0] } as InfiniteData<JobList, number>,
      initialDataUpdatedAt: born,
    }),
  });
  // A job that moved between two pages while the list was loading shows only once.
  const seen = new Set<number>(),
    rows = (list.data?.pages ?? []).flatMap((p) => p.jobs).filter((j) => !seen.has(j.id) && seen.add(j.id)),
    total = list.data?.pages[0]?.total ?? 0,
    id = chosen ?? rows[0]?.id ?? null;
  const job = useQuery({
    queryKey: ['job', id],
    queryFn: () => take(api.jobs[':id'].$get({ param: { id: String(id) } })),
    enabled: id !== null,
    placeholderData: (old) => old,
    ...(firstJob?.id === id && { initialData: firstJob, initialDataUpdatedAt: born }),
  });

  const go = (f: Filters, to: number | null, push = false) => {
    const q = new URLSearchParams(f as Record<string, string>).toString();
    history[push ? 'pushState' : 'replaceState'](null, '', `/jobs${to ? `/${to}` : ''}${q ? `?${q}` : ''}`);
  };
  const change = (k: keyof Filters, v: string) => {
    const f = { ...filters };
    if (v) f[k] = v;
    else delete f[k];
    setFilters(f);
    go(f, null);
    box.current?.scrollTo(0, 0);
  };
  useEffect(() => {
    const back = () => setFilters(read(new URLSearchParams(location.search)));
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);

  // Anything picked or typed before the page was ready is already on screen, but nobody was listening yet.
  useLayoutEffect(() => {
    const f = { ...filters };
    let early = false;
    for (const e of document.querySelectorAll<HTMLSelectElement | HTMLInputElement>('.filters select, .search input')) {
      const k = e.name as keyof Filters;
      if (!KEYS.includes(k) || e.value === (filters[k] ?? '')) continue;
      early = true;
      if (e.value) f[k] = e.value;
      else delete f[k];
    }
    if (early) {
      setFilters(f);
      go(f, null);
    }
  }, []);
  const box = useRef<HTMLDivElement>(null),
    pane = useRef<HTMLDivElement>(null),
    [height, setHeight] = useState(57);
  useLayoutEffect(() => {
    const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row'));
    if (h) setHeight(h);
  }, []);
  const view = useVirtualizer({
      count: rows.length,
      getScrollElement: () => box.current,
      estimateSize: () => height,
      overscan: 8,
      initialRect: { width: 400, height: 760 },
    }),
    items = view.getVirtualItems(),
    last = items.at(-1)?.index ?? 0;
  useEffect(() => view.measure(), [height, view]);
  useEffect(() => {
    if (last >= rows.length - 10 && list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
  }, [last, rows.length, list]);
  useEffect(() => {
    pane.current?.scrollTo(0, 0);
  }, [id]);
  const move = (by: number) => {
    const at = rows.findIndex((r) => r.id === id),
      next = rows[Math.min(rows.length - 1, Math.max(0, at + by))];
    if (!next) return;
    go(filters, next.id);
    view.scrollToIndex(rows.indexOf(next));
    requestAnimationFrame(() =>
      box.current?.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus({ preventScroll: true }),
    );
  };
  const narrowed = KEYS.some((k) => k !== 'sort' && filters[k]);

  return (
    <>
      <Bar me={firstMe} search={{ value: filters.q ?? '', set: (v) => change('q', v) }} />
      <div className="filters" role="group" aria-label="Sort and filter">
        {PICKS.filter(([k]) => k !== 'take' || me?.hasProfile || me?.hasSetup).map(([k, name, options]) => (
          <label key={k} className={filters[k] ? 'pick set' : 'pick'}>
            <span className="sr">{k === 'sort' ? 'Sort' : name}</span>
            <select name={k} autoComplete="off" value={filters[k] ?? ''} onChange={(e) => change(k, e.target.value)}>
              <option value="">{name}</option>
              {options
                .filter(([v]) => v !== 'match' || me?.hasProfile)
                .map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
            </select>
            <ChevronDown size={14} aria-hidden />
          </label>
        ))}
        {narrowed && (
          <button
            className="button plain slim"
            onClick={() => {
              const f = filters.sort ? { sort: filters.sort } : {};
              setFilters(f);
              go(f, null);
            }}
          >
            Clear <X size={14} aria-hidden />
          </button>
        )}
      </div>
      <main className={chosen ? 'main open' : 'main'}>
        <section className="list" aria-label="Job list">
          <div className="list-top">
            <b aria-live="polite">
              {total.toLocaleString('en-CA')} {total === 1 ? 'job' : 'jobs'}
            </b>
            {list.data?.pages[0]?.checkedAt && (
              <span className="push" suppressHydrationWarning>
                Checked {ago(list.data.pages[0].checkedAt)}
              </span>
            )}
          </div>
          {list.isError && (
            <p className="problem inset">
              {list.error.message}{' '}
              <button className="link" onClick={() => void list.refetch()}>
                Try again
              </button>
            </p>
          )}
          {!rows.length && !list.isPending && !list.isError ? (
            <div className="empty">
              <h2>No jobs fit all of that</h2>
              <p className="muted">Take away one filter, or search for a skill instead of a title.</p>
            </div>
          ) : (
            <div
              className="scroll"
              ref={box}
              onKeyDown={(e) => {
                const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                if (by) {
                  e.preventDefault();
                  move(by);
                }
              }}
            >
              <div style={{ height: view.getTotalSize(), position: 'relative' }}>
                {items.map((v) => {
                  const j = rows[v.index]!,
                    t = tint(j.hue);
                  return (
                    <a
                      key={j.id}
                      data-id={j.id}
                      href={`/jobs/${j.id}`}
                      className={`row ${t.className ?? ''}`}
                      aria-current={j.id === id ? 'true' : undefined}
                      style={{
                        ...t.style,
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        height,
                        transform: `translateY(${v.start}px)`,
                      }}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        go(filters, j.id, !chosen);
                      }}
                    >
                      <Logo src={j.logo} name={j.company} />
                      <span className="row-main">
                        <span className="row-title">{j.title}</span>
                        <span className="row-sub">
                          {j.company} · {place(j.locations)}
                          {j.unsure.length > 0 && <i> · {j.unsure.join(' and ')} not stated</i>}
                        </span>
                      </span>
                      <RowEnd j={j} />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </section>
        <section className="detail" aria-label="Job" aria-busy={job.isPlaceholderData}>
          <button className="button plain slim only-small" onClick={() => go(filters, null)}>
            <ArrowLeft size={16} aria-hidden /> All jobs
          </button>
          <div className="scroll" ref={pane}>
            {job.isError ? (
              <div className="empty">
                <h2>{job.error.message}</h2>
                <p className="muted">It may have been taken down.</p>
              </div>
            ) : job.data && rows.length + Number(!!chosen) > 0 ? (
              <JobView
                key={job.data.id}
                job={job.data}
                actions={<Actions job={job.data} me={me ?? null} />}
                verdict={<VerdictLine job={job.data} set={!!me?.hasSetup} />}
                match={<Match job={job.data} />}
              />
            ) : null}
          </div>
        </section>
      </main>
    </>
  );
}
