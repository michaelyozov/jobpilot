import { blocks } from '../src/core/blocks.ts';
import type { Requirement } from './facts.ts';
import type { Profile } from '../src/resume/profile.ts';
import { daysSince } from './days.ts';
import { compete } from './competition.ts';
import type { Db } from './db.ts';
import type { Facts } from './facts.ts';
import { taker } from './eligible.ts';
import { forOrder, matcher, tally, type Row } from './match.ts';
import { lengthFit } from './parts.ts';
import { NOTHING_SAID, type Reason, type Setup, type Verdict } from './setup.ts';
import type { z } from '@hono/zod-openapi';
import type { Card, Job, JobQuery, Stage } from './schemas.ts';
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
        (await q<{ job_id: number; stage: StageName }>('SELECT job_id, stage FROM applications')).map((r) => [
          r.job_id,
          r.stage,
        ]),
      ),
    };
  });
}
/** What the job list says about the place, the term and the length counts too, even when no sentence in the post does. */
function listed(l: Line, me: Setup, v: Verdict): Verdict {
  const found: Reason[] = [],
    { term, length } = l.facts,
    add = (kind: Reason['kind'], name: string, answer: Reason['answer'], quote: string) => {
      if (!v.reasons.some((r) => r.kind === kind && r.answer === 'no')) found.push({ kind, name, answer, quote });
    };
  if (me.places.length && l.areas.length && !me.places.some((p) => l.areas.includes(p) || l.areas.includes(`?${p}`))) {
    const where = l.locations.join(' or ');
    add('place', `work in ${where}`, 'no', `Listed in ${where}`);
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
function verdict(l: Line, v: Viewer): Verdict | null {
  const said = v.take?.(l) ?? null;
  return said?.answer === 'can' && l.detail !== 'read' ? { answer: 'check', reasons: [] } : said;
}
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
export async function listJobs(
  db: Db,
  f: Query,
  v: Viewer,
): Promise<{ jobs: CardOut[]; total: number; checkedAt: string | null }> {
  const where = ['j.closed_at IS NULL'],
    p: unknown[] = [],
    arg = (x: unknown) => `$${p.push(x)}`;
  if (f.q?.trim()) {
    const w = words(f.q),
      any = [];
    if (w.ts) any.push(`j.search @@ to_tsquery('simple', ${arg(w.ts)})`);
    if (w.skill) any.push(`j.skills @> ARRAY[${arg(w.skill)}]::text[]`);
    where.push(any.length ? `(${any.join(' OR ')})` : 'false');
  }
  if (f.place) where.push(`j.areas && ARRAY[${arg(f.place)}, ${arg(`?${f.place}`)}]::text[]`);
  if (f.term) where.push(`(j.term IS NULL OR j.term LIKE '%' || ${arg(f.term)} || '%')`);
  if (f.months) {
    const [lo, hi] = block(f.months);
    where.push(
      `(j.months = '{}' OR EXISTS (SELECT FROM unnest(j.months) m WHERE m BETWEEN ${arg(lo)} AND ${arg(hi)}))`,
    );
  }
  if (f.work) where.push(`(j.work IS NULL OR j.work = ${arg(f.work)})`);
  if (f.pay) where.push('j.paid');
  const from = `FROM jobs j JOIN companies c ON c.id = j.company_id WHERE ${where.join(' AND ')}`,
    [n] = await db.q<{ n: number }>(`SELECT count(*)::int AS n ${from}`, p),
    [s] = await db.q<{ at: string | null }>('SELECT max(checked_at) AS at FROM sources');
  // Jobs that state what was asked for come before the ones that don't say.
  const sure = [
    f.term && 'j.term IS NULL',
    f.months && "j.months = '{}'",
    f.work && 'j.work IS NULL',
    f.place && `NOT j.areas @> ARRAY[${arg(f.place)}]::text[]`,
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
      f.place && !l.areas.includes(f.place) && 'place',
      f.term && !l.term && 'term',
      f.months && !l.months.length && 'length',
      f.work && !l.work && 'work type',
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
  const total = onlyMine ? cards.length : n!.n;
  if (whole) cards = cards.slice(f.from, f.from + f.count);
  return { jobs: cards, total, checkedAt: s?.at ?? null };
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
