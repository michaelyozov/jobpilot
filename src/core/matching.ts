import { greenhouseRef } from '../sources/details/greenhouse.ts';
import type { Listing, SearchConfig } from './types.ts';
import { lengthFits } from './lengths.ts';
import { placeFit, type Fit } from './places.ts';

export type Verdict = { ok: true } | { ok: false; reason: string };

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whole-word search, so "intern" does not match "internal". */
export function hasWord(text: string, phrase: string): boolean {
  const p = norm(phrase)
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return p !== '' && new RegExp(`(?<![\\p{L}\\p{N}])${p}(?![\\p{L}\\p{N}+#])`, 'u').test(norm(text));
}

export const locationMatches = (location: string, c: Pick<SearchConfig, 'places' | 'remoteCountry'>): boolean =>
  placeFit(location, c) === 'yes';

/** The best answer across all of a job's locations. Unknown jobs are kept and flagged, never hidden. */
export function locationFit(locations: string[], c: Pick<SearchConfig, 'places' | 'remoteCountry'>): Fit {
  if (!c.places.length && c.remoteCountry === null) return 'yes';
  const fits = locations.map((l) => placeFit(l, c));
  return fits.includes('yes') ? 'yes' : fits.includes('unknown') || !fits.length ? 'unknown' : 'no';
}

/** Free rules that run before any model call. Missing data passes: only a known mismatch rejects. */
export function matchListing(l: Listing, c: SearchConfig): Verdict {
  const no = (reason: string): Verdict => ({ ok: false, reason });
  if (c.excludeCompanies.some((x) => norm(x) === norm(l.company))) return no('Excluded company');
  const word = c.excludeTitleWords.find((w) => hasWord(l.title, w));
  if (word) return no(`Title contains "${word}"`);
  if (l.kind !== 'unknown' && c.kinds.length && !c.kinds.includes(l.kind)) return no('Different job type');
  if (l.terms.length && c.terms.length && !l.terms.some((t) => c.terms.includes(t))) return no('Different term');
  if (!lengthFits(l.lengths ?? [], c.lengths)) return no('Different work term length');
  if (l.category && c.categories.length && !c.categories.includes(l.category)) return no('Different field');
  if (l.degrees.length && c.degrees.length && !l.degrees.some((d) => c.degrees.includes(d)))
    return no('Different degree level');
  if (c.titleKeywords.length && !c.titleKeywords.some((k) => hasWord(l.title, k))) return no('No title keyword');
  if (locationFit(l.locations, c) === 'no') return no('Different location');
  return { ok: true };
}

/**
 * The platform's own ID for a posting, when the link shows one. Two links with the same ID are the same job.
 * Different requisitions are never treated as the same, whatever their titles say.
 */
export function postingId(raw: string): string | null {
  const u = new URL(raw),
    host = u.hostname.toLowerCase(),
    path = decodeURIComponent(u.pathname);
  const greenhouse = greenhouseRef(u);
  if (greenhouse) return `greenhouse:${greenhouse.board.toLowerCase()}:${greenhouse.id}`;
  // Some Workday links add a suffix such as "-1" to the same requisition.
  if (/\.myworkdayjobs\.com$/.test(host)) {
    const id = /_([A-Za-z]*[-_]?\d[\w-]*?)(?:-\d)?(?:\/apply.*)?\/?$/.exec(path)?.[1];
    return id ? `workday:${host.split('.')[0]}:${id.toLowerCase()}` : null;
  }
  const uuid = /\/([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})/i.exec(path)?.[1]?.toLowerCase();
  if (uuid && /(^|\.)lever\.co$/.test(host)) return `lever:${uuid}`;
  if (uuid && host === 'jobs.ashbyhq.com') return `ashby:${uuid}`;
  const smart = /^\/[^/]+\/(\d{9,})/.exec(path)?.[1];
  if (smart && host === 'jobs.smartrecruiters.com') return `smartrecruiters:${smart}`;
  const success = /^\/(?:[\w-]+\/)?job\/.+\/(\d{6,})\/?$/.exec(path)?.[1];
  if (success) return `${host}:${success}`;
  return null;
}

/** Stable identity for a posting, whichever link led to it. */
export function jobKey(raw: string): string {
  const u = new URL(raw);
  const g = /(^|\.)greenhouse\.io$/.test(u.hostname) ? greenhouseRef(u) : null;
  if (g) return `greenhouse.io/${g.board.toLowerCase()}/jobs/${g.id}`;
  const keep = new URLSearchParams();
  for (const k of ['gh_jid', 'token', 'jobId', 'job_id', 'jobid', 'id', 'pid', 'jk', 'jl']) {
    const v = u.searchParams.get(k);
    if (v) keep.set(k, v);
  }
  let path = u.pathname.replace(/\/+$/, '');
  if (/myworkdayjobs\.com$/.test(u.hostname)) path = path.replace(/^\/[a-z]{2}-[A-Z]{2}(?=\/)/, '');
  path = path.replace(/\/(apply|application)(\/.*)?$/, '');
  const q = keep.toString();
  return `${u.hostname.toLowerCase().replace(/^www\./, '')}${path}${q ? `?${q}` : ''}`;
}
