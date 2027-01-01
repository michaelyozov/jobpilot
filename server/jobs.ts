import { blocks } from '../src/core/blocks.ts';
import type { Requirement } from './facts.ts';
import type { Profile } from '../src/resume/profile.ts';
import { daysSince } from './days.ts';
import { compete, plainName, WELL_KNOWN } from './competition.ts';
import type { OpenJob } from './learn.ts';
import { says } from './ontario.ts';
import type { Db } from './db.ts';
import type { Facts } from './facts.ts';
import { offersPlace, taker } from './eligible.ts';
import { forOrder, matcher, tally, type Row } from './match.ts';
import { lengthFit } from './parts.ts';
import { NOTHING_SAID, type Reason, type Setup, type Verdict } from './setup.ts';
import type { z } from '@hono/zod-openapi';
import type { Card, Counts, Filters, Job, JobQuery, Stage } from './schemas.ts';
import { SKILLS } from './skills.ts';

type CardOut = z.infer<typeof Card>;
type JobOut = z.infer<typeof Job>;
type Query = z.infer<typeof JobQuery>;
type StageName = z.infer<typeof Stage>;
interface Line {
  id: number;
  title: string;
  company: string;
  logo: string | null;
  hue: number | null;
  locations: string[];
  areas: string[];
  posted: string;
  deadline: string | null;
  closed_at: string | null;
  term: string | null;
  months: number[];
  work: string | null;
  facts: Facts;
  description: string;
  detail: JobOut['detail'];
}
const CARD =
  'j.description, j.detail, j.id, j.title, j.company, c.logo, c.hue, j.locations, j.areas, coalesce(j.posted_at, j.first_seen) AS posted, j.deadline, j.closed_at, j.term, j.months, j.work, j.facts';
