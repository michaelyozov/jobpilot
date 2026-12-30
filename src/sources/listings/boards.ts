import type { JobKind, Listing, ListingSource } from '../../core/types.ts';
import { decodeEntities, htmlToText } from '../../core/text.ts';
import type { AshbyBoard } from '../details/ashby.ts';
import { leverText, type LeverPosting } from '../details/lever.ts';

interface GreenhouseBoard { jobs: { title: string; absolute_url: string; location?: { name: string }; content?: string; updated_at?: string }[] }

export function kindFromTitle(title: string): JobKind {
  return /\b(intern|internship|co-?op|student)\b/i.test(title) ? 'internship' : 'full_time';
}
const base = (title: string) => ({ title, kind: kindFromTitle(title), terms: [], degrees: [], category: null });

/** Every opening at companies the user follows. */
export const boards: ListingSource = {
  id: 'boards',
  async *list(http, config): AsyncIterable<Listing> {
    for (const { provider, board, company = board } of config.boards) {
      const b = encodeURIComponent(board);
      if (provider === 'greenhouse') {
        const r = await http.json<GreenhouseBoard>(`https://boards-api.greenhouse.io/v1/boards/${b}/jobs?content=true`);
        for (const j of r.jobs) yield { ...base(j.title), source: 'greenhouse', company, url: j.absolute_url,
          locations: j.location ? [j.location.name] : [], postedAt: j.updated_at ? Date.parse(j.updated_at) : null,
          description: j.content ? htmlToText(decodeEntities(j.content)) : undefined };
      } else if (provider === 'lever') {
        const r = await http.json<LeverPosting[]>(`https://api.lever.co/v0/postings/${b}?mode=json`);
        for (const j of r) yield { ...base(j.text), source: 'lever', company, url: j.hostedUrl,
          locations: j.categories?.allLocations ?? (j.categories?.location ? [j.categories.location] : []),
          postedAt: j.createdAt ?? null, description: leverText(j) };
      } else {
        const r = await http.json<AshbyBoard>(`https://api.ashbyhq.com/posting-api/job-board/${b}`);
        for (const j of r.jobs) yield { ...base(j.title), source: 'ashby', company, url: j.jobUrl,
          locations: [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter((x): x is string => !!x),
          postedAt: j.publishedAt ? Date.parse(j.publishedAt) : null, description: j.descriptionPlain };
      }
    }
  },
};
