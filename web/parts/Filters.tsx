'use client';
import { Menu } from '@base-ui/react/menu';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Check, ChevronDown, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api, take, type Me } from '../lib/api.ts';
import { useSay } from './Providers.tsx';
import '../theme/filters.css';

const SORTS = [
  ['', 'Newest first'],
  ['closing', 'Closing soon'],
  ['match', 'Best match'],
] as const;
export const KEYS = ['q', 'sort', 'place', 'term', 'months', 'work', 'pay', 'small', 'take'] as const;
/** What the list is narrowed to. The same names are in the address. Several choices have commas between them. */
export type Query = Partial<Record<(typeof KEYS)[number], string>>;
type Many = 'place' | 'term' | 'months' | 'work';
const NAMES: Record<Many, string> = { place: 'Place', term: 'Term', months: 'Length', work: 'Work type' };
const say = (k: Many, v: string) => (k === 'months' ? `${v} months` : v);
const split = (v?: string) => v?.split(',').filter(Boolean) ?? [];
const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall'];
/** Terms in time order, lengths by size, and everything else by how many jobs there are. */
const inOrder = (k: Many, n: Record<string, number>) =>
  Object.keys(n).sort((a, b) => {
    if (k === 'months') return +a - +b;
    if (k !== 'term') return n[b]! - n[a]! || a.localeCompare(b);
    const at = (t: string) => +t.slice(-4) * 10 + SEASONS.indexOf(t.split(' ')[0]!);
    return at(a) - at(b);
  });
