import type { HttpClient, JobStatus, Listing, ListingSource, SearchConfig } from './types.ts';
import { UNLISTED, type Store, type Task } from './db.ts';
import { BlockedAddress, HttpError, HumanOnly, providerFor } from './http.ts';
import { lengthsIn } from './lengths.ts';
import { jobKey, matchListing, postingId } from './matching.ts';
import { plain } from './plain.ts';
import { detailAdapterFor } from '../sources/index.ts';

export interface ScanResult { seen: number; matched: number; added: number; errors: string[] }

const LISTS: Record<string, string> = { simplify: 'SimplifyJobs', coawp: 'coawp.com' };

export async function scan(store: Store, http: HttpClient, sources: ListingSource[], config: SearchConfig, reopen = (id: number) => store.setStatus(id, store.job(id)!.description ? 'described' : 'discovered')): Promise<ScanResult> {
  // Links to the same posting differ between sources, so match on the platform's own ID first.
  const known = new Map(store.jobs().flatMap((j) => { const id = URL.canParse(j.url) ? postingId(j.url) : null; return id ? [[id, j.key] as const] : []; }));
  const out: ScanResult = { seen: 0, matched: 0, added: 0, errors: [] };
  for (const s of sources) {
    const found: Listing[] = [], listed = new Map<string, string[]>(); let complete = false;
    try {
      for await (const l of s.list(http, config, (problem) => out.errors.push(problem))) {
        out.seen++; const scope = l.scope ?? s.id; if (!listed.has(scope)) listed.set(scope, []); listed.get(scope)!.push(l.url);
        if (matchListing(l.lengths?.length ? l : { ...l, lengths: lengthsIn(l.title) }, config).ok) found.push(l);
      }
      complete = true;
    } catch (e) { out.errors.push(`Couldn’t read the ${LISTS[s.id] ?? s.id} job list. ${plain(e instanceof Error ? e.message : String(e))} Jobs you already have are fine.`); }
    // Saved even after a failure, so a source that breaks halfway keeps what it already gave us.
    out.matched += found.length;
    store.tx(() => {
      for (const l of found) {
        const posting = postingId(l.url), key = (posting && known.get(posting)) || jobKey(l.url);
        if (posting) known.set(posting, key);
        const { id, isNew } = store.upsertJob(l, key);
        if (!isNew) continue;
        out.added++;
        if (l.description) { store.setStatus(id, 'described'); store.enqueue('score', 'model', id); }
        else store.enqueue('describe', `web:${providerFor(l.url)}`, id);
      }
      // Only a list read to its end can say a job is missing. An empty one is more likely broken than out of jobs, so it says nothing.
      if (complete) for (const [scope, urls] of listed) {
        const ids = urls.flatMap((u) => {
          // One broken link in a list of thousands must not lose the rest.
          try { const posting = postingId(u), id = store.idOf((posting && known.get(posting)) || jobKey(u)); return id ? [id] : []; } catch { return []; }
        });
        const { gone, back } = store.sighted(scope, new Set(ids));
        for (const id of gone) store.setStatus(id, 'closed', UNLISTED);
        for (const id of back) if (matchListing(store.job(id)!, config).ok) reopen(id);
      }
    });
  }
  store.set('lastScan', { at: store.now(), ...out });
  return out;
}

export function describeHandler(store: Store, http: HttpClient) {
  return async (t: Task): Promise<void> => {
    const job = store.job(t.jobId!)!;
    if (job.status !== 'discovered') return;
    const url = new URL(job.url);
    // The user may have skipped or applied while the page was loading. Their choice stands.
    const waiting = (id: number) => store.job(id)!.status === 'discovered';
    const stop = (s: JobStatus, why: string) => { if (waiting(job.id)) store.setStatus(job.id, s, why); };
    try {
      const d = await detailAdapterFor(url).fetch(url, http);
      store.setDescription(job.id, d.description.slice(0, 40_000));
      if (!waiting(job.id)) return;
      store.setStatus(job.id, 'described');
      store.enqueue('score', 'model', job.id, true);
    } catch (e) {
      if (e instanceof HumanOnly) {
        // One refusal speaks for the whole platform, so don't ask again for each remaining job.
        for (const id of [job.id, ...store.drainLane(t.lane)]) if (waiting(id)) store.setStatus(id, 'needs_description', e.message);
        return;
      }
      if (e instanceof HttpError && (e.status === 404 || e.status === 410)) return stop('closed', 'Posting is no longer available');
      if (e instanceof HttpError && e.status < 500 || e instanceof BlockedAddress || (e instanceof Error && /^(No readable|Ashby returned|Workday returned)/.test(e.message)))
        return stop('needs_description', plain((e as Error).message));
      throw e;
    }
  };
}