export interface Viewer {
  match: ((r: Requirement[]) => Row[]) | null;
  /** The same, without their right to work in Canada. That may never change the order of jobs. */
  rank: ((r: Requirement[]) => Row[]) | null;
  /** Whether this person can take a job. Null until they have told us something. */
  take: ((l: Line) => Verdict) | null;
  stages: Map<number, StageName>;
}
export const nobody: Viewer = { match: null, rank: null, take: null, stages: new Map() };
export async function viewer(db: Db, person: string, now: Date): Promise<Viewer> {
  return db.as(person, async (q) => {
    const p = (await q<{ profile: Profile }>('SELECT profile FROM profiles'))[0]?.profile;
    const said = (await q<{ setup: Setup }>('SELECT setup FROM setups'))[0]?.setup,
      setup = said ?? NOTHING_SAID,
      told = Object.values(setup).some((x) => (Array.isArray(x) ? x.length : x !== null)),
      judge = taker(setup, p ?? null, now);
    return {
      match: p ? matcher(p, setup, now) : null,
      rank: p ? matcher(p, forOrder(setup), now) : null,
      take: p || told ? (l) => listed(l, setup, judge(l)) : null,
      stages: new Map(
        (
          await q<{ job_id: number; stage: StageName }>(
            'SELECT job_id, stage FROM applications WHERE removed_at IS NULL',
          )
        ).map((r) => [r.job_id, r.stage]),
      ),
    };
  });
}
/** What the job list says about the place, the term and the length counts too, even when no sentence in the post does. */
export function listed(
  l: Pick<Line, 'title' | 'description' | 'locations' | 'areas' | 'months' | 'facts'>,
  me: Setup,
  v: Verdict,
): Verdict {
  const found: Reason[] = [],
    { term, length } = l.facts,
    add = (kind: Reason['kind'], name: string, answer: Reason['answer'], quote: string) => {
      if (!v.reasons.some((r) => r.kind === kind && r.answer === 'no')) found.push({ kind, name, answer, quote });
    };
  if (me.places.length && l.areas.length && !me.places.some((p) => l.areas.includes(p) || l.areas.includes(`?${p}`))) {
    const where = l.locations.join(' or ');
    // The post itself can name a place that fits. Then the two disagree, and that is a question.
    if (!offersPlace(l, me)) add('place', `work in ${where}`, 'no', `Listed in ${where}`);
    else if (!v.reasons.some((r) => r.kind === 'place'))
      add('place', `if you can work somewhere other than ${where}`, 'ask', `Listed in ${where}`);
  }
  const terms = term?.quote.startsWith('Listed as') ? (term.value.match(/(?:Winter|Summer|Fall) \d{4}/g) ?? []) : [];
  if (me.terms.length && terms.length && !terms.some((t) => me.terms.includes(t)))
    add('dates', `work in ${terms.join(' or ')}`, 'no', term!.quote);
  if (me.months.length && l.months.length && length?.quote.startsWith('Listed as')) {
    const { answer } = lengthFit(me, l.months);
    if (answer !== 'yes') add('length', length.value, answer, length.quote);
  }
  if (!found.length) return v;
  // A firm answer replaces a question about the same thing.
  const reasons = [...found, ...v.reasons.filter((r) => !found.some((f) => f.kind === r.kind && f.answer === 'no'))];
  return { answer: reasons.some((r) => r.answer === 'no') ? 'cannot' : 'check', reasons };
}
/** A post nobody has read can still rule a person out by its title, but it can never say yes. */
export function verdict<L extends Pick<Line, 'detail' | 'facts'>>(
  l: L,
  v: { take: ((l: L) => Verdict) | null },
): Verdict | null {
  const said = v.take?.(l) ?? null;
  if (said?.answer !== 'can') return said;
  if (l.detail !== 'read') return { answer: 'check', reasons: [] };
  return l.facts.requirements.length ? said : { answer: 'check', reasons: [NO_LIST] };
}
/** Finding nothing isn't the same as nothing being asked. Like "Listed as", the quote is Workterm's own words. */
const NO_LIST: Reason = {
  kind: 'level',
  name: 'what they ask for',
  answer: 'ask',
  quote: 'Workterm found no list of requirements it could read in this post.',
};
function card(l: Line, v: Viewer, unsure: string[] = []): CardOut {
  const t = v.match && tally(v.match(l.facts.requirements));
  return {
    id: l.id,
    title: l.title,
    company: l.company,
    logo: l.logo && `/api/logos/${l.logo}`,
    hue: l.hue,
    locations: l.locations,
    postedAt: l.posted,
    deadline: l.deadline,
    closed: !!l.closed_at,
    term: l.term,
    months: l.months,
    work: l.work,
    pay: l.facts.pay?.value ?? null,
    unsure,
    match: t && t.of ? t : null,
    verdict: verdict(l, v),
    stage: v.stages.get(l.id) ?? null,
  };
}
/** A length counts by its four month block, so a 3 month job shows under 4 and a 13 month one under 16. */
const block = (n: number) => [Math.max(1, n - 3), n];
/** Words as typed, the last one unfinished. A skill's name also finds its other names. */
function words(text: string): { skill: string | null; ts: string } {
  const clean = text.trim(),
    skill =
      SKILLS.find(
        (s) =>
          s.name.toLowerCase() === clean.toLowerCase() ||
          s.test.some((t) => {
            const m = new RegExp(t.source, 'iu').exec(clean);
            return m?.[0].length === clean.length;
          }),
      )?.name ?? null;
  const parts = clean.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  // "C++" and "R" as plain words would match everything that starts with that letter.
  return { skill, ts: skill && parts.some((w) => w.length === 1) ? '' : parts.map((w) => `${w}:*`).join(' & ') };
}
type Asked = z.infer<typeof Filters>;
/** The filters as conditions for the database. A job that doesn't say still fits, except for pay. */
function asked(f: Asked, without?: keyof Asked) {
  const where = ['j.closed_at IS NULL'],
    p: unknown[] = [],
    arg = (x: unknown) => `$${p.push(x)}`,
    on = <K extends keyof Asked>(k: K) => (k === without ? undefined : f[k]);
  if (f.q?.trim()) {
    const w = words(f.q),
      any = [];
    if (w.ts) any.push(`j.search @@ to_tsquery('simple', ${arg(w.ts)})`);
    if (w.skill) any.push(`j.skills @> ARRAY[${arg(w.skill)}]::text[]`);
    where.push(any.length ? `(${any.join(' OR ')})` : 'false');
  }
  const { place, term, months, work } = {
    place: on('place'),
    term: on('term'),
    months: on('months'),
    work: on('work'),
  };
  if (place?.length) where.push(`j.areas && ${arg(place.flatMap((a) => [a, `?${a}`]))}::text[]`);
  if (term?.length) where.push(`(j.term IS NULL OR ${TERMS} && ${arg(term)}::text[])`);
  if (months?.length) where.push(`(j.months = '{}' OR ${lengths(months, arg)})`);
  if (work?.length) where.push(`(j.work IS NULL OR j.work = ANY(${arg(work)}::text[]))`);
  if (on('pay')) where.push('j.paid');
  if (on('small')) where.push(`NOT ${plainName('j.company')} = ANY(${arg(WELL_KNOWN)}::text[])`);
  return { where, p, arg };
}
const TERMS = "string_to_array(j.term, ', ')";
const lengths = (months: number[], arg: (x: unknown) => string) =>
  `EXISTS (SELECT FROM unnest(j.months) m WHERE ${months
    .map((n) => `m BETWEEN ${block(n).map(arg).join(' AND ')}`)
    .join(' OR ')})`;
