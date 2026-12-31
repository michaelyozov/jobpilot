import type { JobKind, Listing, ListingSource } from '../../core/types.ts';

interface Row {
  company_name: string;
  title: string;
  url: string;
  active: boolean;
  is_visible?: boolean;
  locations?: string[];
  terms?: string[];
  degrees?: string[];
  category?: string;
  date_posted?: number;
}
const LISTS: { kind: JobKind; url: string }[] = [
  {
    kind: 'internship',
    url: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json',
  },
  {
    kind: 'full_time',
    url: 'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json',
  },
];

export function parseSimplify(rows: Row[], kind: JobKind): Listing[] {
  return rows
    .filter((r) => r.active && r.is_visible !== false && /^https?:\/\//.test(r.url))
    .map((r) => ({
      source: 'simplify',
      company: r.company_name.trim(),
      title: r.title.trim(),
      url: r.url.replace(/^http:/, 'https:'),
      locations: r.locations ?? [],
      kind,
      terms: r.terms ?? [],
      degrees: (r.degrees ?? []).filter((d) => d !== 'Incomplete'),
      category: r.category ?? null,
      postedAt: r.date_posted ? r.date_posted * 1000 : null,
    }));
}

export const simplify: ListingSource = {
  id: 'simplify',
  async *list(http, config) {
    for (const l of LISTS) {
      if (config.kinds.length && !config.kinds.includes(l.kind)) continue;
      for (const x of parseSimplify(await http.json<Row[]>(l.url, true), l.kind))
        yield { ...x, scope: `simplify:${l.kind}` };
    }
  },
};
