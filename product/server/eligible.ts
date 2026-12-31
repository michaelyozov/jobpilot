import type { Profile } from '../../src/resume/profile.ts';
import { areasOf } from './areas.ts';
import { sentences, type Facts } from './facts.ts';
import {
  lengthFit,
  limitsOf,
  monthOf,
  placeFit,
  read,
  remember,
  seasonOf,
  termAt,
  type Answer,
  type Limit,
  type Me,
  type Run,
} from './parts.ts';
import type { PartKind, Reason, Setup, Verdict } from './setup.ts';

/** The parts that can shut someone out. A missing skill never can, and neither can a field of study. */
const FIRM = new Set<PartKind>([
  'year',
  'dates',
  'program',
  'level',
  'status',
  'clearance',
  'licence',
  'language',
  'length',
  'place',
  'grades',
  'years',
]);
/** Only sentences that could hold a limit are read closely. Everything else is skipped, which keeps 3,000 jobs quick. */
const WORTH =
  /year|graduat|co-?op|intern|degree|bachelor|master|ph\.?d|M\.?Sc|diploma|undergrad|citizen|resident|permit|sponsor|visa|legal|entitled|authori[sz]|eligib|clearance|reliability|controlled|licen[cs]e|permis|french|english|français|anglais|bilingu|fluen|language|mandarin|spanish|gpa|grade|average|standing|return|enrol/i;
