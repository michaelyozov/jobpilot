import { z } from '@hono/zod-openapi';
import { Verdict } from './setup.ts';

export const Problem = z.object({ problem: z.string() }).openapi('Problem');
export const Fact = z.object({ value: z.string(), quote: z.string() }).openapi('Fact');
export const Tally = z.object({ met: z.number().int(), of: z.number().int() });
export const STAGES = ['saved', 'applied', 'test', 'interview', 'offer', 'closed'] as const;
export const Stage = z.enum(STAGES);
export const Card = z
  .object({
    id: z.number().int(),
    title: z.string(),
    company: z.string(),
    logo: z.string().nullable(),
    hue: z.number().int().nullable(),
    locations: z.array(z.string()),
    postedAt: z.string(),
    deadline: z.string().nullable(),
    closed: z.boolean(),
    term: z.string().nullable(),
    months: z.array(z.number()),
    work: z.string().nullable(),
    pay: z.string().nullable(),
    /** Filters this job passed only because its post doesn't say. */
    unsure: z.array(z.string()),
    match: Tally.nullable(),
    /** Whether this person can take it. Null until they have told us something. */
    verdict: Verdict.nullable(),
    stage: Stage.nullable(),
  })
  .openapi('JobCard');
export const Block = z.union([
  z.object({ kind: z.enum(['heading', 'text']), text: z.string() }),
  z.object({ kind: z.literal('list'), items: z.array(z.string()) }),
]);
export const MatchRow = z
  .object({
    text: z.string(),
    must: z.boolean(),
    kind: z.enum(['skill', 'study', 'judge']),
    skills: z.array(z.string()),
    any: z.boolean(),
    state: z.enum(['have', 'check', 'partly', 'none', 'judge']),
    proof: z.array(z.object({ text: z.string(), where: z.string(), for: z.array(z.string()) })),
    missing: z.array(z.string()),
    /** Parts nobody can know from the resume or the setup, like grades. */
    check: z.array(z.string()),
  })
  .openapi('MatchRow');
const line = z.string().max(2000),
  few = z.array(line).max(60),
  id = z.string().regex(/^[a-z]+\d+$/);
const resume = <T extends z.ZodType>(key: T) => {
  const entry = z.object({
    id: key,
    title: line,
    org: line,
    dates: line,
    note: line,
    bullets: z.array(z.object({ id: key, text: line })).max(40),
  });
  return z.object({
    contact: z.object({ name: line, email: line, phone: line, location: line, links: few }),
    summary: line,
    education: z.array(z.object({ id: key, degree: line, school: line, dates: line, details: few })).max(20),
    skills: z.array(z.object({ group: line, items: few })).max(20),
    projects: z.array(entry).max(40),
    experience: z.array(entry).max(40),
  });
};
/** What the person confirmed. New lines may arrive without an id. */
export const Profile = resume(id).openapi('Profile');
export const ProfileIn = resume(id.optional()).openapi('ProfileIn');
export const Work = z
  .object({
    kind: z.enum(['upload', 'resume', 'letter']),
    ref: z.number().int(),
    state: z.enum(['running', 'done', 'failed']),
    problem: z.string().nullable(),
    startedAt: z.string(),
  })
  .openapi('Work');
export const Job = Card.extend({
  url: z.string(),
  post: z.array(Block),
  detail: z.enum(['waiting', 'read', 'blocked', 'failed']),
  firstSeen: z.string(),
  checkedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  facts: z.object({
    pay: Fact.nullable(),
    term: Fact.nullable(),
    length: Fact.nullable(),
    work: Fact.nullable(),
    deadline: Fact.nullable(),
    study: Fact.nullable(),
    documents: z.array(Fact),
  }),
  asks: z.number().int(),
  rows: z.array(MatchRow).nullable(),
  /** What an Ontario post says about pay, AI and the opening. Null when it isn't fair to say. */
  says: z
    .object({
      pay: z.object({ quote: z.string() }).nullable(),
      ai: z.object({ used: z.boolean(), quote: z.string() }).nullable(),
      vacancy: z.object({ open: z.boolean(), quote: z.string() }).nullable(),
    })
    .nullable(),
  sources: z.array(z.object({ name: z.string(), credit: z.string().nullable() })),
  changes: z.array(
    z.object({ at: z.string(), what: z.string(), was: z.string().nullable(), now: z.string().nullable() }),
  ),
  guess: z.object({
    level: z.enum(['lower', 'typical', 'higher']),
    reasons: z.array(z.object({ text: z.string(), more: z.boolean() })),
  }),
}).openapi('Job');
/** One or more choices, with commas between them. */
const some = <T>(one: z.ZodType<T, string>) =>
  z
    .string()
    .max(300)
    .transform((s) => [
      ...new Set(
        s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(one).max(20))
    .optional()
    .openapi({ type: 'string', example: 'Hybrid,Remote' });
/** What someone is looking for. Within one filter any choice will do, and every filter has to fit. */
export const Filters = z.object({
  q: z.string().max(200).optional(),
  place: some(z.string().max(40)),
  term: some(z.string().max(20)),
  months: some(z.coerce.number<string>().int().min(1).max(24)),
  work: some(z.enum(['Remote', 'Hybrid', 'In person'])),
  pay: z.enum(['yes']).optional(),
  /** Leave out the employers most students have heard of. */
  small: z.enum(['yes']).optional(),
  /** Leave out jobs this person clearly can't take. One that needs checking always stays. */
  take: z.enum(['yes']).optional(),
});
export const JobQuery = Filters.extend({
  sort: z.enum(['new', 'closing', 'match']).default('new'),
  from: z.coerce.number().int().min(0).default(0),
  count: z.coerce.number().int().min(1).max(100).default(50),
});
export const Me = z.object({ email: z.string(), hasProfile: z.boolean(), hasSetup: z.boolean() }).openapi('Me');
/** How many jobs say each thing, with every other filter still on. */
export const Counts = z
  .object({
    place: z.record(z.string(), z.number().int()),
    term: z.record(z.string(), z.number().int()),
    months: z.record(z.string(), z.number().int()),
    work: z.record(z.string(), z.number().int()),
    pay: z.number().int(),
    small: z.number().int(),
    /** Null until this person has told us something. */
    take: z.number().int().nullable(),
  })
  .openapi('Counts');
export const Search = z
  .object({
    id: z.number().int(),
    name: z.string(),
    /** The filters as they stand in the address, like "place=Ontario&work=Hybrid,Remote". */
    query: z.string(),
    /** Jobs that fit and were first seen since this search was last opened. */
    fresh: z.number().int(),
  })
  .openapi('Search');
