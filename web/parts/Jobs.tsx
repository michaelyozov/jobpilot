'use client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowLeft, Bookmark } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, take, type Job, type JobCard, type JobList, type Me, type SavedProfile, type Setup } from '../lib/api.ts';
import { opening } from '../lib/opening.ts';
import { PAGE } from '../lib/brand.ts';
import { STAGE } from '../lib/tracking.ts';
import { day, daysTo } from '../lib/words.ts';
import { Actions, AlsoDo, useKeep, useSwipe, type Doing } from './Actions.tsx';
import { Bar, useMe } from './Bar.tsx';
import { Filters, KEYS, type Query } from './Filters.tsx';
import { JobView, JobWait } from './JobView.tsx';
import { leave, Logo, tint } from './Logo.tsx';
import { readAhead, slug } from './Match.tsx';
import { useSay } from './Providers.tsx';
import { Headline, questionFor, short } from './Verdict.tsx';

const read = (s: URLSearchParams): Query => Object.fromEntries(KEYS.flatMap((k) => (s.get(k) ? [[k, s.get(k)!]] : [])));
const ask = (f: Query, from: number) =>
  take(api.jobs.$get({ query: { ...f, from: String(from), count: String(PAGE) } as never }));
const getJob = (id: number) => ({
  queryKey: ['job', id],
  queryFn: () => take(api.jobs[':id'].$get({ param: { id: String(id) } })),
});
const SKIPPED = 'workterm-skipped';
const noted = (): number[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(SKIPPED) ?? '[]');
    return Array.isArray(all) ? all.filter((x): x is number => typeof x === 'number') : [];
  } catch {
    return [];
  }
};
const note = (ids: number[]) => {
  try {
    localStorage.setItem(SKIPPED, JSON.stringify(ids.slice(-2000)));
  } catch {
    // Private windows may refuse. The skip still counts until the page closes.
  }
};
const city = (j: JobCard) =>
  !j.locations.length
    ? ''
    : j.locations[0]!.split(',')[0]! + (j.locations.length > 1 ? ` and ${j.locations.length - 1} more` : '');

