import { blocks } from '../src/core/blocks.ts';
import { closesIn, fromLead } from '../src/core/closes.ts';
import { workIn } from '../src/core/work.ts';
import { stretchesIn, termAt, type Stretch } from './parts.ts';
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
    /\b(winter|spring|summer|fall|autumn)(?:\s*\/\s*(winter|spring|summer|fall|autumn))?(?:\s*\/\s*\w+)?\s+(?:of\s+)?(20\d\d)\b|\b(20\d\d)\s+(winter|spring|summer|fall|autumn)\b/gi,
  EITHER =
    /\b(winter|spring|summer|fall|autumn)\s+(?:or|and)\s+(?=(?:winter|spring|summer|fall|autumn)\s+(20\d\d)\b)/gi;
const A_YEAR = String.raw`(?:\s+\d{1,2}(?:st|nd|rd|th)?,?)?,?\s+(20\d\d)\b`,
  START = new RegExp(
    String.raw`\b(january|may|september)(?:\s*(?:\/|or)\s*(?:january|february|may|june|september|october))?${A_YEAR}`,
    'gi',
  ),
  /** "Starting June 2027": any month counts when the word is right in front of it. */
  STARTING = new RegExp(
    String.raw`\b(?:start|begin|commenc)\w*(?: dates?)?\s*:?\s*(?:in |on |from |as early as )?(january|february|march|april|may|june|july|august|september|october|november|december)${A_YEAR}`,
    'i',
  ),
  /** A date after these words is an end. */
  ENDS =
    /\b(?:to|until|till|through|by|end(?:s|ing)?(?: in| on| date:?)?|before)\s*(?:\w+\s*(?:\/|or)\s*)?$|[-–—]\s*$/i;
const SAISON = /(?<!\p{L})(hiver|printemps|été|automne)\s+(20\d\d)\b/iu;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1).toLowerCase();
const MONTH_NAMES = 'january february march april may june july august september october november december'.split(' ');
/** The term a job belongs to by its first month. A job that starts late in April is a summer job. */
const termFrom = (month: number) => termAt(month % 4 === 3 ? month + 1 : month);
const termNamed = (month: string, year: string) =>
  termFrom(Number(year) * 12 + MONTH_NAMES.indexOf(month.toLowerCase()));
/** Every season a sentence names with a year. "Summer 2027 or Fall 2027" is two choices. */
function seasonsIn(s: string, current: Current): { terms: string[]; at: number } | null {
  const all = [...s.matchAll(SEASON)]
    .map((m) => {
      const year = m[3] ?? m[4]!;
      // "Spring/Summer" is one term, from May to August.
      const name = m[1] && /spring/i.test(m[1]) && /summer/i.test(m[2] ?? '') ? 'summer' : (m[1] ?? m[5]!);
      return { term: `${cap(name)} ${year}`, year, at: m.index, end: m.index + m[0].length };
    })
    .filter((x) => current(x.year));
  const first = all[0];
  if (!first) return null;
  const terms = [first.term];
  for (let i = 1; i < all.length; i++) {
    if (!/^\s*(?:,|\/|&|,?\s*(?:or|and|and\/or))\s*$/i.test(s.slice(all[i - 1]!.end, all[i]!.at))) break;
    terms.push(all[i]!.term);
  }
  // "Summer or Fall 2027" gives the year only once.
  for (const m of s.matchAll(EITHER)) if (m.index + m[0].length === first.at) terms.unshift(`${cap(m[1]!)} ${m[2]}`);
  return { terms: [...new Set(terms)], at: first.at };
}
const NOT_THIS_JOB = /graduat|founded|since|convocat|return(?:ing)? to|back to school|following/i;
type Current = (year: string | number) => boolean;
/**
 * Last year's term is often left in a reused post, so a newer date anywhere wins. When last year's is the only one,
 * the job may be over, and the student has to hear that.
 */