/** How many jobs say each thing. Each filter is counted with all the others on, so no choice is a dead end. */
export async function countJobs(db: Db, f: Asked, v: Viewer): Promise<z.infer<typeof Counts>> {
  // Whether a job can be taken is worked out per person, so it's done once here and not in the database.
  const mine = v.take
    ? (await db.q<Line>(`SELECT ${CARD} FROM jobs j JOIN companies c ON c.id = j.company_id WHERE j.closed_at IS NULL`))
        .filter((l) => verdict(l, v)?.answer !== 'cannot')
        .map((l) => l.id)
    : null;
  const count = async (k: keyof Asked, name: string, more = '', set = f) => {
    const { where, p, arg } = asked(set, k === 'small' ? undefined : k);
    if (mine && (f.take || k === 'take')) where.push(`j.id = ANY(${arg(mine)}::int[])`);
    const rows = await db.q<{ name: string; n: number }>(
      `SELECT ${name} AS name, count(DISTINCT j.id)::int AS n FROM jobs j ${more} WHERE ${where.join(' AND ')} GROUP BY 1`,
      p,
    );
    return Object.fromEntries(rows.filter((r) => r.name && !r.name.startsWith('?')).map((r) => [r.name, r.n]));
  };
  const [place, term, months, work, pay, small, take] = [
    await count('place', 'a', 'CROSS JOIN unnest(j.areas) a'),
    await count('term', 't', `CROSS JOIN unnest(${TERMS}) t`),
    await count(
      'months',
      'b.n::text',
      'CROSS JOIN (VALUES (4), (8), (12), (16)) b(n) JOIN LATERAL (SELECT 1 FROM unnest(j.months) m WHERE m BETWEEN greatest(1, b.n - 3) AND b.n LIMIT 1) x ON true',
    ),
    await count('work', 'j.work'),
    await count('pay', "CASE WHEN j.paid THEN 'yes' END"),
    await count('small', "'yes'", '', { ...f, small: 'yes' }),
    mine && (await count('take', "'yes'")),
  ];
  return { place, term, months, work, pay: pay.yes ?? 0, small: small.yes ?? 0, take: take && (take.yes ?? 0) };
}
/** Open jobs that fit a kept search and were first seen after a moment. */
export async function countFresh(db: Db, person: string, f: Asked, since: Date, now: Date): Promise<number> {
  const { where, p, arg } = asked(f);
  where.push(`j.first_seen > ${arg(since)}`);
  const rows = await db.q<Line>(
    `SELECT ${CARD} FROM jobs j JOIN companies c ON c.id = j.company_id WHERE ${where.join(' AND ')}`,
    p,
  );
  if (!f.take || !rows.length) return rows.length;
  const v = await viewer(db, person, now);
  return rows.filter((l) => verdict(l, v)?.answer !== 'cannot').length;
}
/** Open jobs this person can take, with the skills each still needs. This feeds learnNext(). */
export async function almost(db: Db, v: Viewer): Promise<OpenJob[]> {
  const { match } = v;
  if (!match) return [];
  const rows = await db.q<Line>(
    `SELECT ${CARD} FROM jobs j JOIN companies c ON c.id = j.company_id WHERE j.closed_at IS NULL`,
  );
  return rows
    .filter((l) => verdict(l, v)?.answer !== 'cannot')
    .map((l) => ({
      id: l.id,
      missing: [
        ...new Set(
          match(l.facts.requirements)
            .filter((r) => r.must && r.state !== 'have')
            .flatMap((r) => r.missing.filter((s) => r.skills.includes(s))),
        ),
      ],
    }))
    .filter((x) => x.missing.length > 0);
}
export async function listJobs(
  db: Db,
  f: Query,
  v: Viewer,
): Promise<{ jobs: CardOut[]; total: number; stated: number; checkedAt: string | null }> {
  const { where, p, arg } = asked(f);
  const from = `FROM jobs j JOIN companies c ON c.id = j.company_id WHERE ${where.join(' AND ')}`,
    [n] = await db.q<{ n: number }>(`SELECT count(*)::int AS n ${from}`, p),
    [s] = await db.q<{ at: string | null }>('SELECT max(checked_at) AS at FROM sources');
  // Jobs that state what was asked for come before the ones that don't say.
  const sure = [
    f.term?.length && 'j.term IS NULL',
    f.months?.length && "j.months = '{}'",
    f.work?.length && 'j.work IS NULL',
    f.place?.length && `NOT j.areas && ${arg(f.place)}::text[]`,
  ]
    .filter(Boolean)
    .map((x) => `(${x})::int`)
    .join(' + ');
  // These two are worked out per person, so the database can't do them.
  const byMatch = f.sort === 'match' && v.match,
    onlyMine = f.take && v.take,
    whole = byMatch || onlyMine,
    order = `${sure ? `${sure}, ` : ''}${f.sort === 'closing' ? 'j.deadline ASC NULLS LAST,' : ''} coalesce(j.posted_at, j.first_seen) DESC, j.id DESC`;
  const unsure = (l: Line) =>
    [
      f.place?.length && !f.place.some((a) => l.areas.includes(a)) && 'place',
      f.term?.length && !l.term && 'term',
      f.months?.length && !l.months.length && 'length',
      f.work?.length && !l.work && 'work type',
    ].filter((x): x is string => !!x);
  const rows = await db.q<Line>(
    `SELECT ${CARD} ${from} ORDER BY ${order} ${whole ? '' : `LIMIT ${f.count} OFFSET ${f.from}`}`,
    p,
  );
  let cards = rows.map((l) => card(l, v, unsure(l)));
  if (byMatch) {
    const worth = new Map(
      rows.map((l) => {
        const t = tally(v.rank!(l.facts.requirements));
        return [l.id, t.of ? (t.met + 1) / (t.of + 2) : 0];
      }),
    );
    cards.sort((a, b) => a.unsure.length - b.unsure.length || worth.get(b.id)! - worth.get(a.id)!);
  }
  if (onlyMine) cards = cards.filter((c) => c.verdict?.answer !== 'cannot');
  const total = onlyMine ? cards.length : n!.n,
    // How many of them really say what was asked for. The menus count these.
    stated = onlyMine
      ? cards.filter((c) => !c.unsure.length).length
      : sure
        ? (await db.q<{ n: number }>(`SELECT count(*)::int AS n ${from} AND ${sure} = 0`, p))[0]!.n
        : n!.n;
  if (whole) cards = cards.slice(f.from, f.from + f.count);
  return { jobs: cards, total, stated, checkedAt: s?.at ?? null };
}
export async function getJob(db: Db, id: number, v: Viewer, now: Date): Promise<JobOut | null> {
  const [l] = await db.q<Line & { url: string; first_seen: string; skills: string[] }>(
    `SELECT ${CARD}, j.url, j.first_seen, j.skills FROM jobs j JOIN companies c ON c.id = j.company_id WHERE j.id = $1`,
    [id],
  );
  if (!l) return null;
  const sources = await db.q<{ id: string; name: string; checked_at: string | null }>(
    'SELECT DISTINCT s.id, s.name, s.checked_at FROM postings p JOIN sources s ON s.id = p.source WHERE p.job_id = $1 AND p.misses < 2',
    [id],
  );
  const changes = await db.q<JobOut['changes'][number]>(
      'SELECT at, what, was, now FROM changes WHERE job_id = $1 ORDER BY at DESC, id DESC LIMIT 10',
      [id],
    ),
    { requirements, ...facts } = l.facts;
  return {
    ...card(l, v),
    url: l.url,
    post: blocks(l.description),
    detail: l.detail,
    says: says(l),
    firstSeen: l.first_seen,
    closedAt: l.closed_at,
    facts,
    asks: requirements.length,
    rows: v.match?.(requirements) ?? null,
    changes,
    checkedAt:
      sources
        .map((s) => s.checked_at)
        .filter((x): x is string => !!x)
        .sort()
        .at(-1) ?? null,
    sources: sources.map((s) => ({
      name: s.id === 'coawp' ? s.name : `${s.name}’s own job page`,
      credit: s.id === 'coawp' ? 'https://coawp.com' : null,
    })),
    guess: compete({
      company: l.company,
      openDays: daysSince(l.posted, now),
      lists: sources.length,
      remote: l.work === 'Remote',
      locations: l.locations,
      skills: new Set(requirements.flatMap((r) => r.skills)).size,
    }),
  };
}