/** A name for a search that says what is in it, like "Hybrid in Ontario, Summer 2027". */
export function nameOf(q: Query): string {
  const first = [q.q && `“${q.q}”`, split(q.work).join(' or '), q.place && `in ${split(q.place).join(' or ')}`];
  const rest = [
    split(q.term).join(' or '),
    split(q.months)
      .map((m) => `${m} months`)
      .join(' or '),
    q.pay && 'pay stated',
    q.small && 'less known companies',
    q.take && 'without jobs I can’t take',
  ];
  const t = [first.filter(Boolean).join(' '), ...rest].filter(Boolean).join(', ');
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 60);
}
function Pick({ label, on, children }: { label: ReactNode; on: boolean; children: ReactNode }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={on ? 'filter on' : 'filter'}>
        <span>{label}</span>
        <ChevronDown size={14} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="menu-place" sideOffset={6} align="start" collisionPadding={8}>
          <Menu.Popup className="menu">{children}</Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
/** Remembers a filter pressed before the page is ready, so it isn't lost on a slow connection. */
const EARLY = `addEventListener('click',window.early=function(e){var b=e.target.closest&&e.target.closest('.filter');if(b)window.early.at=[].indexOf.call(document.querySelectorAll('.filter'),b)})`;
type Early = ((e: MouseEvent) => void) & { at?: number };
/** The bar above the list. `set` gets the whole new query. */
export function Filters({ query, set, me }: { query: Query; set: (next: Query) => void; me: Me }) {
  const { sort, ...looking } = query,
    counts = useQuery({
      queryKey: ['counts', me?.email ?? null, looking],
      queryFn: () => take(api.counts.$get({ query: looking as never })),
      placeholderData: (old) => old,
    }).data;
  const pick = (k: keyof Query, v: string) => {
    const next = { ...query };
    if (v) next[k] = v;
    else delete next[k];
    set(next);
  };
  const narrowed = KEYS.some((k) => k !== 'sort' && query[k]);
  useEffect(() => {
    const w = window as { early?: Early };
    if (!w.early) return;
    removeEventListener('click', w.early);
    if (w.early.at !== undefined) document.querySelectorAll<HTMLElement>('.filter')[w.early.at]?.click();
    delete w.early;
  }, []);
  return (
    <div className="filters" role="group" aria-label="Sort and filter">
      <script dangerouslySetInnerHTML={{ __html: EARLY }} />
      <Pick label={SORTS.find(([v]) => v === (sort ?? ''))?.[1] ?? 'Newest first'} on={!!sort}>
        <Menu.RadioGroup value={sort ?? ''} onValueChange={(v: string) => pick('sort', v)}>
          {SORTS.filter(([v]) => v !== 'match' || me?.hasProfile).map(([v, name]) => (
            <Menu.RadioItem key={v} value={v} className="menu-item" closeOnClick>
              <span className="tick">
                <Menu.RadioItemIndicator>
                  <Check size={15} aria-hidden />
                </Menu.RadioItemIndicator>
              </span>
              {name}
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Pick>
      {(me?.hasProfile || me?.hasSetup) && (
        <button className="filter" aria-pressed={!!query.take} onClick={() => pick('take', query.take ? '' : 'yes')}>
          Hide jobs I can’t take
        </button>
      )}
      {(['place', 'term', 'months', 'work'] as const).map((k) => {
        const chosen = split(query[k]),
          n = counts?.[k] ?? {},
          all = inOrder(k, { ...Object.fromEntries(chosen.map((v) => [v, 0])), ...n });
        return (
          <Pick
            key={k}
            on={!!chosen.length}
            label={
              chosen.length ? `${say(k, chosen[0]!)}${chosen.length > 1 ? ` +${chosen.length - 1}` : ''}` : NAMES[k]
            }
          >
            <Menu.Group>
              <Menu.GroupLabel className="sr">{NAMES[k]}</Menu.GroupLabel>
              {all.map((v) => (
                <Menu.CheckboxItem
                  key={v}
                  className="menu-item"
                  checked={chosen.includes(v)}
                  onCheckedChange={(on) => pick(k, (on ? [...chosen, v] : chosen.filter((x) => x !== v)).join(','))}
                >
                  <span className="tick">
                    <Menu.CheckboxItemIndicator>
                      <Check size={15} aria-hidden />
                    </Menu.CheckboxItemIndicator>
                  </span>
                  {say(k, v)}
                  <span className="count num">{n[v] ?? 0}</span>
                </Menu.CheckboxItem>
              ))}
            </Menu.Group>
            <p className="menu-note">Jobs that don’t say come last.</p>
          </Pick>
        );
      })}
      <button className="filter" aria-pressed={!!query.pay} onClick={() => pick('pay', query.pay ? '' : 'yes')}>
        Pay stated {counts && <span className="count num">{counts.pay}</span>}
      </button>
      <button
        className="filter"
        aria-pressed={!!query.small}
        onClick={() => pick('small', query.small ? '' : 'yes')}
        title="Hides the big names most students apply to first"
      >
        Less known companies {counts && <span className="count num">{counts.small}</span>}
      </button>
      {me && <Kept query={query} set={set} narrowed={narrowed} />}
      {narrowed && (
        <button className="filter plain" onClick={() => set(sort ? { sort } : {})}>
          Clear <X size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}
/** Searches worth coming back to, with how many jobs are new in each. */
function Kept({ query, set, narrowed }: { query: Query; set: (next: Query) => void; narrowed: boolean }) {
  const client = useQueryClient(),
    tell = useSay(),
    [name, setName] = useState<string | null>(null),
    all = useQuery({ queryKey: ['searches'], queryFn: () => take(api.searches.$get()) }).data ?? [],
    fresh = all.reduce((n, s) => n + s.fresh, 0),
    again = () => client.invalidateQueries({ queryKey: ['searches'] });
  const { sort: _, ...looking } = query;
  const keep = useMutation({
    mutationFn: (as: string) =>
      take(api.searches.$post({ json: { name: as, query: new URLSearchParams(looking).toString() } })),
    onSuccess: () => {
      setName(null);
      tell('Search saved');
      void again();
    },
    onError: (e) => tell(e.message),
  });
  const forget = useMutation({
    mutationFn: async (id: number) => void (await api.searches[':id'].$delete({ param: { id: String(id) } })),
    onSuccess: again,
  });
  const open = (s: { id: number; query: string }) => {
    set(Object.fromEntries(new URLSearchParams(s.query)) as Query);
    void api.searches[':id'].seen.$post({ param: { id: String(s.id) } }).then(again);
  };
  if (name !== null)
    return (
      <form
        className="keep-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) keep.mutate(name.trim());
        }}
      >
        <input
          autoFocus
          aria-label="Name this search"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setName(null)}
        />
        <button className="filter on" disabled={keep.isPending}>
          Save
        </button>
        <button type="button" className="filter plain" onClick={() => setName(null)}>
          Cancel
        </button>
      </form>
    );
  if (!all.length && !narrowed) return null;
  if (!all.length)
    return (
      <button className="filter plain" onClick={() => setName(nameOf(query))}>
        <Bookmark size={14} aria-hidden /> Save this search
      </button>
    );
  return (
    <Pick label={fresh ? `Saved searches, ${fresh} new` : 'Saved searches'} on={fresh > 0}>
      {all.map((s) => (
        <div className="menu-pair" key={s.id} role="none">
          <Menu.Item className="menu-item" onClick={() => open(s)}>
            {s.name}
            {s.fresh > 0 && <span className="count num">{s.fresh} new</span>}
          </Menu.Item>
          <Menu.Item
            className="menu-item menu-x"
            aria-label={`Forget ${s.name}`}
            closeOnClick={false}
            onClick={() => forget.mutate(s.id)}
          >
            <X size={14} aria-hidden />
          </Menu.Item>
        </div>
      ))}
      {narrowed && (
        <Menu.Item className="menu-item menu-last" onClick={() => setName(nameOf(query))}>
          <Bookmark size={14} aria-hidden /> Save this search
        </Menu.Item>
      )}
    </Pick>
  );
}
