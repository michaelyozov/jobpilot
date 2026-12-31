import type { Listing, ListingSource } from '../../core/types.ts';

const URL_ = 'https://raw.githubusercontent.com/coawp-com/Canadian-Tech-Internships-2027/main/listings.json';
/** This list's field names, in the words the other sources use. */
const FIELDS: Record<string, string> = {
  software_engineering: 'Software',
  data_analytics: 'AI/ML/Data',
  ai_ml: 'AI/ML/Data',
  product_project: 'Product',
  it_infrastructure: 'IT and security',
  cybersecurity: 'IT and security',
  design: 'Design',
};
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];

export function parseCoawp(data: unknown): Listing[] {
  if (!Array.isArray(data)) throw new Error('The list changed format');
  const out: Listing[] = [];
  for (const r of data as Record<string, unknown>[]) {
    if (
      typeof r?.company !== 'string' ||
      typeof r.title !== 'string' ||
      typeof r.apply_url !== 'string' ||
      !/^https?:\/\//.test(r.apply_url) ||
      !URL.canParse(r.apply_url)
    )
      continue;
    const posted = typeof r.posted === 'string' ? Date.parse(r.posted) : NaN,
      locations = strings(r.locations);
    out.push({
      source: 'coawp',
      company: r.company.trim(),
      title: r.title.trim(),
      url: r.apply_url.replace(/^http:/, 'https:'),
      locations: r.work_mode === 'remote' ? [...locations, 'Remote in Canada'] : locations,
      kind: 'internship',
      terms: strings(r.terms),
      degrees: [],
      lengths: Array.isArray(r.lengths)
        ? r.lengths.filter((n): n is number => Number.isInteger(n) && n > 0 && n <= 24)
        : [],
      category: typeof r.category === 'string' ? (FIELDS[r.category] ?? null) : null,
      postedAt: Number.isNaN(posted) ? null : posted,
    });
  }
  if (data.length && !out.length) throw new Error('The list changed format');
  return out;
}

/** Canadian student roles from coawp.com, licensed CC BY 4.0. The app and README must link back to it. */
export const coawp: ListingSource = {
  id: 'coawp',
  async *list(http, config) {
    if (config.kinds.length && !config.kinds.includes('internship')) return;
    yield* parseCoawp(await http.json(URL_, true));
  },
};