function termIn(p: Post, all: string[], now: Date): Fact | null {
  const since = (first: number) => termFromYear(p, all, (year) => Number(year) >= first);
  return since(now.getFullYear()) ?? since(now.getFullYear() - 1);
}
function termFromYear(p: Post, all: string[], current: Current): Fact | null {
  const inTitle = seasonsIn(p.title, current);
  if (inTitle) return { value: inTitle.terms.join(', '), quote: p.title };
  const enTitre = SAISON.exec(p.title);
  if (enTitre && current(enTitre[2]!))
    return {
      value: `${{ hiver: 'Winter', printemps: 'Spring', été: 'Summer', automne: 'Fall' }[enTitre[1]!.toLowerCase()]} ${enTitre[2]}`,
      quote: p.title,
    };
  const dated = (s: string): Stretch | undefined =>
    stretchesIn(s).find((x) => x.from !== null && current(Math.floor(x.from / 12)));
  const long = dated(p.title);
  if (long) return { value: termFrom(long.from!), quote: p.title };
  for (const s of all) {
    const m = NOT_THIS_JOB.test(s) ? null : seasonsIn(s, current);
    if (m) return { value: m.terms.join(', '), quote: around(s, m.at) };
  }
  for (const s of all) {
    const m = dated(s);
    if (m) return { value: termFrom(m.from!), quote: around(s, m.at) };
  }
  const labels = labelled(all, p.description);
  if (labels && current(Math.floor(labels.from! / 12))) return { value: termFrom(labels.from!), quote: labels.quote };
  for (const s of [p.title, ...all]) {
    if (/graduat|clos|deadline|apply by|\bdue\b/i.test(s)) continue;
    const m =
      s === p.title || /\b(start|begin|term|commenc|from|duration|work period|date)/i.test(s)
        ? [...s.matchAll(START)].find((x) => current(x[2]!) && !ENDS.test(s.slice(0, x.index)))
        : null;
    const near = m ?? STARTING.exec(s);
    if (near && current(near[2]!)) return { value: termNamed(near[1]!, near[2]!), quote: around(s, near.index) };
  }
  return p.terms?.length
    ? { value: p.terms.join(', '), quote: `Listed as ${p.terms.join(', ')}${p.list ? ` on ${p.list}` : ''}` }
    : null;
}
/** "Start date" and "End date" on two lines of their own. */
function labelled(all: string[], description: string): (Stretch & { quote: string }) | null {
  for (let i = 1; i < all.length; i++) {
    const a = /^(?:\w+ )?start(?:ing)?(?: date)?\s*:\s*(.{4,30})$/i.exec(all[i - 1]!)?.[1],
      b = /^(?:\w+ )?end(?:ing)?(?: date)?\s*:\s*(.{4,30})$/i.exec(all[i]!)?.[1];
    if (!a || !b) continue;
    const [from, to] = spelled(a, b),
      found = from && to ? stretchesIn(`Work: ${from} to ${to}`)[0] : undefined;
    if (!found || found.from === null) return null;
    const both = `${all[i - 1]} ${all[i]}`;
    return { ...found, quote: description.replace(/\s+/g, ' ').includes(both) ? both : all[i - 1]! };
  }
  return null;
}
/** Dates in numbers, with the month written out. "05/03" is only read when the other date shows which one is the month. */
function spelled(...dates: [string, string]): (string | null)[] {
  const slash = dates.map((d) => /^(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/.exec(d)),
    first = slash.some((m) => m && Number(m[2]) > 12),
    second = slash.some((m) => m && Number(m[1]) > 12);
  return dates.map((d, i) => {
    const m = slash[i],
      iso = /^(20\d\d)-(\d\d)-(\d\d)\b/.exec(d);
    if (m && first === second) return null;
    const [year, month, day] = m ? [m[3], m[first ? 1 : 2], m[first ? 2 : 1]] : iso ? iso.slice(1) : [];
    return year ? `${cap(MONTH_NAMES[Number(month) - 1] ?? '?')} ${Number(day)}, ${year}` : d;
  });
}
const NUMBER: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    ten: 10,
    twelve: 12,
    sixteen: 16,
    quatre: 4,
    huit: 8,
    douze: 12,
    seize: 16,
  },
  A_NUMBER = String.raw`(?:(?:${Object.keys(NUMBER).join('|')})(?:\s*\(\d{1,2}\))?|\d{1,2})`,
  BETWEEN = String.raw`\s*(?:-|–|—|,\s*(?:or|and)?|\/|&|\b(?:to|or|and|ou|à|et)\b)\s*`,
  LENGTHS = new RegExp(
    String.raw`(?<![\p{L}\d.$-])(${A_NUMBER}(?:${BETWEEN}${A_NUMBER})*)\s*\+?\s*-?\s*(?:consecutive |calendar )?(?:months?|mos?|mois)(?!\p{L})`,
    'giu',
  );