function Row({ j, byMatch }: { j: JobCard; byMatch: boolean }) {
  const left = j.deadline ? daysTo(j.deadline) : null,
    going = j.stage && j.stage !== 'saved',
    v = going ? ([STAGE[j.stage!], 'can'] as const) : short(j);
  return (
    <span className="row-in">
      <Logo src={j.logo} name={j.company} />
      <span className="row-main">
        <span className="row-title">{j.title}</span>
        {left !== null && left >= 0 && (
          <span className={left < 8 ? 'row-day num alert' : 'row-day num'} suppressHydrationWarning>
            <span className="sr">Closes </span>
            {left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : day(j.deadline!)}
          </span>
        )}
        <span className="row-sub">
          {j.company}
          {city(j) && ` · ${city(j)}`}
          {j.unsure.length > 0 && <i> · {j.unsure.join(' and ')} not stated</i>}
        </span>
        <span className={`row-says ${v?.[1] ?? ''}`}>
          {j.stage === 'saved' && (
            <>
              <Bookmark size={12} aria-hidden />
              <span className="sr">Saved. </span>
            </>
          )}
          {byMatch && j.match && !going ? `${j.match.met} of ${j.match.of}` : (v?.[0] ?? '')}
        </span>
      </span>
    </span>
  );
}
/** Fill the shared answers the server already has, so nothing pops in later. */
function seed(client: QueryClient, about: About) {
  if (about.setup && !client.getQueryData(['setup'])) client.setQueryData(['setup'], { setup: about.setup });
  if (about.profile && !client.getQueryData(['profile'])) client.setQueryData(['profile'], about.profile);
}
export interface About {
  setup: Setup | null;
  profile: SavedProfile | null;
}
export function Jobs({
  first,
  firstJob,
  me: firstMe,
  about,
}: {
  first: JobList;
  firstJob: Job | null;
  me: Me;
  about: About;
}) {
  const client = useQueryClient();
  useState(() => seed(client, about));
  const params = useSearchParams(),
    path = usePathname(),
    chosen = Number(path.split('/')[2]) || null,
    { data: me = null } = useMe(firstMe),
    say = useSay(),
    keep = useKeep();
  const [query, setQuery] = useState<Query>(() => read(new URLSearchParams(params))),
    later = useDeferredValue(query),
    start = useRef(JSON.stringify(query)),
    [born] = useState(() => Date.now()),
    [skipped, setSkipped] = useState<number[]>([]),
    [showSkipped, setShowSkipped] = useState(false);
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
    all = (list.data?.pages ?? []).flatMap((p) => p.jobs).filter((j) => !seen.has(j.id) && seen.add(j.id)),
    hidden = new Set(showSkipped ? [] : skipped),
    rows = all.filter((j) => !hidden.has(j.id)),
    gone = all.filter((j) => skipped.includes(j.id)).length,
    total = list.data?.pages[0]?.total ?? 0,
    stated = list.data?.pages[0]?.stated ?? total;
  // Before anything is picked, a job near the top is open. It stays open when a newer one arrives above it.
  const held = useRef<{ of: string; id: number | null }>({ of: '', id: null }),
    of = JSON.stringify(later);
  if (held.current.of !== of || held.current.id === null || (!chosen && hidden.has(held.current.id)))
    held.current = { of, id: opening(rows)?.id ?? null };
  const id = chosen ?? held.current.id,
    card = all.find((j) => j.id === id);
  const job = useQuery({
      ...getJob(id ?? 0),
      enabled: id !== null,
      ...(firstJob?.id === id && { initialData: firstJob, initialDataUpdatedAt: born }),
    }),
    full = job.data ?? null;
  const setup = useQuery({ queryKey: ['setup'], queryFn: () => take(api.setup.$get()), enabled: !!me }).data?.setup;

  const go = useCallback((f: Query, to: number | null, push = false) => {
    const q = new URLSearchParams(f as Record<string, string>).toString();
    history[push ? 'pushState' : 'replaceState'](null, '', `/jobs${to ? `/${to}` : ''}${q ? `?${q}` : ''}`);
  }, []);
  const box = useRef<HTMLDivElement>(null),
    root = useRef<HTMLDivElement>(null),
    pane = useRef<HTMLElement>(null);
  const change = (f: Query) => {
    setQuery(f);
    go(f, null);
    box.current?.scrollTo(0, 0);
  };
  useLayoutEffect(() => setSkipped(noted()), []);
  useEffect(() => {
    const back = () => setQuery(read(new URLSearchParams(location.search)));
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);
  // Anything picked or typed before the page was ready is already on screen, but nobody was listening yet.
  useLayoutEffect(() => {
    const f = { ...query };
    let early = false;
    for (const e of document.querySelectorAll<HTMLInputElement>('.search input')) {
      const k = e.name as keyof Query;
      if (!KEYS.includes(k) || e.value === (query[k] ?? '')) continue;
      early = true;
      if (e.value) f[k] = e.value;
      else delete f[k];
    }
    if (early) {
      setQuery(f);
      go(f, null);
    }
  }, []);

  const view = useVirtualizer({
      count: rows.length,
      getScrollElement: () => box.current,
      // Titles over about 30 letters take two lines. The real height is measured once a row is on screen.
      estimateSize: (i) => (rows[i]!.title.length > (rows[i]!.deadline ? 25 : 32) ? 74 : 55),
      getItemKey: (i) => rows[i]!.id,
      overscan: 8,
      initialRect: { width: 400, height: 760 },
    }),
    items = view.getVirtualItems(),
    last = items.at(-1)?.index ?? 0;
  useEffect(() => {
    if (last >= rows.length - 10 && list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
  }, [last, rows.length, list]);
  // Newer jobs come in at the top. If someone is reading further down, what they see stays where it is.
  const top = useRef<{ of: string; id: number; gap: number } | null>(null);
  useLayoutEffect(() => {
    const was = top.current,
      el = box.current;
    if (!was || was.of !== of || !el || was.gap < 0) return;
    const i = rows.findIndex((r) => r.id === was.id),
      at = i < 0 ? null : view.getOffsetForIndex(i, 'start')?.[0];
    if (at != null && Math.abs(at + was.gap - el.scrollTop) > 2) el.scrollTop = at + was.gap;
  }, [list.dataUpdatedAt]);
  useEffect(() => {
    const y = box.current?.scrollTop ?? 0,
      v = items.find((x) => x.end > y);
    top.current = v && y > 0 ? { of, id: rows[v.index]!.id, gap: y - v.start } : null;
  });

  // The menu and filters scroll away, the headline stays, and the list always reaches the bottom of the window.
  useEffect(() => {
    const measure = () => {
      const el = root.current;
      if (!el) return;
      const strip = el.querySelector<HTMLElement>('.strip')!,
        above = [...el.children].slice(0, [...el.children].indexOf(strip)).reduce((n, c) => n + (c as HTMLElement).offsetHeight, 0); // prettier-ignore
      el.style.setProperty('--above', `${above}px`);
      el.style.setProperty('--away', `${Math.min(above, Math.max(0, scrollY))}px`);
      el.style.setProperty('--strip', `${strip.offsetHeight}px`);
    };
    measure();
    const size = new ResizeObserver(measure);
    for (const c of root.current!.children) size.observe(c);
    addEventListener('scroll', measure, { passive: true });
    addEventListener('resize', measure);
    return () => {
      size.disconnect();
      removeEventListener('scroll', measure);
      removeEventListener('resize', measure);
    };
  }, []);
  const before = useRef(id);
  useLayoutEffect(() => {
    if (before.current === id) return;
    before.current = id;
    // Back to the top of the new page, without bringing the menu back down.
    const above = parseFloat(root.current?.style.getPropertyValue('--above') ?? '') || 0;
    scrollTo(0, Math.min(scrollY, above));
  }, [id]);

  // Someone who followed a link to a job sees where it is in the list.
  useEffect(() => {
    const i = rows.findIndex((r) => r.id === id);
    if (i > 0) view.scrollToIndex(i, { align: 'center' });
  }, []);
  // The next two are asked for early, so J and K never wait.
  const at = rows.findIndex((r) => r.id === id);
  useEffect(() => {
    if (!full) return;
    for (const r of [rows[at + 1], rows[at + 2], rows[at - 1]])
      if (r) void client.fetchQuery({ ...getJob(r.id), staleTime: 60_000 }).then(readAhead, () => {});
  }, [full?.id, at]);

  const [lit, setLit] = useState<{ job: number | null; end: string } | null>(null),
    undos = useRef<(() => void)[]>([]);
  const goTo = (end: string) => {
    setLit({ job: id, end });
    const words = pane.current?.querySelector<HTMLElement>(`[data-end="${CSS.escape(end)}"]`);
    if (!words) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    words.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    const to = pane.current?.querySelector<HTMLElement>(`[data-end="${CSS.escape(`note ${end}`)}"]`);
    (
      to?.closest('.ask-me')?.querySelector<HTMLElement>('button, input') ??
      (words.closest('button') as HTMLElement | null) ??
      (words.matches('[role="button"]') ? words : null)
    )?.focus({ preventScroll: true });
  };
  const undoable = (words: string, undo: () => void) => {
    const once = () => {
      undos.current = undos.current.filter((u) => u !== once);
      undo();
    };
    undos.current = [...undos.current.slice(-19), once];
    say(words, once);
  };
  const open = (to: JobCard, push = false) => {
    leave(to.id, box.current?.querySelector(`[data-id="${to.id}"] .logo`));
    go(query, to.id, push);
  };
  const move = (by: number, focus: boolean) => {
    const next = rows[at < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, at + by))];
    if (!next || next.id === id) return;
    open(next);
    view.scrollToIndex(rows.indexOf(next));
    if (focus)
      requestAnimationFrame(() =>
        box.current?.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus({ preventScroll: true }),
      );
  };
  const skip = (j: JobCard, stay = false) => {
    const now = noted(),
      set = (ids: number[]) => {
        note(ids);
        setSkipped(ids);
      };
    if (now.includes(j.id)) {
      set(now.filter((x) => x !== j.id));
      return undoable(`${j.company} is back`, () => set([...noted(), j.id]));
    }
    const i = rows.findIndex((r) => r.id === j.id),
      next = rows[i + 1] ?? rows[i - 1],
      from = chosen;
    set([...now, j.id]);
    if (!stay && next) open(next);
    else if (!stay) go(query, null);
    undoable(`Skipped ${j.company}`, () => {
      set(noted().filter((x) => x !== j.id));
      if (!stay) go(query, from ?? j.id);
    });
  };
  /** Saving pops once, on the button that was pressed. */
  const pop = () =>
    requestAnimationFrame(() => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      root.current
        ?.querySelector('.act .saved svg')
        ?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], 180);
    });
  const save = (j: JobCard) => {
    if (!me) return say('Sign in to save jobs');
    if (j.stage && j.stage !== 'saved') return say(`You already marked this one as ${STAGE[j.stage].toLowerCase()}`);
    const was = j.stage,
      to = was ? null : 'saved';
    keep(j, to);
    if (to) pop();
    undoable(to ? 'Saved to Applications' : 'Taken off your list', () => keep({ id: j.id, stage: to }, was));
  };
  const apply = (j: JobCard) => {
    const was = j.stage;
    keep(j, 'applied');
    undoable('Marked as applied today', () => keep({ id: j.id, stage: 'applied' }, was));
  };
  const now: JobCard | null = full ?? card ?? null;
  const question = !full?.closed && full?.verdict?.answer === 'check' && setup ? full.verdict.reasons.find((r) => questionFor(r, setup)) : null; // prettier-ignore
  const doing: Doing = {
    save: () => now && save(now),
    skip: () => now && skip(now),
    apply: () => now && apply(now),
    answer: question ? () => goTo(slug(question)) : null,
  };
  const press = useRef((_: KeyboardEvent) => {});
  press.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if ((e.target as Element).closest?.('input, textarea, select, [contenteditable], dialog, [role="menu"]')) return;
    const act = {
      j: () => move(1, !!box.current?.contains(document.activeElement)),
      k: () => move(-1, !!box.current?.contains(document.activeElement)),
      s: doing.save,
      x: doing.skip,
      u: () => (undos.current.length ? undos.current.at(-1)!() : say('Nothing to undo')),
    }[e.key.toLowerCase()];
    if (!act || (e.repeat && !/[jk]/i.test(e.key))) return;
    e.preventDefault();
    act();
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => press.current(e);
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const rowSwipe = useSwipe((way, el) => {
      const j = rows.find((r) => String(r.id) === el.closest<HTMLElement>('[data-id]')?.dataset.id);
      if (j) (way === 'save' ? save : (x: JobCard) => skip(x, true))(j);
    }),
    pageSwipe = useSwipe((way) => doing[way]());

  const none = !rows.length && !list.isPending && !list.isError,
    empty = none && !gone;
  return (
    <div className={chosen ? 'jobs reading' : 'jobs'} ref={root}>
      <Bar me={firstMe} search={{ value: query.q ?? '', set: (q) => change(q ? { ...query, q } : without(query)) }} />
      <Filters query={query} set={change} me={me} />
      <div className="strip">
        <button className="link back" onClick={() => go(query, null)}>
          <ArrowLeft size={16} aria-hidden /> All jobs
        </button>
        {now && !empty && (
          <>
            <Headline job={full ?? now} me={me} go={goTo} />
            {full ? (
              <div className="act">
                <Actions job={full} me={me} on={doing} skipped={skipped.includes(full.id)} />
              </div>
            ) : (
              <div className="act" aria-hidden />
            )}
          </>
        )}
      </div>
      <main className="main">
        <section className="list" aria-label="Job list">
          <div className="list-top">
            <b aria-live="polite">
              {(stated || total).toLocaleString('en-CA')} {(stated || total) === 1 ? 'job' : 'jobs'}
            </b>
            {stated > 0 && stated < total && (
              <span className="list-more">and {(total - stated).toLocaleString('en-CA')} that don’t say</span>
            )}
            {gone > 0 && (
              <button className="link" aria-pressed={showSkipped} onClick={() => setShowSkipped(!showSkipped)}>
                {showSkipped ? 'Hide' : 'Show'} {gone} skipped
              </button>
            )}
            <span className="keys" aria-hidden>
              <kbd>J</kbd> <kbd>K</kbd> move <kbd>U</kbd> undo
            </span>
          </div>
          {list.isError && (
            <p className="problem">
              {list.error.message}{' '}
              <button className="link" onClick={() => void list.refetch()}>
                Try again
              </button>
            </p>
          )}
          {none ? (
            <div className="empty">
              <h2>{gone ? 'You’ve been through all of these' : 'No jobs fit all of that'}</h2>
              <p className="muted">
                {gone
                  ? 'Skipped ones are still there if you want another look.'
                  : 'Take away one filter, or search for a skill instead of a title.'}
              </p>
            </div>
          ) : (
            <div
              className="scroll"
              ref={box}
              {...{ ...rowSwipe, justSwiped: undefined }}
              onKeyDown={(e) => {
                const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                if (by) {
                  e.preventDefault();
                  move(by, true);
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
                      ref={view.measureElement}
                      data-index={v.index}
                      data-id={j.id}
                      data-swipes
                      href={`/jobs/${j.id}`}
                      className={`row ${t.className ?? ''} ${skipped.includes(j.id) ? 'skipped' : ''}`}
                      aria-current={j.id === id ? 'true' : undefined}
                      style={{ ...t.style, transform: `translateY(${v.start}px)` }}
                      onPointerEnter={() => void client.prefetchQuery({ ...getJob(j.id), staleTime: 60_000 })}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        if (!rowSwipe.justSwiped()) open(j, !chosen);
                      }}
                    >
                      <Row j={j} byMatch={later.sort === 'match'} />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </section>
        <section
          className="detail"
          aria-label="Job"
          aria-busy={!full && !job.isError}
          ref={pane}
          data-swipes
          {...{ ...pageSwipe, justSwiped: undefined }}
        >
          {full && !empty ? (
            <JobView
              key={full.id}
              job={full}
              me={me}
              lit={lit?.job === id ? lit.end : null}
              light={(end) => setLit({ job: id, end })}
              also={<AlsoDo job={full} me={me} on={doing} />}
            />
          ) : job.isError ? (
            <div className="empty">
              <h2>{job.error.message}</h2>
              <p className="muted">
                It may have been taken down.{' '}
                <button className="link" onClick={() => void job.refetch()}>
                  Try again
                </button>
              </p>
            </div>
          ) : card ? (
            <JobWait key={card.id} card={card} />
          ) : empty && !query.q && KEYS.every((k) => !query[k]) ? (
            <div className="empty">
              <p className="muted">
                New jobs are checked every hour. <Link href="/settings">See where they come from</Link>
              </p>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
const without = ({ q: _, ...rest }: Query): Query => rest;
