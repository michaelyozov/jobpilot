import type { BoardRef, HttpClient, JobKind, Listing, ListingSource } from '../../core/types.ts';
import { decodeEntities, htmlToText } from '../../core/text.ts';
import type { AshbyBoard } from '../details/ashby.ts';
import { leverText, type LeverPosting } from '../details/lever.ts';

interface GreenhouseBoard { jobs: { title: string; absolute_url: string; location?: { name: string }; content?: string; updated_at?: string }[] }

export function kindFromTitle(title: string): JobKind {
  return /\b(intern|internship|co-?op|student)\b/i.test(title) ? 'internship' : 'full_time';
}
const base = (title: string) => ({ title, kind: kindFromTitle(title), terms: [], degrees: [], category: null });

/** Every opening at companies the user follows. A board that fails is reported and the rest carry on. */
export const boards: ListingSource = {
  id: 'boards',
  async *list(http, config, report): AsyncIterable<Listing> {
    for (const ref of config.boards) {
      try {
        yield* await readBoard(http, ref);
      } catch (e) {
        const problem = `${ref.provider} board "${ref.board}": ${e instanceof Error ? e.message : e}`;
        if (!report) throw new Error(problem);
        report(problem);
      }
    }
  },
};

async function readBoard(http: HttpClient, { provider, board, company = board }: BoardRef): Promise<Listing[]> {
  const b = encodeURIComponent(board);
  if (provider === 'greenhouse') {
    const r = await http.json<GreenhouseBoard>(`https://boards-api.greenhouse.io/v1/boards/${b}/jobs?content=true`);
    return r.jobs.map((j) => ({ ...base(j.title), source: 'greenhouse', company, url: j.absolute_url,
      locations: j.location ? [j.location.name] : [], postedAt: j.updated_at ? Date.parse(j.updated_at) : null,
      description: j.content ? htmlToText(decodeEntities(j.content)) : undefined }));
  }
  if (provider === 'lever') {
    const r = await http.json<LeverPosting[]>(`https://api.lever.co/v0/postings/${b}?mode=json`);
    return r.map((j) => ({ ...base(j.text), source: 'lever', company, url: j.hostedUrl,
      locations: j.categories?.allLocations ?? (j.categories?.location ? [j.categories.location] : []),
      postedAt: j.createdAt ?? null, description: leverText(j) }));
  }
  const r = await http.json<AshbyBoard>(`https://api.ashbyhq.com/posting-api/job-board/${b}`);
  return r.jobs.map((j) => ({ ...base(j.title), source: 'ashby', company, url: j.jobUrl,
    locations: [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter((x): x is string => !!x),
    postedAt: j.publishedAt ? Date.parse(j.publishedAt) : null, description: j.descriptionPlain }));
}
