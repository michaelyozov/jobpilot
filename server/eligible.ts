import type { Profile } from '../src/resume/profile.ts';
import { areasOf } from './areas.ts';
import { sentences, type Facts } from './facts.ts';
import {
  answers,
  decides,
  lengthFit,
  limitsOf,
  MINE,
  monthOf,
  placeFit,
  placesNamed,
  read,
  remember,
  seasonOf,
  termAt,
  writtenInFrench,
  type Answer,
  type Limit,
  type Me,
  type Run,
} from './parts.ts';
import type { PartKind, Reason, Setup, Verdict } from './setup.ts';

/** The limits that can matter for the whole job. The field of study is added from the table of parts. */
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
  /year|graduat|co-?op|intern|degree|bachelor|master|ph\.?d|M\.?Sc|diploma|undergrad|citizen|resident|permit|sponsor|visa|legal|entitled|authori[sz]|eligib|clearance|reliability|controlled|licen[cs]e|permis|french|english|français|anglais|bilingu|fluen|language|mandarin|spanish|gpa|grade|average|standing|return|enrol|identif|indigenous|autochtone|premières nations|\bDEC\b|\bAEC\b|\bDEP\b|diplôm|année|transportation|vehicle/i;
/** Outside the lists of requirements, a sentence only counts when it speaks about who can apply. */
const ASKS =
  /\b(?:must|required?|requires|requirements?|only|eligib\w*|need(?:s|ed)? to|minimum|at least|candidates?|applicants?|you(?:['’]re| are)|your|education:|qualifications?:|current(?:ly)? (?:enrol\w+|pursuing|studying|an?|in|at)|enrol\w*|pursuing|open to|looking for|seeking|suited for|legally|sponsor\w*|visas?|ability|able|valid|fluen\w+|proficien\w+|bilingu\w+|obligatoire|hiring|(?:co-?op|intern(?:ship)?) [-–|] (?:the )?\p{Lu}[\p{L} ]*|for an? (?:new|recent) graduate|job type|(?:position|role|job|program|internship) is for)\b|(?<!\p{L})(?:requise?|exigée?|connaissance|ma[îi]tris\p{L}*|communiqu\p{L}*|inscrite?|complété|en voie d['’]obtenir|type de poste|s['’]adresse|tu devras|vous devez)(?!\p{L})/iu;
/** What the company says about itself, its other people, or how it treats everyone. */
const ABOUT_THEM =
  /\b(?:equal opportunity|regardless|without regard|discriminat\w+|accommodat\w+|our (?:team|company|clients|customers|employees|interns|researchers|engineers)|we (?:offer|provide|value|believe)|you(?:['’]ll| will) (?:work|join|learn|receive|gain|collaborate|be working|partner|support)|mentor\w*|founded|benefits|pathway|opportunity to|working with|alongside|if you)\b/i;
/** A master's or PhD only shuts people out when the sentence is about the person applying. */
const YOU_ARE =
  /\b(?:purs(?:u)?(?:ing|it)|enrol\w*|current\w*|complet\w*|study towards|candidates?|open (?:only )?to|only|looking for|applicants?|degree|student|ongoing|obtenir|inscrite?)\b/i;
type Post = { title: string; description: string; facts: Facts };
type Job = Post & { locations: string[] };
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
  const french = writtenInFrench(job.description);
  if (french) {
    const all = sentences(job.description);
    out.push({ limit: french, quote: quoteOf(all.find((s) => s.length > 40 && /[éèàç]/.test(s)) ?? all[0]!, 0) });
  }
  const title = flat(job.title);
  for (const limit of limitsOf(title))
    if (limit.kind === 'level' && /master['’]?s|ph\.?d|mba/i.test(title)) out.push({ limit, quote: quoteOf(title, 0) });
  return out;
}
/** Facts may be cut with a "…" for the screen. The quote keeps only words that are really there. */
const exact = (quote: string) => quoteOf(quote.replace(/^…|…$/g, '').trim(), 0);

/** Terms and lengths can also come from the list of jobs. Only words that are in the post can be a reason. */
function inPost(job: Job, quote: string): boolean {
  const words = exact(quote);
  return !!words && [job.title, job.description].some((t) => t.replace(/\s+/g, ' ').includes(words));
}
const OR_MORE = /\b(?:minimum|at least)\b|\d\s?\+|\bor (?:more|longer)\b/i;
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
/** Null when they never said when they are free. Asking about it on every job would help nobody. */
function termAnswer(terms: string[], me: Me): Answer | null {
  if (!me.setup.terms.length) return null;
  const starts = terms.map(seasonOf);
  // A term that is over is a mistake in the post, so it can't rule anyone out.
  if (starts.every((m) => m + 3 < me.now)) return 'ask';
  if (terms.some((t, i) => me.setup.terms.includes(termAt(starts[i]!)) && !/spring/i.test(t))) return 'yes';
  // "Spring" means January at some schools and May at others.
  return terms.some((t) => /spring/i.test(t)) ? 'ask' : 'no';
}
/** Can this person take this job? "Cannot" needs a firm limit and something they really said that fails it. */
export function canTake(job: Job, setup: Setup, profile: Profile | null, now: Date): Verdict {
  return judge(job, limitsIn(job), read(profile, setup, now), !!profile);
}
/** The same for many jobs: the resume is read only once. */
export function taker(setup: Setup, profile: Profile | null, now: Date): (job: Job) => Verdict {
  const me = read(profile, setup, now);
  return (job) => judge(job, limitsIn(job), me, !!profile);
}
const keyOf = (kind: PartKind, name: string): string =>
  kind === 'dates' && !/^graduating|^a finished/.test(name)
    ? 'term'
    : ['program', 'language', 'licence'].includes(kind)
      ? name
      : kind;
/** Nobody who skipped when, how long or where is asked about it on every job. */
const skipped = (kind: PartKind, name: string, { setup }: Me): boolean =>
  (kind === 'length' && !setup.months.length) ||
  (kind === 'place' && !setup.places.length) ||
  (kind === 'dates' && /^being free/.test(name) && !setup.terms.length);
function judge(job: Job, rules: Rule[], me: Me, resume: boolean): Verdict {
  const { terms, months, run } = timeOf(job.facts),
    found = new Map<string, (Reason | { kind: PartKind; name: string; answer: 'yes'; quote: string })[]>();
  const add = (kind: PartKind, name: string, answer: Answer, quote: string) => {
    // Graduating and being free are both dates, but they are different questions.
    // English and French are two questions as well, and so are a licence and a car.
    const key = keyOf(kind, name);
    found.set(key, [...(found.get(key) ?? []), { kind, name, answer, quote } as Reason]);
  };
  for (const { limit, quote } of rules) {
    const { answer, proof } = limit.ask(me, run),
      // A resume leaves things out, so only something the person said in the setup can rule a job out.
      said = proof?.some((p) => p.where === MINE);
    add(limit.kind, limit.name, answer === 'no' && (limit.loose || !said) ? 'ask' : answer, quote);
  }
  const term = terms.length ? termAnswer(terms, me) : null;
  if (term && inPost(job, job.facts.term!.quote)) add('dates', list(terms), term, exact(job.facts.term!.quote));
  // Old posts stay up. Someone who hasn't said when they are free still has to know.
  else if (terms.length && inPost(job, job.facts.term!.quote) && terms.every((t) => seasonOf(t) + 4 <= me.now))
    add('dates', `${list(terms)}, which is over`, 'ask', exact(job.facts.term!.quote));
  if (months.length && me.setup.months.length && inPost(job, job.facts.length!.quote)) {
    const quote = exact(job.facts.length!.quote);
    add('length', job.facts.length!.value, lengthFit(me.setup, months, OR_MORE.test(quote)).answer, quote);
  }
  const where = placeOf(job, me);
  if (where) add('place', where.name, where.answer, where.quote);
  // The table on the job and this answer have to agree. A must-have the table can't answer is a question here too.
  if (resume)
    for (const r of job.facts.requirements)
      if (r.must)
        for (const p of answers(r, me)) {
          if (p.answer === 'yes' || !decides(p) || skipped(p.kind, p.name, me)) continue;
          const open = found.get(keyOf(p.kind, p.name))?.some((x) => x.answer !== 'yes');
          if (!open) add(p.kind, p.kind === 'subject' ? fieldName(p.name) : p.name, 'ask', quoteOf(r.text, 0));
        }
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
const fieldName = (name: string) => (/^(?:if|a) /.test(name) ? name : `a degree in ${name}`);
const areasAt = remember(5_000, (locations: string[]) => locations.join('\n'), areasOf);
const AT_WORK =
  /\b(?:locat\w+|based|offices?|on-?\s?site|in[- ]person|hybrid|remote\w*|relocat\w+|commut\w+|work(?:ing)? (?:from|in|at|out of)|reside|live in|lieu|bureaux?)\b/i;
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Where the company sits, next to words that are about this job. */
const OFFICES =
    /\bheadquartered\b|\bfounded (?:in|and)\b|\bwe have (?:\w+ )?offices\b|\b(?:with|and) (?:\w+ )?offices (?:in|across|around)\b/i,
  THIS_JOB =
    /\blocation\s*:|\b(?:this|the) (?:role|position|job|internship)\b|\b(?:students?|interns?) (?:for|at|in)\b/i;
/** The sentence that says where the job is. The list of jobs has a place too, but that isn't something to quote. */
const placeSentence = remember(
  6_000,
  (job: Job) => `${job.locations.join('|')}\n${job.title}\n${job.description}`,
  (job): { quote: string; cities: string[] }[] => {
    const names = [...new Set(job.locations.map((l) => plain(l.split(/[,(;]/)[0]!).trim()))].filter(
        (n) => n.length > 3,
      ),
      found: { quote: string; cities: string[]; work: boolean }[] = [];
    if (!names.length) return [];
    // The list only says "Canada". A line like "Location: Vancouver, BC" says more.
    const wide = names.every((n) => /^(?:canada|remote)$/.test(n));
    for (const s of [job.title.replace(/\s+/g, ' ').trim(), ...sentences(job.description)]) {
      if (OFFICES.test(s) && !THIS_JOB.test(s)) continue;
      if (wide && /^\W*(?:job |work |primary )?location\s*:/i.test(s) && placesNamed(s).length)
        return [{ quote: quoteOf(s, 0), cities: placesNamed(s) }];
      const low = plain(s),
        name = names.find((n) => low.includes(n));
      if (!name) continue;
      const work = AT_WORK.test(s);
      // "Canada" is in every second sentence about the company.
      if (!work && /^(?:canada|remote|ontario|quebec)$/.test(name)) continue;
      found.push({ quote: quoteOf(s, low.indexOf(name)), cities: work ? placesNamed(s) : [], work });
    }
    const best = found.find((f) => f.work) ?? found[0];
    return best ? [best] : [];
  },
);
function placeOf(job: Job, me: Me): { name: string; answer: Answer; quote: string } | null {
  const { locations, facts } = job;
  if (!me.setup.places.length || !locations.length) return null;
  const areas = areasAt(locations),
    remote = areas.includes('Remote') || facts.work?.value === 'Remote',
    only = remote && !areas.some((a) => a !== 'Remote' && !a.startsWith('?')),
    at = placeFit(me, remote ? [...areas, 'Remote'] : areas).answer;
  if (at === 'yes') return null;
  const said = placeSentence(job)[0];
  if (!said) return null;
  // The post names a place that fits next to the one that doesn't, or it can be done from anywhere.
  const fits = (said.cities.length > 0 && placeFit(me, said.cities).answer === 'yes') || offersPlace(job, me.setup);
  return { name: list(locations.slice(0, 3)), answer: only || fits ? 'ask' : at, quote: said.quote };
}

/** Where the company, its people or its customers are isn't where this job is. */
const ELSEWHERE =
    /\b(?:we|our) (?:have|operate|serve|are)\b|\b(?:offices|locations|teams?|sites|clients?|customers?|employees|people|communities) (?:in|across|around|throughout)\b|head\s?quarter|head office|\bHQ\b|founded|\btravel|visit|collaborat|report(?:s|ing)? to|salary|\bpay\b|compensation/i,
  HERE =
    /\b(?:based|located|location|on-?\s?site|in[- ]person|hybrid|available to work|(?:can|will|able to) work|work(?:ing)? (?:from|out of|in))\b|^\W*(?:(?:all|other|more|additional|available|possible|work) )*locations\s*:|^\W*(?:lieux|emplacements?|autres lieux)\b[^:]{0,25}:/i;
const placesOffered = remember(
  6_000,
  (job: Pick<Job, 'title' | 'description'>) => `${job.title}\n${job.description}`,
  (job) =>
    [job.title, ...sentences(job.description)]
      .filter((s, i) => (!i || HERE.test(s)) && !ELSEWHERE.test(s))
      .flatMap(placesNamed),
);
/** The post itself says the work can be done in a place that fits, so what the list of jobs says can't rule it out. */
export const offersPlace = (job: Pick<Job, 'title' | 'description'>, setup: Pick<Setup, 'places'>): boolean =>
  placesOffered(job).some((a) => setup.places.includes(a));
