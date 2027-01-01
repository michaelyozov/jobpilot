import type { BoardRef, HttpClient, JobKind, Listing, ListingSource } from '../../core/types.ts';
import { decodeEntities, jobText } from '../../core/text.ts';
import { plain } from '../../core/plain.ts';
import type { AshbyBoard } from '../details/ashby.ts';
import { leverText, type LeverPosting } from '../details/lever.ts';

interface BambooBoard {
  result?: {
    id: string | number;
    jobOpeningName: string;
    employmentStatusLabel?: string | null;
    location?: { city?: string | null; state?: string | null } | null;
    atsLocation?: {
      city?: string | null;
      state?: string | null;
      province?: string | null;
      country?: string | null;
    } | null;
  }[];
}
interface GreenhouseBoard {
  jobs: { title: string; absolute_url: string; location?: { name: string }; content?: string; updated_at?: string }[];
}

/** Jobs about students or interns, such as "Student Success Manager" or "Intern Program Manager". */
const ABOUT_STUDENTS =
  /\b(students?|interns?|internships?|co-?ops?|campus)\s+(?:[\w&]+\s+){0,2}(manager|coordinator|recruiter|director|advis[eo]r|lead|specialist|officer|counsell?or|ambassador|teacher|support)\b/i;
const STUDENT_JOB = /\b(interns?|internships?|co-?op|students?|stage|stagiaire|pey|practicum|work[- ]term)\b/i;
const MAYBE = /\b(summer|fall|winter|spring|campus|early (career|talent)|trainee|apprentice|20\d\d)\b/i;

/** Unsure is its own answer: the job is kept, and its description settles it later. */
export function kindFromTitle(title: string): JobKind {
  if (ABOUT_STUDENTS.test(title)) return 'unknown';
  if (STUDENT_JOB.test(title)) return 'internship';
  return MAYBE.test(title) ? 'unknown' : 'full_time';
}
const base = (title: string) => ({ title, kind: kindFromTitle(title), terms: [], degrees: [], category: null });

const SITE: Record<BoardRef['provider'], string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  bamboohr: 'BambooHR',
};
/** Every opening at companies the user follows. A board that fails is reported and the rest carry on. */
export const boards: ListingSource = {
  id: 'boards',
  async *list(http, config, report): AsyncIterable<Listing> {
    for (const ref of config.boards) {
      try {
        for (const l of await readBoard(http, ref)) yield { ...l, scope: `${ref.provider}:${ref.board}` };
      } catch (e) {
        const problem = `Couldn’t read the job page for “${ref.board}” on ${SITE[ref.provider]}. ${plain(e instanceof Error ? e.message : String(e))} Check the link under Me, More choices.`;
        if (!report) throw new Error(problem, { cause: e });
        report(problem);
      }
    }
  },
};

async function readBoard(http: HttpClient, { provider, board, company = board }: BoardRef): Promise<Listing[]> {
  const b = encodeURIComponent(board);
  if (provider === 'greenhouse') {
    const r = await http.json<GreenhouseBoard>(`https://boards-api.greenhouse.io/v1/boards/${b}/jobs?content=true`);
    return r.jobs.map((j) => ({
      ...base(j.title),
      source: 'greenhouse',
      company,
      url: j.absolute_url,
      locations: j.location ? [j.location.name] : [],
      postedAt: j.updated_at ? Date.parse(j.updated_at) : null,
      description: j.content ? jobText(decodeEntities(j.content)) : undefined,
    }));
  }
  if (provider === 'lever') {
    const r = await http.json<LeverPosting[]>(`https://api.lever.co/v0/postings/${b}?mode=json`);
    return r.map((j) => ({
      ...base(j.text),
      source: 'lever',
      company,
      url: j.hostedUrl,
      locations: j.categories?.allLocations ?? (j.categories?.location ? [j.categories.location] : []),
      postedAt: j.createdAt ?? null,
      description: leverText(j),
    }));
  }
  if (provider === 'bamboohr') {
    const r = await http.json<BambooBoard>(`https://${b}.bamboohr.com/careers/list`);
    if (!Array.isArray(r.result)) throw new Error('The job page changed format');
    // This list has no post text. Each post is read from its own page later.
    return r.result.map((j) => {
      const at = j.atsLocation,
        where = [j.location?.city || at?.city, j.location?.state || at?.province || at?.state, at?.country].filter(
          (x): x is string => !!x?.trim(),
        );
      return {
        ...base(j.jobOpeningName.trim()),
        ...(STUDENT_JOB.test(j.employmentStatusLabel ?? '') && { kind: 'internship' as const }),
        source: 'bamboohr',
        company,
        url: `https://${board}.bamboohr.com/careers/${j.id}`,
        locations: where.length ? [where.join(', ')] : [],
        postedAt: null,
      };
    });
  }
  const r = await http.json<AshbyBoard>(`https://api.ashbyhq.com/posting-api/job-board/${b}`);
  return r.jobs.map((j) => ({
    ...base(j.title),
    source: 'ashby',
    company,
    url: j.jobUrl,
    locations: [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter((x): x is string => !!x),
    postedAt: j.publishedAt ? Date.parse(j.publishedAt) : null,
    description: j.descriptionPlain,
  }));
}