/** Outside the lists of requirements, a sentence only counts when it speaks about who can apply. */
const ASKS =
  /\b(?:must|required?|requires|requirements?|only|eligib\w*|need(?:s|ed)? to|minimum|at least|candidates?|applicants?|you(?:['’]re| are)|your|education:|qualifications?:|current(?:ly)? (?:enrol\w+|pursuing|studying|an?|in|at)|enrol\w*|pursuing|open to|looking for|seeking|suited for|legally|ability|able|valid|fluen\w+|proficien\w+|bilingu\w+|obligatoire|requise?)\b/i;
/** What the company says about itself, its other people, or how it treats everyone. */
const ABOUT_THEM =
  /\b(?:equal opportunity|regardless|without regard|discriminat\w+|accommodat\w+|our (?:team|company|clients|customers|employees|interns|researchers|engineers)|we (?:offer|provide|value|believe)|you(?:['’]ll| will) (?:work|join|learn|receive|gain|collaborate|be working|partner|support)|mentor\w*|founded|benefits|pathway|opportunity to|working with|alongside|if you)\b/i;
/** A master's or PhD only shuts people out when the sentence is about the person applying. */
const YOU_ARE =
  /\b(?:purs(?:u)?(?:ing|it)|enrol\w*|current\w*|complet\w*|study towards|candidates?|open (?:only )?to|only|looking for|applicants?|degree|student|ongoing)\b/i;
type Post = { title: string; description: string; facts: Facts };
interface Rule {
  limit: Limit;
  quote: string;
}
/** The words around a limit, exactly as the post has them. */
function quoteOf(s: string, at: number): string {
  if (s.length <= 280) return s;
  const from = Math.max(0, Math.min(at - 100, s.length - 280)),
    cut = s.slice(from, from + 280);
  return (from ? cut.replace(/^\S*\s/, '') : cut).replace(/\s\S*$/, '');
}
/** Every hard limit a post states, with its sentence. It knows nothing about the person. */
export const limitsIn = remember(
  6_000,
  (job: Post) => `${job.title}\n${job.facts.requirements.map((r) => (r.must ? 1 : 0)).join('')}\n${job.description}`,
  limitsOfPost,
);
function limitsOfPost(job: Post): Rule[] {
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim(),
    must = new Set<string>(),
    nice = new Set<string>();
  for (const r of job.facts.requirements) for (const s of [r.text, ...sentences(r.text)]) (r.must ? must : nice).add(s);
  const out: Rule[] = [];
  let before = '';
  for (const s of sentences(job.description)) {
    // "3rd or 4th year engineering, or" goes on in the next line, so neither line decides alone.
    const split = /\bor\W*$/i.test(before) || /\bor\W*$/i.test(s);
    before = s;
    if (nice.has(s) || !WORTH.test(s)) continue;
    const listed = must.has(s);
    if (!listed && (!ASKS.test(s) || ABOUT_THEM.test(s))) continue;
    for (const limit of limitsOf(s)) {
      if (limit.soft || limit.minor || !FIRM.has(limit.kind)) continue;
      if (limit.kind === 'level' && !YOU_ARE.test(s)) continue;
      // When it starts, how long and where come from the job's own facts below.
      if (limit.kind === 'length' || limit.kind === 'place' || /^being free/.test(limit.name)) continue;
      out.push({ limit: split ? { ...limit, loose: true } : limit, quote: quoteOf(s, limit.at) });
    }
  }
  const title = flat(job.title);
  for (const limit of limitsOf(title))
    if (limit.kind === 'level' && /master['’]?s|ph\.?d|mba/i.test(title)) out.push({ limit, quote: quoteOf(title, 0) });
  return out;
}
/** Facts may be cut with a "…" for the screen. The quote keeps only words that are really there. */
const exact = (quote: string) => quoteOf(quote.replace(/^…|…$/g, '').trim(), 0);

/** The terms a job is offered in, and roughly when it runs. */
function timeOf(facts: Facts): { terms: string[]; months: number[]; run: Run | undefined } {
  const terms = facts.term?.value.match(/(?:Winter|Spring|Summer|Fall|Autumn) 20\d\d/gi) ?? [],
    weeks = /(\d+) weeks/.exec(facts.length?.value ?? ''),
    months = weeks
      ? [Math.max(1, Math.round(Number(weeks[1]) / 4.35))]
      : (facts.length?.value.match(/\d+/g) ?? []).map(Number),
    starts = terms.map(seasonOf);
  const from = starts.length ? Math.min(...starts) : null;
  return {
    terms,
    months,
    run: from === null ? undefined : { from, to: from + (months.length ? Math.min(...months) : 4) - 1 },
  };
}
const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
function termAnswer(terms: string[], me: Me): Answer {
  const starts = terms.map(seasonOf);
  // A term that is over is a mistake in the post, so it can't rule anyone out.
  if (!me.setup.terms.length || starts.every((m) => m + 3 < me.now)) return 'ask';
  if (terms.some((t, i) => me.setup.terms.includes(termAt(starts[i]!)) && !/spring/i.test(t))) return 'yes';
  // "Spring" means January at some schools and May at others.
  return terms.some((t) => /spring/i.test(t)) ? 'ask' : 'no';
}
/** Can this person take this job? "Cannot" needs a firm limit and something they really said that fails it. */
export function canTake(
  job: { title: string; description: string; locations: string[]; facts: Facts },
  setup: Setup,
  profile: Profile | null,
  now: Date,
): Verdict {
  return judge(job, limitsIn(job), read(profile, setup, now));
}
/** The same for many jobs: the resume is read only once. */
export function taker(
  setup: Setup,
  profile: Profile | null,
  now: Date,
): (job: { title: string; description: string; locations: string[]; facts: Facts }) => Verdict {
  const me = read(profile, setup, now);
  return (job) => judge(job, limitsIn(job), me);
}
function judge(job: { title: string; locations: string[]; facts: Facts }, rules: Rule[], me: Me): Verdict {
  const { terms, months, run } = timeOf(job.facts),
    found = new Map<string, (Reason | { kind: PartKind; name: string; answer: 'yes'; quote: string })[]>();
  const add = (kind: PartKind, name: string, answer: Answer, quote: string) => {
    // Graduating and being free are both dates, but they are different questions.
    // English and French are two questions as well, and so are a licence and a car.
    const key =
      kind === 'dates' && !/^graduating|^a finished/.test(name)
        ? 'term'
        : ['program', 'language', 'licence'].includes(kind)
          ? name
          : kind;
    found.set(key, [...(found.get(key) ?? []), { kind, name, answer, quote } as Reason]);
  };
  for (const { limit, quote } of rules) {
    const { answer } = limit.ask(me, run);
    add(limit.kind, limit.name, answer === 'no' && limit.loose ? 'ask' : answer, quote);
  }
  if (terms.length) add('dates', list(terms), termAnswer(terms, me), exact(job.facts.term!.quote));
  if (months.length)
    add('length', `${job.facts.length!.value}`, lengthFit(me, months).answer, exact(job.facts.length!.quote));
  const where = placeOf(job, me);
  if (where) add('place', where.name, where.answer, where.quote);
  const reasons: Reason[] = [];
  for (const all of found.values()) {
    const no = all.find((x) => x.answer === 'no'),
      yes = all.some((x) => x.answer === 'yes'),
      ask = all.find((x) => x.answer === 'ask');
    // One sentence says yes and another says no: the post isn't clear enough to decide for them.
    if (no) reasons.push({ ...(no as Reason), answer: yes ? 'ask' : 'no' });
    else if (ask) reasons.push(ask as Reason);
  }
  reasons.sort((a, b) => Number(b.answer === 'no') - Number(a.answer === 'no'));
  return {
    answer: reasons.some((r) => r.answer === 'no') ? 'cannot' : reasons.length ? 'check' : 'can',
    reasons,
  };
}
const areasAt = remember(5_000, (locations: string[]) => locations.join('\n'), areasOf);
function placeOf(
  job: { title: string; locations: string[]; facts: Facts },
  me: Me,
): { name: string; answer: Answer; quote: string } | null {
  const { locations, facts } = job,
    areas = areasAt(locations),
    places = me.setup.places;
  // Work from anywhere is no limit, except for someone who left remote work out on purpose.
  const remote = areas.includes('Remote') || facts.work?.value === 'Remote';
  if (!locations.length)
    return places.length && !remote ? { name: 'where it is', answer: 'ask', quote: exact(job.title) } : null;
  const only = remote && !areas.some((a) => a !== 'Remote' && !a.startsWith('?'));
  if (only && !places.length) return null;
  const at = placeFit(me, remote ? [...areas, 'Remote'] : areas).answer;
  const answer = at === 'no' && only ? 'ask' : at;
  return answer === 'yes'
    ? null
    : { name: list(locations.slice(0, 3)), answer, quote: exact(locations.join('; ')).slice(0, 280) };
}
