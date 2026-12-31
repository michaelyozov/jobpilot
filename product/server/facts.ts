import { blocks } from '../../src/core/blocks.ts';
import { closesIn } from '../../src/core/closes.ts';
import { lengthsIn } from '../../src/core/lengths.ts';
import { workIn } from '../../src/core/work.ts';
import { skillsIn } from './skills.ts';

/** A fact and the sentence it came from. No sentence, no fact. */
export interface Fact {
  value: string;
  quote: string;
}
export interface Requirement {
  text: string;
  must: boolean;
  kind: 'skill' | 'study' | 'judge';
  skills: string[];
  /** One of them is enough. */ any: boolean;
}
export interface Facts {
  pay: Fact | null;
  term: Fact | null;
  length: Fact | null;
  work: Fact | null;
  deadline: Fact | null;
  study: Fact | null;
  documents: Fact[];
  requirements: Requirement[];
}
export interface Post {
  title: string;
  description: string;
  locations: string[];
  terms?: string[];
  lengths?: number[];
  work?: string | null;
  list?: string;
}

const NOT_A_BREAK = /\b(?:e\.g|i\.e|etc|vs|inc|ltd|approx|no|st|mr|ms|dr|u\.s|sr|jr)\.$/i;
/** Lines and sentences of a post, exactly as written apart from spacing. */
export function sentences(text: string): string[] {
  return blocks(text)
    .flatMap((b) => (b.kind === 'list' ? b.items : b.text.split('\n')))
    .flatMap((line) => {
      const out: string[] = [];
      for (const part of line.split(/(?<=[.!?])\s+(?=[\p{Lu}•"“(])/u)) {
        const last = out.at(-1);
        if (last && NOT_A_BREAK.test(last)) out[out.length - 1] = `${last} ${part}`;
        else out.push(part);
      }
      return out;
    })
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
const short = (s: string) => (s.length <= 280 ? s : `${s.slice(0, 277).replace(/\s+\S*$/, '')}…`);
/** The words around a match, when a sentence is too long to show whole. */
function around(s: string, at: number): string {
  if (s.length <= 280) return s;
  const from = Math.max(0, at - 120),
    cut = s.slice(from, from + 270);
  return `${from ? '…' : ''}${from ? cut.replace(/^\S*\s/, '') : cut}…`;
}

const MONEY = String.raw`(?:\$|\bCAD|\bCA\$)\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?`,
  PAY = new RegExp(
    String.raw`(?:CAD|CA|C|USD|US)?\s?${MONEY}(?:\s?(?:CAD|USD))?(?:\s*(?:-|–|—|to|and)\s*(?:CAD|CA|C|USD|US)?\s?\$?\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?)?`,
    'gi',
  );
const UNITS: [RegExp, string, number, number][] = [
  [/\b(?:hour|hourly|hr|hrs|horaire)\b|\/\s?h(?:r|our)?\b/i, 'an hour', 14, 120],
  [/\b(?:bi-?weekly)\b/i, 'every two weeks', 900, 9000],
  [/\b(?:per|a|each|\/)\s?week\b|\bweekly\b/i, 'a week', 500, 5000],
  [/\b(?:per|a|each|\/)\s?month\b|\bmonthly\b/i, 'a month', 1800, 20000],
  [/\b(?:year|yearly|annual|annually|annum|yr|salary)\b/i, 'a year', 28000, 400000],
];
const NOT_PAY =
  /\b(million|billion|bonus|allowance|stipend for|reimburs\w*|fund(?:ing|s)?|assets|revenue|scholarship|discount|credit|referral|wellness|grant|worth of|raised)\b/i;
const say = (n: number) =>
  `$${n.toLocaleString('en-CA', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const PAY_WORD = /\b(?:pay|salary|salaries|wages?|compensation|hiring range|taux horaire|salaire|rémunération)\b/i,
  EXTRA = /\b(?:reward|bursary|gift|budget|donat\w+|prize|sales)\b|\$\s?[\d.,]+\s?(?:M|B|bn)\b/i;
/** Pay, only when the amount, the unit and the size all make sense together. */
export function payIn(all: string[]): Fact | null {
  let us: Fact | null = null;
  for (let i = 0; i < all.length; i++)
    for (const m of all[i]!.matchAll(PAY)) {
      const s = all[i]!,
        near = s.slice(Math.max(0, m.index - 90), m.index + m[0].length + 60);
      if (NOT_PAY.test(s.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30))) continue;
      const num = (v?: string, k?: string) => (v ? Number(v.replace(/,/g, '')) * (k ? 1000 : 1) : null);
      const lo = num(m[1], m[2] ?? m[4])!,
        hi = num(m[3], m[4]);
      const after = s.slice(m.index + m[0].length, m.index + m[0].length + 40),
        before = near;
      const fits = (t: string) => UNITS.find(([re, , min, max]) => re.test(t) && lo >= min && (hi ?? lo) <= max);
      const unit =
        fits(after) ??
        fits(before) ??
        (i > 0 && /\b(pay|salary|compensation|wage|rate)\b/i.test(all[i - 1]!) ? fits(all[i - 1]!) : undefined);
      // "Hiring range: $25 - $28" is pay too. The post gives no unit, so none is added.
      const bare =
        !unit &&
        (PAY_WORD.test(s.slice(0, m.index)) || (i > 0 && PAY_WORD.test(all[i - 1]!) && all[i - 1]!.length < 60)) &&
        !EXTRA.test(near) &&
        !/^\s?(?:an?|per|each|every|\/)\s?\w/i.test(after) &&
        [
          [15, 120],
          [28000, 400000],
        ].some(([min, max]) => lo >= min! && (hi ?? lo) <= max!);
      if ((!unit && !bare) || (hi !== null && hi < lo)) continue;
      const own = m[0] + s.slice(m.index + m[0].length, m.index + m[0].length + 8),
        american = /US\$|USD/.test(own) && !/CAD|CA\$|C\$/.test(own);
      const fact = {
        value: `${say(lo)}${hi && hi !== lo ? ` to ${say(hi)}` : ''}${unit ? ` ${unit[1]}` : ''}${american ? ' (US dollars)' : ''}`,
        quote: around(s, m.index),
      };
      // Many posts give both. The Canadian amount is the one that applies here.
      if (!american) return fact;
      us ??= fact;
    }
  return us;
}
const SEASON =
  /\b(winter|spring|summer|fall|autumn)\s*(?:\/\s*\w+\s*)?(?:of\s+)?(20\d\d)\b|\b(20\d\d)\s+(winter|spring|summer|fall|autumn)\b/i;
const START = /\b(january|may|september)\s+(?:\d{1,2}(?:st|nd|rd|th)?,?\s+)?(20\d\d)\b/i;
const SAISON = /(?<!\p{L})(hiver|printemps|été|automne)\s+(20\d\d)\b/iu;
/** Last year's term left in a reused post is a mistake, not a fact. */
const current = (year: string) => Number(year) >= new Date().getFullYear();
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1).toLowerCase();
function termIn(p: Post, all: string[]): Fact | null {
  const inTitle = SEASON.exec(p.title);
  if (inTitle && current(inTitle[2] ?? inTitle[3]!))
    return { value: `${cap(inTitle[1] ?? inTitle[4]!)} ${inTitle[2] ?? inTitle[3]}`, quote: p.title };
  const enTitre = SAISON.exec(p.title);
  if (enTitre && current(enTitre[2]!))
    return {
      value: `${{ hiver: 'Winter', printemps: 'Spring', été: 'Summer', automne: 'Fall' }[enTitre[1]!.toLowerCase()]} ${enTitre[2]}`,
      quote: p.title,
    };
  for (const s of all) {
    const m = SEASON.exec(s);
    if (
      m &&
      current(m[2] ?? m[3]!) &&
      !/graduat|founded|since|convocat|return(?:ing)? to|back to school|following/i.test(s)
    )
      return { value: `${cap(m[1] ?? m[4]!)} ${m[2] ?? m[3]}`, quote: around(s, m.index) };
  }
  for (const s of all) {
    const m = START.exec(s);
    if (
      m &&
      current(m[2]!) &&
      /\b(start|begin|term|commenc|from|duration|work period|date)/i.test(s) &&
      !/graduat|clos|deadline|apply by|\bdue\b/i.test(s)
    )
      return {
        value: `${{ january: 'Winter', may: 'Summer', september: 'Fall' }[m[1]!.toLowerCase()]} ${m[2]}`,
        quote: around(s, m.index),
      };
  }
  return p.terms?.length
    ? { value: p.terms.join(', '), quote: `Listed as ${p.terms.join(', ')}${p.list ? ` on ${p.list}` : ''}` }
    : null;
}
const months = (n: number[]) => {
  const u = [...new Set(n)].sort((a, b) => a - b);
  return `${u.join(u.length === 2 ? ' or ' : ', ')} month${u.length === 1 && u[0] === 1 ? '' : 's'}`;
};
function lengthIn(p: Post, all: string[]): Fact | null {
  const t = lengthsIn(p.title);
  if (t.length) return { value: months(t), quote: p.title };
  for (const s of all)
    if (
      /\b(co-?op|intern(?:ship)?|work term|term|placement|duration|contract|length|position|opportunity|role)\b/i.test(
        s,
      ) &&
      !/\b(experience|recent|within|past|last|every|probation|after|graduat\w*|review)\b/i.test(s)
    ) {
      const n = lengthsIn(s);
      if (n.length) return { value: months(n), quote: short(s) };
    }
  for (const s of all) {
    const w = /\b(\d{1,2})[- ]weeks?\b/i.exec(s);
    if (
      w &&
      Number(w[1]) >= 8 &&
      Number(w[1]) <= 52 &&
      /\b(co-?op|intern(?:ship)?|work term|placement|duration|contract|length|program)\b/i.test(s) &&
      !/\b(vacation|leave|notice|experience|every|within|before|after)\b/i.test(s)
    )
      return { value: `${w[1]} weeks`, quote: around(s, w.index) };
  }
  return p.lengths?.length
    ? { value: months(p.lengths), quote: `Listed as ${months(p.lengths)}${p.list ? ` on ${p.list}` : ''}` }
    : null;
}
const DOCS: [string, RegExp][] = [
  ['Resume', /\b(?:r[ée]sum[ée]|CV|curriculum vitae)\b/i],
  ['Cover letter', /\bcover(?:ing)? letter\b/i],
  ['Transcript', /\btranscripts?\b|\bgrades\b/i],
  ['Portfolio', /\bportfolio\b(?! compan| manag| of (?!work|your))/i],
  ['Proof of enrolment', /\b(?:proof of enrol|enrol+ment letter|confirmation of enrol)/i],
  ['References', /\breferences\b/i],
  ['Writing sample', /\bwriting samples?\b/i],
];
const ASKS =
  /\b(submit|attach|include|upload|provide|send|along with|must (?:have|be accompanied)|(?:required|following) (?:documents?|materials)|application (?:package|must|should)|apply with|with your)\b/i;
const STUDY =
  /\b(degree(?! of)|diploma|bachelor['’]?s?|undergraduate|master['’]?s?|ph\.?d|enrol+(?:ed|ment)|post-?\s?secondary|university|college|pursuing|student(?! organi| satellite| club| team| group| leader| life))\b/i;
const REQUIRED =
  /\b(requirements?|qualifications?|you(?:'ll| will)? (?:have|need|bring|are)|you(?:’ll|'re|’re)?(?: have| need| bring)|must[- ]haves?|what (?:we(?:’re|'re| are)? (?:looking|need)|you)|looking for|who you are|skills?|experience|eligib|about you|your background|bring to|need to succeed|candidates?|education|experience)\b/i;
const NICE = /\b(nice[- ]to[- ]haves?|preferred|assets?|bonus|plus(?:es)?|desirable|desired|good to have|extra)\b/i;
const OTHER =
  /\b(responsibilit|what you(?:’ll|'ll| will)? (?:do|be doing|learn|get|gain)|you will do|duties|day[- ]to[- ]day|benefits?|perks|we offer|offer you|why (?:join|work|you)|about (?:us|the (?:team|company|role))|how to apply|compensation|equal|accommodat|our (?:values|culture)|your impact|(?:about|in) (?:the|this) role|role overview|assignments|opportunity|next steps?)\b/i;
const PROSE =
  /^(?:you(?:['’]ll| will) (?!have|need|bring|be\b)|we(?:['’]re| are| have|['’]ve| offer| provide)\b|this data\b|our \w+ (?:is|are|has|have)\b)/i;
/** What the post asks for, one entry per line, in its own words. */
export function requirementsIn(description: string): Requirement[] {
  const out: Requirement[] = [];
  let mode: 'must' | 'nice' | null = null;
  const add = (raw: string, must: boolean) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    const skills = skillsIn(text);
    // Pay, and what the company does or promises, ask for nothing.
    if (payIn([text]) || (PROSE.test(text) && !/\byou(?:['’]ll| will)? (?:have|need|bring|are)\b/i.test(text))) return;
    if (text.length < (skills.length ? 1 : 8) || text.length > 420 || out.some((r) => r.text === text)) return;
    const study =
      STUDY.test(text) &&
      /\b(degree(?! of)|diploma|bachelor|enrol|pursuing (?!an? (?:\w+ )?(?:career|role|job))|student(?! organi| satellite| club| team| group| leader| life)|program(?!ming)|graduat|master['’]?s|ph\.?d|studying)/i.test(
        text,
      );
    out.push({
      text,
      must:
        must &&
        !/\b(?:is|are|would be|considered) (?:an? )?(?:strong |definite |big |great )?(?:asset|plus|bonus|preferred|nice to have)|\bpreferred\b|\(asset\)|\bnice to have\b/i.test(
          text,
        ),
      kind: study ? 'study' : skills.length ? 'skill' : 'judge',
      skills,
      any: /\bor\b|such as|e\.g\.|\blike\b|for example|one of|similar|and\/or|including/i.test(text),
    });
  };
  for (const b of blocks(description)) {
    if (b.kind === 'heading') {
      mode = NICE.test(b.text)
        ? 'nice'
        : OTHER.test(b.text) && !/requirement|qualif|you (?:will |'ll |’ll )?(?:have|bring|need)/i.test(b.text)
          ? null
          : REQUIRED.test(b.text)
            ? 'must'
            : null;
      continue;
    }
    if (b.kind === 'list') {
      if (mode) for (const i of b.items) add(i, mode === 'must');
      continue;
    }
    // A short line on its own is a heading, even when the site didn't mark it as one.
    const alone = b.text.replace(/[^\p{L}\p{N}&'’?,:/ -]/gu, '').trim();
    if (
      !b.text.includes('\n') &&
      alone.length < 60 &&
      !/[.!;]$/.test(b.text) &&
      !/: \S/.test(b.text) &&
      (NICE.test(alone) || REQUIRED.test(alone) || OTHER.test(alone) || alone === alone.toUpperCase())
    ) {
      mode = NICE.test(alone)
        ? 'nice'
        : OTHER.test(alone) && !/requirement|qualif/i.test(alone)
          ? null
          : REQUIRED.test(alone)
            ? 'must'
            : null;
      continue;
    }
    // A line that ends in a colon works as a heading for the list after it.
    const last = b.text.split('\n').at(-1)!;
    if (last.endsWith(':') && last.length < 120) {
      mode = NICE.test(last)
        ? 'nice'
        : OTHER.test(last) && !/requirement|qualif/i.test(last)
          ? null
          : REQUIRED.test(last)
            ? 'must'
            : null;
      continue;
    }
    if (mode)
      for (const s of b.text.split('\n').flatMap((l) => l.split(/(?<=[.!?])\s+(?=\p{Lu})/u)))
        if (skillsIn(s).length || (STUDY.test(s) && /pursuing|enrol|degree|diploma/i.test(s))) add(s, mode === 'must');
  }
  return out.slice(0, 40);
}
export function readFacts(p: Post): Facts {
  const all = sentences(p.description);
  const work = workIn(p.locations, p.title, p.description),
    says = {
      remote: /remote|à distance|#LI-Remote/i,
      hybrid: /hybrid|days? (?:a|per|each) ?week|days? (?:in|at)/i,
      onsite: /on-?site|in-?office|in[- ]person|sur place|présentiel/i,
    };
  const from =
    work && ([p.title, ...p.locations].find((s) => says[work].test(s)) ?? all.find((s) => says[work].test(s)));
  const listed =
    !work && p.work && /^(remote|hybrid|onsite|on-site|in_person)$/i.test(p.work)
      ? p.work.toLowerCase().replace(/on-site|in_person/, 'onsite')
      : null;
  const nice: Record<string, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'In person' };
  let deadline: Fact | null = null;
  for (const [i, s] of all.entries()) {
    const joined = s.length < 40 && all[i + 1] ? `${s} ${all[i + 1]}` : s,
      at = closesIn(s) ?? closesIn(joined);
    if (at) {
      const d = new Date(at);
      deadline = {
        value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        quote: short(closesIn(s) ? s : joined),
      };
      break;
    }
  }
  const study = all.find(
    (s) =>
      s.length < 420 &&
      /\b(pursuing|enrol+ed|working towards?|completing|currently (?:in|studying)|student in|degree in|diploma in)\b/i.test(
        s,
      ) &&
      STUDY.test(s),
  );
  return {
    pay: payIn(all),
    term: termIn(p, all),
    length: lengthIn(p, all),
    deadline,
    work:
      work && from
        ? { value: nice[work]!, quote: short(from) }
        : listed
          ? { value: nice[listed]!, quote: `Listed as ${nice[listed]!.toLowerCase()}${p.list ? ` on ${p.list}` : ''}` }
          : null,
    study: study ? { value: level(study), quote: short(study) } : null,
    documents: DOCS.flatMap(([value, re]) => {
      const s = all.find(
        (x, i) =>
          re.test(x) &&
          !/\b(?:than an?|no|without an?|not require an?|don['’]t need an?) (?:cover letter|resume|transcript|portfolio|references)\b/i.test(
            x,
          ) &&
          (ASKS.test(x) ||
            (x.length < 80 && all.slice(Math.max(0, i - 5), i).some((y) => y.endsWith(':') && ASKS.test(y)))),
      );
      return s ? [{ value, quote: around(s, re.exec(s)!.index) }] : [];
    }),
    requirements: requirementsIn(p.description),
  };
}
function level(s: string): string {
  const has = [
    [/bachelor|undergraduate|\bBSc\b|\bBA\b|\bBEng\b/i, "Bachelor's"],
    [/master|graduate degree|\bMSc\b|\bMBA\b/i, "Master's"],
    [/ph\.?d|doctora/i, 'PhD'],
    [/diploma|college/i, 'College diploma'],
  ]
    .filter(([re]) => (re as RegExp).test(s.replace(/post-?graduate|undergraduate degree/gi, (x) => x)))
    .map(([, n]) => n as string);
  const year = /\b(first|second|third|fourth|final|1st|2nd|3rd|4th)[- ]year\b/i.exec(s)?.[0];
  return [has.length ? has.join(' or ') : 'Current student', year && year.toLowerCase()].filter(Boolean).join(', ');
}