/** Lengths stated outright. "4, 8 or 12 months" is three choices, and "8 to 16 months" has 12 inside it. */
function lengthsIn(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(LENGTHS)) {
    const parts = m[1]!.split(new RegExp(`(${BETWEEN})`, 'iu')),
      value = (s: string) => NUMBER[/^\p{L}+/u.exec(s)?.[0].toLowerCase() ?? ''] ?? Number(s);
    for (let i = 0; i < parts.length; i += 2) {
      const n = value(parts[i]!);
      if (!(n >= 1 && n <= 24)) continue;
      if (i && /[-–—]|\bto\b|à/i.test(parts[i - 1]!))
        for (let k = 4; k < n; k += 4) if (k > value(parts[i - 2]!)) out.add(k);
      out.add(n);
    }
  }
  return [...out];
}
const months = (n: number[]) => {
  const u = [...new Set(n)].sort((a, b) => a - b);
  return `${u.join(u.length === 2 ? ' or ' : ', ')} month${u.length === 1 && u[0] === 1 ? '' : 's'}`;
};
/** "For 16-month internships: …" speaks to some of the people who apply. */
const SOME = /^\W*for (?:an? |our |the )?\d+[- ]month/i;
function lengthIn(p: Post, all: string[]): Fact | null {
  const t = lengthsIn(p.title),
    inTitle = t.length ? t : stretchesIn(p.title).flatMap((x) => x.months);
  if (inTitle.length) return { value: months(inTitle), quote: p.title };
  for (const s of all)
    if (
      !SOME.test(s) &&
      !/\b(experience|recent|within|past|last|every|probation|after|graduat\w*|review)\b/i.test(s) &&
      (/\b(co-?op|intern(?:ship)?|work term|term|placement|duration|contract|length|position|opportunity|role|stage|durée)\b/i.test(
        s,
      ) ||
        /\bavailable for\b|\bmonths? (?:starting|beginning)\b/i.test(s) ||
        stretchesIn(s).length)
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
  const labels = labelled(all, p.description);
  if (labels) return { value: months(labels.months), quote: labels.quote };
  for (const s of all) {
    const found = SOME.test(s) ? [] : stretchesIn(s);
    if (found.length) return { value: months(found.flatMap((x) => x.months)), quote: around(s, found[0]!.at) };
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
    /\b(requirements?|qualifications?|you(?:'ll| will)? (?:have|need|bring|are)|you(?:’ll|'re|’re)?(?: have| need| bring)|must[- ]haves?|what (?:we(?:’re|'re| are)? (?:looking|need)|you)|looking for|who you are|skills?|experience|eligib|about you|your background|bring to|need to succeed|candidates?|education|experience|ideal (?:intern|student)|ask that you)\b/i,
  /** A heading that a site turned into one more bullet. */
  STRAY = /^(?:who you are|about you|what you(?:['’]ll)? (?:bring|need)|requirements|qualifications):?$/i;
const NICE = /\b(nice[- ]to[- ]haves?|preferred|assets?|bonus|plus(?:es)?|desirable|desired|good to have|extra)\b/i;
const OTHER =
  /\b(responsibilit|what you(?:’ll|'ll| will)? (?:do|be doing|learn|get|gain)|you will do|duties|day[- ]to[- ]day|benefits?|perks|we offer|offer you|why (?:join|work|you)|about (?:us|the (?:team|company|role))|how to apply|compensation|equal|accommodat|our (?:values|culture)|your impact|(?:about|in) (?:the|this) role|role overview|assignments|opportunity|next steps?)\b/i;
const PROSE =
  /^(?:you(?:['’]ll| will) (?!have|need|bring|be\b)|we(?:['’]re| are| have|['’]ve| offer| provide)\b|this data\b|our \w+ (?:is|are|has|have)\b)/i;
/** "A background in mechanical engineering" asks for a field of study without the word degree. */
const BACKGROUND =
  /\bbackground in\b[^.;]{0,60}\b(?:engineering|computer science|business|commerce|finance|accounting)\b/i;
const BONUS =
    /\b(?:is|are|would be|considered) (?:an? )?(?:strong |definite |big |great )?(?:asset|plus|bonus|preferred|nice to have)|\bpreferred\b|\(asset\)|\bnice to have\b/i,
  NEEDED = /(?<!\bnot )\b(?:required|mandatory|must)\b/i;
/** Who the job is for, said outside of any list. */
const OWN =
    /^\W*(?:education\s*:(?=.*\b(?:enrol\w*|pursuing|degree|program|diploma)\b)|you(?: are|['’]re) (?:currently |presently )?enrolled\b|your (?:program|degree|major) is in\b)/i,
  /** Being in a program, or getting a clearance, is needed even under "Desired education". */
  FIRMLY =
    /^\W*(?:must\b|(?:currently |presently )?enrolled\b|working towards?\b|able to obtain\b[^.;]*\bclearance\b)/i;
/** What the post asks for, one entry per line, in its own words. */
export function requirementsIn(description: string): Requirement[] {
  const out: Requirement[] = [];
  let mode: 'must' | 'nice' | null = null,
    school = false;
  const add = (raw: string, must: boolean) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    const skills = skillsIn(text);
    // Pay, and what the company does or promises, ask for nothing.
    if (payIn([text]) || (PROSE.test(text) && !/\byou(?:['’]ll| will)? (?:have|need|bring|are)\b/i.test(text))) return;
    if (text.length < (skills.length ? 1 : 8) || text.length > 420 || out.some((r) => r.text === text)) return;
    const study =
      BACKGROUND.test(text) ||
      OWN.test(text) ||
      (STUDY.test(text) &&
        /\b(degree(?! of)|diploma|bachelor|enrol|pursuing (?!an? (?:\w+ )?(?:career|role|job))|student(?! organi| satellite| club| team| group| leader| life)|program(?!ming)|graduat|master['’]?s|ph\.?d|studying)/i.test(
          text,
        ));
    out.push({
      text,
      must:
        must &&
        // "In a co-op program; earlier experience is an asset" still needs the program.
        text.split(/;|(?<=[.!?])\s+(?=\p{Lu})/u).some((x) => !BONUS.test(x) || NEEDED.test(x)),
      kind: study ? 'study' : skills.length ? 'skill' : 'judge',
      skills,
      any: /\bor\b|such as|e\.g\.|\blike\b|for example|one of|similar|and\/or|including/i.test(text),
    });
  };
  // Some sites put the dot on one line and its words on the next.
  for (const b of blocks(description.replace(/^[ \t]*[•·][ \t]*\n\s*/gm, '• '))) {
    if (b.kind === 'heading') {
      mode = NICE.test(b.text)
        ? 'nice'
        : OTHER.test(b.text) && !/requirement|qualif|you (?:will |'ll |’ll )?(?:have|bring|need)/i.test(b.text)
          ? null
          : REQUIRED.test(b.text)
            ? 'must'
            : null;
      school = mode === 'nice' && /\beducation\b/i.test(b.text);
      continue;
    }
    if (b.kind === 'list') {
      for (const i of b.items)
        if (STRAY.test(i.trim())) mode = 'must';
        else if (mode) add(i, mode === 'must' || (school && FIRMLY.test(i)));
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
    for (const s of b.text.split('\n').flatMap((l) => l.split(/(?<=[.!?])\s+(?=\p{Lu})/u)))
      if (OWN.test(s)) add(s, true);
      else if (mode)
        if (skillsIn(s).length || (STUDY.test(s) && /pursuing|enrol|degree|diploma/i.test(s))) add(s, mode === 'must');
  }
  return out.slice(0, 40);
}
export function readFacts(p: Post, now: Date = new Date()): Facts {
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
        quote: short(fromLead(closesIn(s) ? s : joined)),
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
    term: termIn(p, all, now),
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
