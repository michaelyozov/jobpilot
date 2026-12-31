'use client';
import { ChevronDown, X } from 'lucide-react';
import type { Me } from '../lib/api.ts';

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
export const KEYS = ['q', 'sort', 'place', 'term', 'months', 'work', 'pay', 'take'] as const;
/** What the list is narrowed to. The same names are in the address. */
export type Query = Partial<Record<(typeof KEYS)[number], string>>;
/** The bar above the list. `set` gets the whole new query. */
export function Filters({ query, set, me }: { query: Query; set: (next: Query) => void; me: Me }) {
  const pick = (k: keyof Query, v: string) => {
    const next = { ...query };
    if (v) next[k] = v;
    else delete next[k];
    set(next);
  };
  return (
    <div className="filters" role="group" aria-label="Sort and filter">
      {PICKS.filter(([k]) => k !== 'take' || me?.hasProfile || me?.hasSetup).map(([k, name, options]) => (
        <label key={k} className={query[k] ? 'pick set' : 'pick'}>
          <span className="sr">{k === 'sort' ? 'Sort' : name}</span>
          <select name={k} autoComplete="off" value={query[k] ?? ''} onChange={(e) => pick(k, e.target.value)}>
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
      {KEYS.some((k) => k !== 'sort' && query[k]) && (
        <button className="button plain slim" onClick={() => set(query.sort ? { sort: query.sort } : {})}>
          Clear <X size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}
