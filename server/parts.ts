import type { Profile } from '../src/resume/profile.ts';
import { areasOf } from './areas.ts';
import type { Requirement } from './facts.ts';
import type { Part, PartKind, Setup } from './setup.ts';
import { skillsAt, skillsIn } from './skills.ts';

/** Splits what a post asks for into parts, and answers each one by itself. The rules only read: they never guess. */
export interface Proof {
  text: string;
  where: string;
  for: string[];
}
export interface Line {
  id: string;
  text: string;
  where: string;
}
export type Answer = Part['answer'];
/** An answer and what it rests on. */
interface Said {
  answer: Answer;
  proof?: Proof[];
}
/** When a job runs, in months counted from year 0. */
export interface Run {
  from: number;
  to: number | null;
}
/** One thing a sentence asks for. Reading it once is enough for every person. */
export interface Limit {
  kind: PartKind;
  name: string;
  at: number;
  end: number;
  /** Preferred, not needed. */
  soft: boolean;
  /** The post leaves a way around it, so a clear "no" here is still only a "check this". */
  loose: boolean;
  /** Worth showing next to a requirement, but too common or too vague to hold against a job. */
  minor: boolean;
  ask: (me: Me, run?: Run) => Said;
}
type Months = [from: number, to: number];
interface School {
  proof: Proof;
  degree: string;
  school: string;
  level: Level | null;
  from: Months | null;
  to: Months | null;
}
const LEVELS = ['diploma', 'bachelor', 'master', 'phd'] as const;
type Level = (typeof LEVELS)[number];

/** Every line a resume could prove something with, in the person's own words. Bullets first: showing beats listing. */
export function linesOf(p: Profile): Line[] {
  return [
    ...[...p.projects, ...p.experience].flatMap((e) => [
      ...e.bullets.map((b) => ({ id: b.id, text: b.text, where: e.title })),
      ...(e.note ? [{ id: `${e.id}-note`, text: e.note, where: e.title }] : []),
    ]),
    ...p.education.flatMap((e) =>
      e.details.map((d, i) => ({ id: `${e.id}-${i}`, text: d, where: e.school || e.degree })),
    ),
    ...p.skills.map((g, i) => ({ id: `s${i}`, text: g.items.join(', '), where: 'Skills' })),
    ...(p.summary ? [{ id: 'summary', text: p.summary, where: 'Summary' }] : []),
  ];
}

// ---------------------------------------------------------------- dates

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b\.?`,
  SEASON = String.raw`(?:[Ww]inter|[Ss]pring|[Ss]ummer|[Ff]all|[Aa]utumn|WINTER|SPRING|SUMMER|FALL)\b`,
  YEAR = String.raw`(?:19|20)\d\d`,
  WHEN = new RegExp(
    String.raw`\b(${MONTH}|${SEASON})(?:\s?\/\s?${SEASON})?(?:\s+\d{1,2}(?:st|nd|rd|th)?\b(?!\d))?(?:,?\s+(?:of\s+)?(${YEAR})\b)?|\b(0?[1-9]|1[0-2])\/(${YEAR})\b|\b(${YEAR})-(0[1-9]|1[0-2])\b|\b(${YEAR})\b`,
    'g',
  );
const SEASONS: Record<string, Months> = {
  winter: [0, 3],
  spring: [3, 5],
  summer: [4, 7],
  fall: [8, 11],
  autumn: [8, 11],
};
interface Moment {
  months: Months;
  at: number;
  end: number;
  named: boolean;
}
/** Every date in a text. "May to August 2027" gives both months the same year. */
function moments(text: string): Moment[] {
  const found = [...text.matchAll(WHEN)].map((m) => {
    const name = m[1]?.toLowerCase(),
      season = name && SEASONS[name],
      month = m[3] ? Number(m[3]) - 1 : m[6] ? Number(m[6]) - 1 : name ? MONTHS.indexOf(name.slice(0, 3)) : -1;
    const span: Months | null = season ? season : month >= 0 ? [month, month] : null;
    return {
      span,
      year: Number(m[2] ?? m[4] ?? m[5] ?? m[7] ?? 0),
      at: m.index,
      end: m.index + m[0].length,
      named: !!span,
    };
  });
  for (let i = found.length - 2; i >= 0; i--) {
    const a = found[i]!,
      b = found[i + 1]!;
    if (!a.year && b.year && b.at - a.end < 22 && a.span)
      a.year = b.span && b.span[0] < a.span[0] ? b.year - 1 : b.year;
  }
  return found
    .filter((x) => x.year)
    .map((x) => ({
      months: [x.year * 12 + (x.span?.[0] ?? 0), x.year * 12 + (x.span?.[1] ?? 11)],
      at: x.at,
      end: x.end,
      named: x.named,
    }));
}
const MONTHS_LONG = 'January February March April May June July August September October November December'.split(' ');
export const monthOf = (d: Date): number => d.getFullYear() * 12 + d.getMonth();
/** Start and end of something on a resume. A lone date is an end for school and a start for work. */
function ranged(dates: string, lone: 'from' | 'to', now: number): { from: Months | null; to: Months | null } {
  const t = moments(dates).map((m) => m.months),
    still = /present|current|now\b|ongoing|today/i.test(dates);
  if (!t.length) return { from: null, to: null };
  if (t.length > 1) return { from: t[0]!, to: t.at(-1)! };
  if (still) return { from: t[0]!, to: lone === 'from' ? [now, now] : null };
  return lone === 'to' ? { from: null, to: t[0]! } : { from: t[0]!, to: t[0]! };
}

// ---------------------------------------------------------------- the person

/** What a person said and what their resume shows, read once. */
export interface Me {
  setup: Setup;
  now: number;
  schools: School[];
  known: (Line & { skills: Set<string> })[];
  jobs: { proof: Proof; skills: Set<string>; from: Months; to: Months }[];
  /** The first month anything on the resume happened. */
  earliest: number | null;
  finish: { months: Months; proof: Proof } | null;
  year: { from: number; to: number; proof: Proof } | null;
}
function levelOf(degree: string): Level | null {
  if (/ph\.?\s?d|doctora/i.test(degree)) return 'phd';
  if (/\bmaster|\bM\.?(?:Sc|Eng|BA|ASc|HSc|A|S|Math|Des|Ed|CS)\b/i.test(degree)) return 'master';
  if (
    /bachelor|\bB\.?(?:Sc|Eng|ASc|A|BA|Com|Comm|Des|Math|S|CS|FA|HSc|Tech|Ed)\b|\bHB\w+|undergrad|honou?rs/i.test(
      degree,
    )
  )
    return 'bachelor';
  return /diploma|certificate|\bDEC\b|\bAEC\b|cegep/i.test(degree) ? 'diploma' : null;
}
/** Where an answer comes from when the person gave it themselves. */
export const MINE = 'Your setup';
const mine = (text: string): Proof[] => [{ text, where: MINE, for: [] }];
export function read(profile: Profile | null, setup: Setup, at: Date): Me {
  const now = monthOf(at);
  const schools = (profile?.education ?? []).map((e): School => ({
    proof: { text: [e.degree, e.dates].filter(Boolean).join(', '), where: e.school, for: [] },
    degree: e.degree,
    school: e.school,
    level: levelOf(e.degree),
    ...ranged(e.dates, 'to', now),
  }));
  const known = (profile ? linesOf(profile) : []).map((l) => {
    const skills = skillsIn(l.text);
    return { ...l, skills: new Set([...skills, ...broadIn(l.text, skills)]) };
  });
  const jobs = (profile?.experience ?? []).flatMap((e) => {
    const { from, to } = ranged(e.dates, 'from', now);
    if (!from || !to) return [];
    return {
      proof: { text: [e.title, e.dates].filter(Boolean).join(', '), where: e.org || e.title, for: [] },
      skills: new Set(skillsIn([e.title, e.note, ...e.bullets.map((b) => b.text)].join('\n'))),
      from,
      to,
    };
  });
  const starts = [
    ...schools.flatMap((s) => (s.from ? [s.from[0]] : [])),
    ...jobs.map((j) => j.from[0]),
    ...(profile?.projects ?? []).flatMap((p) => ranged(p.dates, 'from', now).from?.[0] ?? []),
  ];
  const last = schools.filter((s) => s.to).sort((a, b) => b.to![1] - a.to![1])[0];
  const said = setup.graduates && /^(\d{4})-(\d\d)$/.exec(setup.graduates);
  const open = last?.from && last.to![1] >= now ? last : undefined;
  return {
    setup,
    now,
    schools,
    known,
    jobs,
    earliest: starts.length ? Math.min(...starts) : null,
    finish: said
      ? {
          months: [Number(said[1]) * 12 + Number(said[2]) - 1, Number(said[1]) * 12 + Number(said[2]) - 1],
          proof: mine(`You finish in ${MONTHS_LONG[+said[2]! - 1]} ${said[1]}`)[0]!,
        }
      : last
        ? { months: last.to!, proof: last.proof }
        : null,
    // Dates on a resume can't show which year someone is in, only that they can't be past a certain one.
    year: setup.year
      ? { from: setup.year, to: setup.year, proof: mine(`Year ${setup.year}`)[0]! }
      : open
        ? { from: 0, to: Math.max(1, Math.floor((now - open.from![0]) / 12) + 1), proof: open.proof }
        : null,
  };
}
/** The degree that counts now: the highest one still going, or else the highest one. */
function studying(me: Me): School | undefined {
  const rank = (s: School) => (s.level ? LEVELS.indexOf(s.level) : -1),
    best = (l: School[]) => [...l].sort((a, b) => rank(b) - rank(a))[0];
  return best(me.schools.filter((s) => s.to && s.to[1] >= me.now)) ?? best(me.schools);
}
/** In school now. Null when the resume doesn't say. */
function inSchool(me: Me): boolean | null {
  if (me.setup.year || me.setup.coop) return true;
  if (!me.finish) return null;
  return me.finish.months[0] >= me.now ? true : me.finish.months[1] < me.now ? false : null;
}

// ---------------------------------------------------------------- reading a sentence

const SOFT =
    /\b(?:prefer\w*|ideal(?:ly)?|assets?|nice[- ]to[- ]have|bonus|(?:a|big|strong|definite) plus|desir(?:ed|able)|would be (?:great|helpful|an? \w+)|is helpful|not (?:required|mandatory|necessary)|optional|encouraged|typical(?:ly)?|atout|souhaitable)\b/gi,
  HARD = /\b(?:required|requires?|must|mandatory|necessary|essential|needed|obligatoire|requise?)\b/i;
/** Preferred words only reach back to the last "required". "English is required, French is an asset" needs English. */
function softAt(text: string, at: number, end: number): boolean {
  let from = 0;
  for (const m of text.matchAll(/[;•]|[.!?]\s/g)) {
    if (m.index >= end) break;
    from = m.index + 1;
  }
  const rest = text.slice(end).search(/[;•]|[.!?](?:\s|$)/),
    to = rest < 0 ? text.length : end + rest,
    clause = text.slice(from, to);
  for (const m of clause.matchAll(SOFT)) {
    const s = from + m.index;
    const between = s > end ? text.slice(end, s) : text.slice(s + m[0].length, at);
    if (!HARD.test(between)) return true;
  }
  return false;
}
const EQUIVALENT =
    /\bor (?:an? )?(?:equivalent|comparable|similar)\b(?! (?:field|program|discipline|degree|major|area|stud))/i,
  AROUND =
    /may also be|(?:also|are) (?:welcome|encouraged|considered)|\bnot (?:strictly )?required\b|\bmay be (?:required|needed|asked)\b|\bif (?:required|applicable)\b|\b(?:exceptional|exceptionally)\b|\bor\W*$|we(?:'|’)ll (?:still )?want to talk/i;
const FIRST = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
  COUNT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10 };
const count = (s: string) => COUNT[s.toLowerCase()] ?? Number(s);
const list = (names: string[], and = 'or') =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`;

const ORD = String.raw`(?:first|second|third|fourth|fifth|final|penultimate|1st|2nd|3rd|4th|5th)`,
  YEARS_OF_STUDY = new RegExp(
    String.raw`\b(${ORD}(?:[\s-]years?)?(?:(?:\s*,\s*(?:or\s+|and\s+)?|\s*\/\s*|\s*[-–]\s*(?=\d|[a-z]+[\s-]year)|\s+(?:or|and|to)\s+)(?:in (?:your |their )?)?${ORD}(?:[\s-]years?)?)*)[\s-]*(?:years?\b|(?<=years?\b))`,
    'gi',
  ),
  YEARS_DONE =
    /\b(?:(at least|minimum(?: of)?|over)\s+)?(\d|one|two|three|four)(\+?)\s*(?:\(\d\)\s*)?(?:full |academic )?years?\s+(?:completed|of (?:an? |their |your |the )?(?:[\p{L}-]+ ){0,3}?(?:university|post-?\s?secondary|college|undergrad\w*|bachelor\S*|academic(?! (?:or \w+ )?experience)|study|studies|education|school\w*|degree|program))/giu,
  STUDENT =
    /stud(?:y|ies|ent)|enrol|program|degree|universit|college|undergrad|school|co-?op|bachelor|diploma|standing|sophomore|academic|complet|applicants?|candidates?|\bin (?:your |their )?(?:first|second|third|fourth|final|[1-5](?:st|nd|rd|th)) /i;
function yearLimits(t: string): Raw[] {
  if (!/years?\b/i.test(t) || !STUDENT.test(t)) return [];
  const out: Raw[] = [];
  for (const m of t.matchAll(YEARS_OF_STUDY)) {
    const before = t.slice(Math.max(0, m.index - 45), m.index),
      after = t.slice(m.index + m[0].length, m.index + m[0].length + 45);
    if (/^\s*(?:of (?:operation|business|employment|the (?:contract|program))|with (?:us|the)|on the job)/i.test(after))
      continue;
    const words = [...m[1]!.matchAll(new RegExp(ORD, 'gi'))].map((w) => w[0].toLowerCase()),
      set = words
        .map((w) => (/^\d/.test(w) ? Number(w[0]) : FIRST.indexOf(w) + 1))
        .filter((n) => n > 0)
        .sort((a, b) => a - b),
      final = words.includes('final'),
      nextToLast = words.includes('penultimate'),
      up =
        /^\s*(?:students? |standing |level )?(?:or|and) (?:above|higher|later|beyond|up\b|upwards|greater)|^\s*\+/i.test(
          after,
        ) || /(?:at least|minimum(?: of)?|no less than)(?: (?:their|your|a|the))?\s*$/i.test(before),
      enter = /\b(?:entering|going into|heading into|starting)\b[^,;]*$/i.test(before),
      done = /\b(?:completed|(?<!towards? (?:the )?)completion of|finished|have completed)\b[^,;]*$/i.test(before),
      later =
        /at the time of|as of|by the (?:start|time)|at the start|when the|during the (?:work )?term|next (?:fall|year|september)/i.test(
          t.slice(m.index),
        );
    if (/graduate programs? count|postgraduate|master.?s/i.test(t) && !set.length && !final) continue;
    const said = list([
      ...set.map((n) => FIRST[n - 1]!),
      ...(nextToLast ? ['second last'] : []),
      ...(final ? ['final'] : []),
    ]);
    out.push({
      kind: 'year',
      name: done
        ? `${list(set.map((n) => FIRST[n - 1]!))} year completed`
        : `${enter ? 'going into ' : ''}${said} year${up ? ' or above' : ''}`,
      at: m.index,
      end: m.index + m[0].length,
      ask: (me, run) => {
        const y = me.year,
          answers: Said[] = [];
        // Someone in graduate school may also call it their second year.
        const higher = LEVELS.indexOf(studying(me)?.level ?? 'diploma') > 1;
        if (set.length && !y) answers.push({ answer: 'ask' });
        if (set.length && y) {
          const min = set[0]!,
            max = up ? 9 : set.at(-1)!,
            in_ = (n: number) => (up ? n >= min : set.includes(n)),
            exact = y.from === y.to,
            n = y.to;
          let a: Answer;
          if (done) a = n - 1 >= min ? (up || n - 1 <= max ? 'yes' : 'ask') : n === min ? 'ask' : 'no';
          else if (enter) a = in_(n + 1) ? 'yes' : in_(n) ? 'ask' : 'no';
          else a = in_(n) ? 'yes' : 'no';
          // By next fall they are a year further.
          const nextYear = me.now - (me.now % 12) + (me.now % 12 < 8 ? 8 : 20);
          if (a === 'no' && !enter && in_(n + 1) && (later || (run && run.from >= nextYear))) a = 'ask';
          if (!exact && a === 'no' && n > max) a = 'ask';
          if (!exact && a === 'yes') a = 'ask';
          answers.push({ answer: a === 'no' && higher ? 'ask' : a, proof: [y.proof] });
        }
        if (final || nextToLast) {
          const f = me.finish;
          if (!f) {
            const early = !!y && y.to <= 2 && studying(me)?.level === 'bachelor';
            answers.push({ answer: early ? 'no' : 'ask', proof: early ? [y.proof] : undefined });
          } else {
            const [lo, hi] = [f.months[0] - me.now, f.months[1] - me.now],
              [a, b] = final ? [0, 12] : [13, 24];
            answers.push({
              answer: lo >= a! && hi <= b! ? 'yes' : lo > b! + 4 || hi < a! - 2 ? 'no' : 'ask',
              proof: [f.proof],
            });
          }
        }
        return best(answers);
      },
    });
  }
  const upper = /\b(?:upper|senior)[- ]year\b/i.exec(t);
  if (upper)
    out.push({
      kind: 'year',
      name: 'an upper year',
      at: upper.index,
      end: upper.index + upper[0].length,
      ask: (me) => {
        const y = me.year;
        if (!y) return { answer: 'ask' };
        // Schools don't agree on second year.
        return { answer: y.from >= 3 ? 'yes' : y.to < 2 ? 'no' : 'ask', proof: [y.proof] };
      },
    });
  for (const m of t.matchAll(YEARS_DONE)) {
    const n = count(m[2]!);
    out.push({
      kind: 'year',
      name: `${n} ${n === 1 ? 'year' : 'years'} of school completed`,
      at: m.index,
      end: m.index + m[0].length,
      ask: (me) => {
        const y = me.year;
        if (!y) return { answer: 'ask' };
        const a: Answer = y.from - 1 >= n ? 'yes' : y.to >= n ? 'ask' : 'no';
        return { answer: a, proof: [y.proof] };
      },
    });
  }
  return out;
}
type Raw = Omit<Limit, 'soft' | 'loose' | 'minor'> & Partial<Pick<Limit, 'soft' | 'loose' | 'minor'>>;
/** One of several is enough. */
const best = (all: Said[]): Said =>
  all.find((a) => a.answer === 'yes') ?? all.find((a) => a.answer === 'ask') ?? all[0] ?? { answer: 'ask' };

const label = (m: number) =>
  `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m % 12]} ${Math.floor(m / 12)}`;
/** When a post wants people to finish school. */
function graduationLimits(t: string): Raw[] {
  if (!/20\d\d/.test(t)) return [];
  const m =
    /(?:graduat(?!e (?:development|program|school|stud))\w*|convocat\w*|\b(?:obtain|complet|earn|receiv|finish|conferr)\w*[^.;]{0,40}\b(?:degree|bachelor|master|diploma|program|studies)\w*|\bdegree[^.;]{0,90}\b(?:completed|conferred|obtained))[^.;]*/i.exec(
      t,
    );
  if (!m) return [];
  // "Completed in 2025, or graduating by August 2027" is one window that starts before the word "graduating".
  const start = /\bcompleted in\b|\bgraduates? from\b/i.exec(t),
    at = start && start.index < m.index ? start.index : m.index,
    text = t.slice(at, m.index + m[0].length),
    when = moments(text).filter((x) => x.months[0] >= 2000 * 12);
  if (!when.length) return [];
  let from = Math.min(...when.map((x) => x.months[0])),
    to = Math.max(...when.map((x) => x.months[1]));
  const years = (a: number, b: number) => [Math.floor(a / 12), Math.floor(b / 12)] as const,
    exact = when.every((x) => x.named && x.months[0] === x.months[1]);
  const [a, b] = years(from, to),
    later = /\b(or later|onwards?|after|no earlier|and beyond|or beyond)\b/i.test(text),
    before = !later && /\b(or earlier|before|by|no later|prior to)\b/i.test(text);
  const said = later
    ? `${exact ? label(from) : a} or later`
    : before
      ? `by ${exact ? label(to) : b}`
      : exact && from !== to
        ? `${label(from)} to ${label(to)}`
        : exact
          ? `in ${label(from)}`
          : a === b
            ? `in ${a}`
            : `${a} to ${b}`;
  if (later) to = Infinity;
  if (before) from = 0;
  return [
    {
      kind: 'dates',
      name: `graduating ${said}`,
      at,
      end: at + when.at(-1)!.end,
      ask: (me) => {
        const f = me.finish;
        if (!f) return { answer: 'ask' };
        const [lo, hi] = f.months;
        return { answer: lo >= from && hi <= to ? 'yes' : hi < from || lo > to ? 'no' : 'ask', proof: [f.proof] };
      },
    },
  ];
}
function schoolLimits(t: string): Raw[] {
  const out: Raw[] = [];
  const back =
    /\b(?:return(?:ing)?|going back)(?: \w+){0,2} (?:to )?(?:(?:their|your|the|full[- ]time|a|an) ?){0,3}(?:school|stud(?:y|ies)|classes|(?:degree|academic)[- ]?(?:program|studies)?|program|university|college)|(?:continuing|completing|resuming) (?:their|your|current) (?:current )?studies (?:after|following)|\b(?:semester|quarter|term)s?(?:\/\w+)? (?:of (?:school|study) )?(?:remaining|left)/i.exec(
      t,
    );
  if (back)
    out.push({
      kind: 'program',
      name: 'going back to school after the job',
      at: back.index,
      end: back.index + back[0].length,
      ask: (me, run) => {
        const f = me.finish;
        if (!f) return { answer: 'ask' };
        const end = run?.to ?? me.now + 24;
        // Their own answer can show there is school left. Dates on a resume can't show what they plan.
        if (f.months[0] > end) return me.setup.graduates ? { answer: 'yes', proof: [f.proof] } : { answer: 'ask' };
        return { answer: f.months[1] < (run?.from ?? me.now) ? 'no' : 'ask', proof: [f.proof] };
      },
    });
  const coop =
    /\b(?:enrol\w*|regist\w*|student|participat\w*|part of|good standing|pursuing|eligib\w*|member)\b[^.;]{0,90}\bco-?op\b[^.;]{0,25}\b(?:programs?|programmes?|students?|stream|option|education)\b|\bco-?op (?:students? only|eligible|enrol\w+)\b|\b(?:university|college|school|formal|recognized|accredited|post-?secondary)(?:\/\w+)?(?: \w+)? co-?op programs?\b|\b(?:in|through|by) (?:an?|your|their)(?: \w+){0,3} co-?op programs?\b/i.exec(
      t,
    );
  if (coop && !/\bour co-?op program|this co-?op program/i.test(coop[0])) {
    const end = coop.index + coop[0].length,
      also =
        /\bintern(?:ship)?\b/i.test(coop[0]) ||
        /^\W*or\b/i.test(t.slice(end)) ||
        /\bor (?:an? )?(?:\w+ )?co-?op\b/i.test(coop[0]);
    out.push({
      kind: 'program',
      name: /\bintern(?:ship)?\b/i.test(coop[0])
        ? 'a co-op or internship program at your school'
        : 'a co-op program at your school',
      at: coop.index,
      end: coop.index + coop[0].length,
      ask: (me) => {
        if (me.setup.coop !== null)
          return {
            answer: me.setup.coop ? 'yes' : also ? 'ask' : 'no',
            proof: mine(me.setup.coop ? 'In a co-op program' : 'Not in a co-op program'),
          };
        const s = me.schools.find((x) => /\bco-?op\b/i.test(x.degree) && (!x.to || x.to[1] >= me.now));
        return s ? { answer: 'yes', proof: [s.proof] } : { answer: 'ask' };
      },
    });
  } else {
    const intern =
      /\b(?:enrol\w*|regist\w*|eligib\w*)\b[^.;]{0,60}\b(?:internship|work[- ]integrated learning|work[- ]study) programs?\b/i.exec(
        t,
      );
    if (intern)
      out.push({
        kind: 'program',
        name: 'an internship program at your school',
        at: intern.index,
        end: intern.index + intern[0].length,
        ask: (me) => (me.setup.coop ? { answer: 'yes', proof: mine('In a co-op program') } : { answer: 'ask' }),
      });
  }
  const recent = /\b(?:recent(?:ly)?|new) graduat(?:es?|ed)\b/i.exec(t);
  if (recent)
    out.push({
      kind: 'dates',
      name: 'a finished degree',
      at: recent.index,
      end: recent.index + recent[0].length,
      loose:
        !/^\W*(?:an? )?(?:recent|new) graduate/i.test(t) ||
        /\bor\b[^.;]{0,20}\b(?:in|current|final|intern|student)/i.test(t),
      ask: (me) => {
        const f = me.finish;
        if (!f) return { answer: 'ask' };
        const ago = me.now - f.months[1];
        // "Currently enrolled in, or recently graduated from" takes both.
        const still = /\b(?:current|enrol|pursuing|student)/i.test(t) && inSchool(me);
        return {
          answer: still || (ago >= 0 && ago <= 24) ? 'yes' : f.months[0] > me.now ? 'no' : 'ask',
          proof: [f.proof],
        };
      },
    });
  const full = /\bfull[- ]time (?:student|stud(?:y|ies)|enrol\w+|basis)|\benrol\w+ full[- ]time/i.exec(t);
  if (full)
    out.push({
      kind: 'program',
      name: 'full time studies',
      at: full.index,
      end: full.index + full[0].length,
      minor: true,
      ask: () => ({ answer: 'ask' }),
    });
  const canada =
    /\b(?:(?:an? )?(?:accredited |recognized |approved )*canad(?:ian|a) (?:post-?secondary|universit\w+|college|school|institution|academic)[^,.;]{0,40}|(?:universit\w+|college|school|institution)[^,.;]{0,25} in canada\b)/i.exec(
      t,
    );
  if (canada)
    out.push({
      kind: 'program',
      name: 'a school in Canada',
      at: canada.index,
      end: canada.index + canada[0].length,
      minor: true,
      ask: (me) => {
        const s = me.schools.find((x) => CANADIAN.test(x.school));
        return s ? { answer: 'yes', proof: [s.proof] } : { answer: 'ask' };
      },
    });
  const named =
    /\b(?:at|from|through) (?:the )?((?:University of (?!Applied)\p{Lu}[\p{L}.'-]+(?: \p{Lu}\p{L}+)?|(?:\p{Lu}[\p{L}.'-]+ ){1,3}(?:University|College|Polytechnic))(?: or (?:the )?(?:\p{Lu}[\p{L}.'-]*(?: of)? ?){1,4})?)/u.exec(
      t,
    );
  if (named && /enrol|student|program|pursuing/i.test(t) && !/(?:Canadian|University or) /.test(named[1]!))
    out.push({
      kind: 'program',
      name: `studying at ${named[1]!.replace(/[\s.]+$/, '')}`,
      at: named.index,
      end: named.index + named[0].length,
      ask: (me) => {
        const s = me.schools.find((x) => x.school && named[1]!.toLowerCase().includes(x.school.toLowerCase()));
        return s ? { answer: 'yes', proof: [s.proof] } : { answer: 'ask' };
      },
    });
  return out;
}
const CANADIAN =
  /\b(?:canad\w*|toronto|waterloo|mcgill|mcmaster|queen['’]s|western university|western ontario|ottawa|carleton|york university|metropolitan|ryerson|guelph|laurier|brock|trent|lakehead|laurentian|windsor|ontario tech|concordia|montr[ée]al|laval|sherbrooke|dalhousie|acadia|memorial|new brunswick|saint mary|st\. francis xavier|british columbia|simon fraser|victoria|alberta|calgary|lethbridge|athabasca|saskatchewan|regina|manitoba|winnipeg|seneca|sheridan|humber|centennial|george brown|conestoga|mohawk|fanshawe|algonquin|bcit|langara|douglas college|nait|sait|nscc|ubc|sfu|uoft)\b/i;

function levelLimits(t: string): Raw[] {
  const hits: { level: Level | 'any'; at: number; end: number }[] = [];
  const add = (level: Level | 'any', re: RegExp) => {
    for (const m of t.matchAll(re)) hits.push({ level, at: m.index, end: m.index + m[0].length });
  };
  add(
    'bachelor',
    /\bbachelor\S*(?: of \w+(?= in\b))?(?: degrees?)?|\bundergrad(?:uate)?s?\b(?: degrees?)?|\bB\.?(?:Sc|Eng|ASc|Com)\b\.?|\bB\.?S\b\.?(?=,| or|\/| degree|;)|\bB\.?A\b\.?(?=,| or| degree)/gi,
  );
  add(
    'master',
    /\bmaster(?:['’]?s\b|s?\b(?= (?:degree|program|of|intern|or|level|student|and)))(?: degrees?)?|\bM\.?Sc[A-Z]*\b\.?|\bMHSc\b|\bMEng\b|\bMASc\b|\bMBA\b|\bM\.?S\b\.?(?=,| or| degree|\/| and)|(?<!under)(?<!under-)(?<!recent )(?<!new )\bgraduate (?:degree|student|studies|research intern)s?|\bpost-?graduate\b(?: \w+)?|\/graduate degree|\badvanced degree/gi,
  );
  add('phd', /\bph\.?\s?d\b\.?(?: degrees?)?|\bdoctora\w+/gi);
  add('diploma', /\bdiplomas?\b|\bcegep\b|\bDEC\b|\bcollege (?:program|student|degree)|\bcertificat(?:e|ion) program/g);
  if (!hits.length) return [];
  add(
    'any',
    /\bpost-?\s?secondary\b|\b(?:college|university)(?: or |\/| and )(?:college|university)\b|\bany (?:degree|program)|\bdegree (?:or|and\/or) diploma|\bdiploma\/degree|\bdegree\/diploma/gi,
  );
  const open =
      hits.some((h) => h.level === 'any') || (hits.some((h) => h.level === 'diploma') && /\bdegrees?\b/i.test(t)),
    levels = LEVELS.filter((l) => hits.some((h) => h.level === l));
  if (open && !levels.some((l) => l === 'master' || l === 'phd')) return [];
  const up =
    /\bor (?:higher|above|advanced|more)|\badvanced degree|\bat least\b/i.test(t) ||
    (levels.includes('bachelor') && /advanced degree/i.test(t));
  const NAMES = { diploma: 'a diploma', bachelor: "a bachelor's degree", master: "a master's degree", phd: 'a PhD' };
  const at = Math.min(...hits.map((h) => h.at));
  return [
    {
      kind: 'level',
      name: list(levels.map((l) => NAMES[l])) + (up && levels.length === 1 && levels[0] !== 'phd' ? ' or higher' : ''),
      at,
      end: hits.find((h) => h.at === at)!.end,
      loose: open || /\bor (?:an? )?(?:relevant|related|equivalent) (?:work |hands-on )?experience/i.test(t),
      ask: (me) => {
        const s = studying(me);
        if (!s?.level) return { answer: 'ask' };
        const n = LEVELS.indexOf(s.level),
          low = LEVELS.indexOf(levels[0]!);
        const going = !!s.to && s.to[1] >= me.now;
        return {
          answer: open || levels.includes(s.level) || (up && n >= low) ? 'yes' : n < low && going ? 'no' : 'ask',
          proof: [s.proof],
        };
      },
    },
  ];
}

const NOT_ABOUT_YOU =
  /regard(?:less)? (?:of|to)|without regard|discriminat|orientation|\brace\b|religio|equal (?:opportunity|employ)|for us based|recruit(?:ing|ment) agenc/i;
function statusLimits(t: string): Raw[] {
  if (!/citizen|permanent residen|permit|work|sponsor|international student|\bvisa\b/i.test(t) || NOT_ABOUT_YOU.test(t))
    return [];
  const citizen = /\bcitizen/i.exec(t),
    resident = /\bpermanent(?:ly)? residen\w+|\blanded immigrant/i.exec(t),
    permit =
      /\b(?:work(?:ing)?|study|employment)[ -](?:permit|visa|authori[sz]ation)s?\b|\bvalid (?:permit|visa)\b/i.exec(t),
    refugee = /\brefugee\w*(?: protection)?|\bprotected persons?/i.exec(t),
    legal =
      /\b(?:legal(?:ly)?|eligib\w+|entitled|authori[sz]ed|authori[sz]ation|permitted|allowed|right)(?: \w+)?(?: \w+)? to (?:\w+ ){0,2}(?:work|be employed)\b|\blegally able to\b|\bable to (?:legally )?work in canada\b|\bwork legally\b|\b(?:l[ée]galement|autoris[ée]e?s?) (?:autoris[ée]e?s? )?à travailler/i.exec(
        t,
      ),
    alone =
      /\b(?:without|not|no|unable|unavailable|never)\b[^.;]{0,70}\bsponsor\w*|\bsponsorship\b[^.;]{0,50}\b(?:not|unavailable|no)\b/i.exec(
        t,
      ),
    foreign = /\binternational (?:students?|applicants?)[^.;]{0,30}\b(?:not|ineligible|cannot)\b/i.exec(t);
  const you = (answer: Answer, me: Me): Said =>
    me.setup.status
      ? {
          answer,
          proof: mine(
            {
              citizen: 'Canadian citizen',
              resident: 'Permanent resident',
              permit: 'On a permit',
              other: 'Not a citizen, resident or permit holder',
            }[me.setup.status],
          ),
        }
      : { answer: 'ask' };
  const names = [citizen, resident].filter((x): x is RegExpExecArray => !!x);
  if (
    names.length &&
    !/\b(?:contingent|submit|certain countries|information|consideration|issues|good citizen|corporate citizen|citizenship laws?)\b/i.test(
      t,
    ) &&
    !/\bcitizens? (?:science|engagement|service|experience|developer)/i.test(t)
  ) {
    const american = /\bU\.?S\.?(?:A\.?)? (?:citizen|person)|\bUnited States citizen|\bAmerican citizen/i.test(t),
      first = Math.min(...names.map((x) => x.index)),
      lastOne = [...names, ...(permit ? [permit] : []), ...(refugee ? [refugee] : [])].sort(
        (a, b) => b.index - a.index,
      )[0]!;
    const ways = [
      ...(citizen ? [`${american ? 'US' : 'Canadian'} citizenship`] : []),
      ...(resident ? ['permanent residence'] : []),
      ...(permit ? ['a work permit'] : []),
      ...(refugee ? ['refugee protection'] : []),
    ];
    return [
      {
        kind: 'status',
        name: list(ways),
        at: first,
        end: lastOne.index + lastOne[0].length,
        ask: (me) => {
          const s = me.setup.status;
          if (american) return you('ask', me);
          if (s === 'citizen') return you(citizen ? 'yes' : 'ask', me);
          if (s === 'resident') return you(resident ? 'yes' : legal ? 'ask' : 'no', me);
          if (s === 'permit') return you(permit ? 'yes' : legal ? 'ask' : 'no', me);
          return you(permit || refugee || legal ? 'ask' : 'no', me);
        },
      },
    ];
  }
  const study = !!permit && /study/i.test(permit[0]) && !legal;
  const hit = foreign ?? legal ?? alone ?? (permit && /\b(?:valid|must|hold|possess|require)/i.test(t) ? permit : null);
  if (!hit) return [];
  return [
    {
      kind: 'status',
      name: foreign
        ? 'not being an international student'
        : alone
          ? 'the right to work in Canada without sponsorship'
          : study
            ? 'a study permit'
            : 'the right to work in Canada',
      at: hit.index,
      end: hit.index + hit[0].length,
      ask: (me) => {
        const s = me.setup.status;
        if (study) return you('ask', me);
        return you(
          s === 'citizen' || s === 'resident'
            ? 'yes'
            : s === 'permit' && hit === permit && !/study/i.test(hit[0])
              ? 'yes'
              : 'ask',
          me,
        );
      },
    },
  ];
}
function clearanceLimits(t: string): Raw[] {
  const m =
    /\b(?:security|secret|nuclear|reliability|government|federal|enhanced|site access)\b[^.;,]{0,30}\bclearances?\b|\bclearance (?:level|status)|\breliability status|\bcontrolled goods\b(?:[^.;]{0,30}\bclearance)?|\bexport[- ]controlled\b|\bsecurity (?:assessment|screening)\b|\bobtain[^.;]{0,40}\bclearance\b/i.exec(
      t,
    );
  if (m)
    return [
      {
        kind: 'clearance',
        name: /controlled goods/i.test(m[0])
          ? 'Controlled Goods clearance'
          : /export/i.test(m[0])
            ? 'being allowed to see export controlled technology'
            : /reliability/i.test(m[0])
              ? 'reliability status'
              : 'a security clearance',
        at: m.index,
        end: m.index + m[0].length,
        ask: () => ({ answer: 'ask' }),
      },
    ];
  const check =
    /\b(?:background|criminal|police|vulnerable sector)(?: \w+)?(?: \w+)? (?:checks?|screening|clearance|verification)\b|\bdrivers?['’]?s? abstract\b/i.exec(
      t,
    );
  return check
    ? [
        {
          kind: 'clearance',
          name: /abstract/i.test(check[0]) ? "a driver's abstract" : 'a background check',
          at: check.index,
          end: check.index + check[0].length,
          minor: true,
          ask: () => ({ answer: 'ask' }),
        },
      ]
    : [];
}
function licenceLimits(t: string): Raw[] {
  const m =
    /\b(?:valid |full |current )*(?:(?:ontario |class |unrestricted |provincial |canadian )*(?:G2?|5|[A-Z]+) )?(?:driver|driving)['’]?s?['’]? (?:licen[cs]e|permit)\b(?:[^.;,]{0,20}\bclass (?:G2?|5)\b)?|\b(?:class )?(?:G2|G|5)(?: or G2?)? licen[cs]e\b|\bclass (?:G2?|5)\b[^.;,]{0,20}\blicen[cs]e\b|\bpermis de conduire\b/i.exec(
      t,
    );
  if (!m || /\blicen[cs]e suspen/i.test(m[0])) return [];
  const near = t.slice(Math.max(0, m.index - 25), m.index + m[0].length + 60),
    full =
      (/\b(?:full|G)\b(?!\s?2)/.test(near) && !/G2/i.test(near)) ||
      (/without restrictions|unrestricted/i.test(near) && !/learner/i.test(near));
  const out: Raw[] = [
    {
      kind: 'licence',
      name: full ? "a full driver's licence" : "a driver's licence",
      at: m.index,
      end: m.index + m[0].length,
      ask: (me) => {
        if (me.setup.licence !== null)
          return {
            answer: me.setup.licence ? (full ? 'ask' : 'yes') : 'no',
            proof: mine(me.setup.licence ? "Has a driver's licence" : "No driver's licence"),
          };
        const l = me.known.find((x) => x.skills.has("driver's license"));
        return l
          ? { answer: full ? 'ask' : 'yes', proof: [{ text: l.text, where: l.where, for: [] }] }
          : { answer: 'ask' };
      },
    },
  ];
  const car =
    /\b(?:access to |own |use of )?(?:an? )?(?:reliable |personal |own )+(?:vehicle|car|transportation)\b|\baccess to an? (?:vehicle|car)\b/i.exec(
      t,
    );
  if (car)
    out.push({
      kind: 'licence',
      name: 'a car you can use',
      at: car.index,
      end: car.index + car[0].length,
      ask: () => ({ answer: 'ask' }),
    });
  return out;
}
const TONGUES: [string, RegExp][] =
  'English|French|Mandarin|Cantonese|Spanish|German|Japanese|Korean|Arabic|Hindi|Punjabi|Portuguese|Italian|Tagalog|Russian|Ukrainian|Vietnamese|Inuktitut'
    .split('|')
    .map((n) => [
      n,
      new RegExp(
        `\\b${n === 'English' ? 'English|anglais' : n === 'French' ? '(?:Canadian )?French|français' : n}\\b`,
        'g',
      ),
    ]);
function languageLimits(t: string): Raw[] {
  if (
    !/fluen|proficien|bilingu|communicat|speak|spoken|writ|oral|verbal|literate|knowledge|comfortable|command of|required|requirement|must|mandatory|working in|skills|maîtrise|parl/i.test(
      t,
    ) ||
    /\b(?:submit|careers|description|transcript|degree|remains|translat\w+|website|version of|majors?|based on an evaluation|limits as much)\b/i.test(
      t,
    )
  )
    return [];
  const has = (me: Me, n: string): Said => {
    if (me.setup.languages.length) {
      const yes = me.setup.languages.some((l) => l.toLowerCase() === n.toLowerCase());
      return { answer: yes ? 'yes' : 'no', proof: mine(`Works in ${list(me.setup.languages, 'and')}`) };
    }
    const l = me.known.find(
      (x) =>
        (x.where === 'Skills' && new RegExp(`\\b${n}\\b`).test(x.text)) ||
        new RegExp(`\\b(?:fluent|native|bilingual)\\b[^.;]{0,30}\\b${n}\\b`, 'i').test(x.text),
    );
    return l ? { answer: 'yes', proof: [{ text: l.text, where: l.where, for: [] }] } : { answer: 'ask' };
  };
  const other = /\b(?:an?other|second|third|additional) language\b|\blanguages? (?:besides|other than) \w+/i.exec(t);
  if (other) {
    const base = /(?:besides|other than) (\w+)/i.exec(other[0])?.[1] ?? 'English';
    return [
      {
        kind: 'language',
        name: `a language other than ${base}`,
        at: other.index,
        end: other.index + other[0].length,
        ask: (me) =>
          me.setup.languages.length
            ? {
                answer: me.setup.languages.some((l) => l.toLowerCase() !== base.toLowerCase()) ? 'yes' : 'no',
                proof: mine(`Works in ${list(me.setup.languages, 'and')}`),
              }
            : { answer: 'ask' },
      },
    ];
  }
  const hits = TONGUES.flatMap(([n, re]) => {
    const m = [...t.matchAll(re)][0];
    return m ? [{ n, at: m.index, end: m.index + m[0].length }] : [];
  }).sort((a, b) => a.at - b.at);
  const both = /\bbilingu\w*/i.exec(t);
  if (both && hits.length < 2)
    for (const n of ['English', 'French'])
      if (!hits.some((h) => h.n === n)) hits.push({ n, at: both.index, end: both.index + both[0].length });
  if (hits.length > 1 && !both) {
    const gap = t.slice(hits[0]!.end, hits.at(-1)!.at);
    // "English or French" takes either one. "English; French is an asset" doesn't.
    if (/\b(?:or|ou|and\/or)\b/i.test(gap) && gap.length < 25)
      return [
        {
          kind: 'language',
          name: list(hits.map((h) => h.n)),
          at: hits[0]!.at,
          end: hits.at(-1)!.end,
          ask: (me) => best(hits.map((h) => has(me, h.n))),
        },
      ];
  }
  return hits.map((h) => ({ kind: 'language', name: h.n, at: h.at, end: h.end, ask: (me) => has(me, h.n) }));
}
const GPA = /\b(?:c?GPA|grade point average)\b/i;
/** Grades as [number, out of], where out of 4 covers the 4.0 and 4.3 scales. */
function gradesIn(t: string): [number, number] | null {
  if (GPA.test(t)) {
    const m =
      /(?:GPA|average)\D{0,25}?(\d{1,2}(?:\.\d+)?)(?:\s*(?:\/|out of)\s*(\d+(?:\.\d+)?))?/i.exec(t) ??
      /(\d{1,2}\.\d+)(?:\s*(?:\/|out of)\s*(\d+(?:\.\d+)?))?(?:\s+\S+){0,3}\s+(?:c?GPA|grade point)/i.exec(t);
    if (m) {
      const n = Number(m[1]),
        of = m[2] ? Number(m[2]) : n <= 4.33 ? 4 : 0;
      return of && n <= of + 0.33 ? [n, of <= 4.33 ? 4 : of] : null;
    }
  }
  const p = /(\d{2,3}(?:\.\d+)?)\s?%/.exec(t);
  return p && /average|grade|mark|academic/i.test(t) ? [Number(p[1]), 100] : null;
}
function gradeLimits(t: string): Raw[] {
  const m =
    /\b(?:minimum |cumulative )*(?:c?GPA|grade point average)\b|\b(?:average|grades?|marks?) (?:of|above|over)[^.;]{0,15}\d{2}\s?%|\b\d{2}\s?%(?: or \w+)? (?:average|overall)|\b(?:strong|good|excellent|high|solid|outstanding|satisfactory|proven) (?:\w+ )?(?:academic\w*|grades)(?: (?:standing|record|performance|achievements?|results|background|average))?\b|\bgood standing\b/i.exec(
      t,
    );
  // A licence can be in good standing too.
  if (!m || (/^good standing/i.test(m[0]) && /licen[cs]e/i.test(t))) return [];
  const want = gradesIn(t);
  return [
    {
      kind: 'grades',
      name: want
        ? want[1] === 100
          ? `an average of ${want[0]}%`
          : `a ${want[0].toFixed(want[1] === 4 ? 1 : 0)} GPA`
        : /good standing/i.test(m[0])
          ? 'good standing at school'
          : 'strong grades',
      at: m.index,
      end: m.index + m[0].length,
      minor: !want,
      ask: (me) => {
        if (!want) return { answer: 'ask' };
        for (const l of me.known) {
          const have = gradesIn(l.text);
          if (have && have[1] === want[1])
            return {
              answer: have[0] >= want[0] ? 'yes' : 'no',
              proof: [{ text: l.text, where: l.where, for: [] }],
            };
        }
        return { answer: 'ask' };
      },
    },
  ];
}
const EXPERIENCE =
  /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|ten)\s*(?:\(\d+\)\s*)?(\+?)\s*(?:(?:-|–|—|to|or)\s*(\d{1,2}|two|three|four|five|six)\s*\+?\s*)?(?:full )?(years?|yrs?|months?|ans?)\b['’]?(?!\s+(?:completed|ago|old|of (?:an? |their |your |the )?(?:university|post|college|undergrad|bachelor|academic study|study|studies|education|school|degree|program)))(?:\s+(?:of|d['’]))?(?:\s?(?:[\p{L}-]+[ ,/]+){0,4}?(?:experience|expérience))?/giu;
function experienceLimits(t: string): Raw[] {
  const out: Raw[] = [];
  const about =
      /experience|expérience|professional|industry|hands-on|background|working (?:with|in|as|on)|proficien|knowledge|(?:work|co-?op) terms?|internships?/i.test(
        t,
      ),
    named = skillsIn(t);
  if (!about && !named.length) return [];
  for (const m of t.matchAll(EXPERIENCE)) {
    const before = t.slice(Math.max(0, m.index - 28), m.index),
      unit = /^m/i.test(m[4]!) ? 1 : 12,
      months = count(m[1]!) * unit;
    if (
      /\b(?:last|past|previous|within|over the|every|next|for|licen[cs]e for a minimum of)\s*(?:the )?$/i.test(before)
    )
      continue;
    // A length of the job, not of experience: "a 4 month co-op".
    if (unit === 1 && !/experience/i.test(m[0])) continue;
    const most =
      /\b(?:no more than|less than|under|up to|at most|fewer than|maximum(?: of)?|max|internships to)\s*$/i.test(
        before,
      );
    const clause = t.slice(m.index).split(/[;.]\s/)[0]!,
      skills = skillsIn(clause).length ? skillsIn(clause) : named,
      n = `${m[1]!.toLowerCase()}${m[2]}`.replace(/^[a-z]+/, (w) => String(COUNT[w] ?? w)),
      long = `${n.replace('+', '')} ${unit === 1 ? 'month' : 'year'}${count(m[1]!) === 1 ? '' : 's'}`;
    // "0 to 2 years" shuts nobody out.
    if (!months && !most) continue;
    out.push({
      kind: 'years',
      name: most
        ? `at most ${long} of experience`
        : `${long} of ${skills.length && skills.length < 3 ? list(skills) : 'experience'}`,
      at: m.index,
      end: m.index + m[0].length,
      minor: most,
      // Short, or it may count school work. Then a resume can't rule anyone out.
      loose:
        months < 36 ||
        /academic|school|course|personal|project|combined|education|internship|co-?op/i.test(clause) ||
        /\bor\b[^.;]{0,12}\bequivalent/i.test(t),
      ask: (me) => {
        if (most) return { answer: 'ask' };
        const jobs = me.jobs.filter((j) => skills.length && skills.every((s) => j.skills.has(s)));
        // Months worked for certain, with overlapping jobs counted once.
        let sum = 0,
          until = 0;
        for (const j of [...jobs].sort((a, b) => a.from[1] - b.from[1])) {
          const from = Math.max(j.from[1], until);
          if (j.to[0] > from) {
            sum += j.to[0] - from;
            until = j.to[0];
          }
        }
        if (sum >= months) return { answer: 'yes', proof: jobs.map((j) => ({ ...j.proof, for: skills })) };
        // Nothing on the resume goes back that far.
        return { answer: me.earliest !== null && me.now - me.earliest < months ? 'no' : 'ask' };
      },
    });
  }
  const some = /\b(?:several|many|multiple|a few|some) years\b(?: of)?(?: [\p{L}-]+){0,3}? ?(?:experience)?/iu.exec(t);
  if (some && !out.length)
    out.push({
      kind: 'years',
      name: `several years of ${named.length && named.length < 3 ? list(named) : 'experience'}`,
      at: some.index,
      end: some.index + /^.*?years(?: of)?/i.exec(some[0])![0].length,
      minor: true,
      ask: () => ({ answer: 'ask' }),
    });
  const terms =
    /\b(?:previous|prior|past|earlier|one|two|three|\d)(?: or more| previous| prior| successful)* (?:co-?op|internship|work)(?:\s?(?:or|and|\/)\s?(?:co-?op|internship))? (?:terms?|experiences?|placements?|internships?)\b/i.exec(
      t,
    );
  if (terms && !out.length && /complet|previous|prior|past|earlier|minimum|at least/i.test(t))
    out.push({
      kind: 'years',
      name: 'an earlier co-op or work experience',
      at: terms.index,
      end: terms.index + terms[0].length,
      minor: true,
      ask: () => ({ answer: 'ask' }),
    });
  return out;
}
/** The terms between two months, by the names used in the setup. */
export const termAt = (m: number): string =>
  `${['Winter', 'Summer', 'Fall'][Math.floor((m % 12) / 4)]} ${Math.floor(m / 12)}`;
/** The month a term like "Summer 2027" starts in. */
export function seasonOf(term: string): number {
  const [name, year] = term.toLowerCase().split(' ');
  return Number(year) * 12 + ({ winter: 0, spring: 4, summer: 4, fall: 8, autumn: 8 }[name!] ?? 0);
}
const free = (me: Me) => mine(`Free in ${list(me.setup.terms, 'and')}`);
function availabilityLimits(t: string): Raw[] {
  if (/graduat|experience|licen[cs]e|interview|accommodation|recruit/i.test(t)) return [];
  const out: Raw[] = [];
  const can =
    /\bavailab(?:le|ility)\b|\bable to (?:work|start|begin|commit|complete)|\bcommit|\bmust (?:start|begin)|\bcan (?:start|begin|commit)|\beligibility to complete/i.exec(
      t,
    );
  if (!can) return [];
  const when = moments(t).filter((x) => x.at >= can.index || can.index - x.at < 40);
  if (when.length) {
    const from = when[0]!.months[0],
      ends = /\b(?:to|until|through|till|end(?:ing)?)\b|\s[-–—]\s?|\d\s?[-–—]\s?[A-Z]/.test(
        t.slice(when[0]!.end, when.at(-1)!.at + 1),
      ),
      to = ends ? when.at(-1)!.months[0] : when[0]!.months[1],
      terms: string[] = [];
    for (let m = from; m <= Math.min(to, from + 24); m++) if (!terms.includes(termAt(m))) terms.push(termAt(m));
    const name =
      when[0]!.named && terms.length > 1
        ? `${terms[0]} to ${terms.at(-1)}`
        : when[0]!.named
          ? terms[0]!
          : String(Math.floor(from / 12));
    out.push({
      kind: 'dates',
      name: `being free in ${name}`,
      at: when[0]!.at,
      end: when.at(-1)!.end,
      ask: (me) => {
        if (!me.setup.terms.length || !when[0]!.named) return { answer: 'ask' };
        const has = terms.filter((x) => me.setup.terms.includes(x)).length;
        return { answer: has === terms.length ? 'yes' : has ? 'ask' : 'no', proof: free(me) };
      },
    });
  }
  const long =
    /(\d{1,2})(?:\s*(?:-|–|,|to|or|\/)\s*(\d{1,2}))?(?:\s*(?:,|or|\/)\s*(\d{1,2}))?\s*(\+)?\s*-?\s*(?:or more )?months?\b|\b(one|two|three|four)(?: \(\d\))? (?:consecutive |back-to-back )?(?:co-?op |work )?terms\b/i.exec(
      t,
    );
  if (long && !/^\W*for (?:an? )?\d+[- ]month/i.test(t)) {
    const n = long[5] ? [count(long[5]) * 4] : [long[1], long[2], long[3]].filter(Boolean).map(Number);
    if (n.every((x) => x >= 1 && x <= 24))
      out.push({
        kind: 'length',
        name: `${list(n.map(String))} months`,
        at: long.index,
        end: long.index + long[0].length,
        ask: (me) => lengthFit(me.setup, n, !!long[4] || /or more|at least|minimum/i.test(t)),
      });
  }
  return out;
}
/** Work terms come in blocks of four months, so 11 months is a 12 month job. Between two blocks is a question. */
export function lengthFit(me: Pick<Setup, 'months'>, offered: number[], orMore = false): Said {
  const said = me.months;
  if (!said.length) return { answer: 'ask' };
  const gap = Math.min(...offered.flatMap((n) => said.map((x) => (orMore && x >= n ? 0 : Math.abs(x - n)))));
  return {
    answer: gap <= 1 ? 'yes' : gap < 4 ? 'ask' : 'no',
    proof: mine(`Can work ${list(said.map(String))} months`),
  };
}
const CITY =
  /\b(?:Toronto|Ottawa|Kanata|Montr[ée]al|Vancouver|Burnaby|Calgary|Edmonton|Winnipeg|Halifax|Waterloo|Kitchener|Cambridge|Mississauga|Markham|Brampton|Oakville|Vaughan|Thornhill|Whitby|Hamilton|London|Guelph|Kingston|Windsor|Sydney, Nova Scotia|Kincardine|Bobcaygeon|Victoria|Saskatoon|Regina|Fredericton|Moncton|Quebec City|Ontario|Quebec|Québec|British Columbia|Alberta|Manitoba|Saskatchewan|Nova Scotia|New Brunswick)\b/g;
const WHERE: Record<string, string> = {
  Vancouver: 'BC',
  Burnaby: 'BC',
  Victoria: 'BC',
  Waterloo: 'ON',
  Cambridge: 'ON',
  Hamilton: 'ON',
  London: 'ON',
  Kingston: 'ON',
  Windsor: 'ON',
  Kincardine: 'ON',
  Bobcaygeon: 'ON',
};
/** Where the person can work, next to where the job is. */
export function placeFit(me: Me, areas: string[]): Said {
  const places = me.setup.places;
  if (!places.length) return { answer: 'ask' };
  const proof = mine(`Can work in ${list(places)}`);
  if (areas.some((a) => places.includes(a))) return { answer: 'yes', proof };
  // "?GTA" means the post is too vague to say.
  return { answer: places.some((p) => areas.includes(`?${p}`)) ? 'ask' : 'no', proof };
}
const areasNamed = (names: string[]) => areasOf(names.map((n) => (WHERE[n] ? `${n}, ${WHERE[n]}` : n)));
export const placesNamed = (t: string): string[] => areasNamed([...new Set([...t.matchAll(CITY)].map((m) => m[0]))]);
function placeLimits(t: string): Raw[] {
  if (
    /\btravel/i.test(t) ||
    !/on-?\s?site|in[- ]person|in[- ]office|hybrid|relocat|\breside|\blive in|locat|commut|based in|\bwork (?:from|in|out of|at)\b|\bavailable\b|reliable transportation/i.test(
      t,
    )
  )
    return [];
  const cities = [...t.matchAll(CITY)].filter((m) => !/(?:university|college) (?:of|in) $/i.test(t.slice(0, m.index)));
  const move = /\b(?:willing|able|need|required?|must)\b[^.;]{0,20}\brelocat\w+|\brelocation is required/i.exec(t);
  if (cities.length) {
    const names = [...new Set(cities.map((m) => m[0]))],
      areas = areasNamed(names);
    return [
      {
        kind: 'place',
        name: `working in ${list(names)}`,
        at: cities[0]!.index,
        end: cities.at(-1)!.index + cities.at(-1)![0].length,
        ask: (me) => placeFit(me, areas),
      },
    ];
  }
  return move
    ? [
        {
          kind: 'place',
          name: 'moving for the job',
          at: move.index,
          end: move.index + move[0].length,
          ask: () => ({ answer: 'ask' }),
        },
      ]
    : [];
}
const NO_NEED =
  /\bno\b[^.;,]{0,60}?\b(?:required|needed|necessary)\b|\b(?:do|does|will)(?: not|n['’]t) (?:need|have)(?: to| an?| any)\b[^.;,]*|\b(?:is|are)(?: not|n['’]t) required to\b[^.;,]*/gi;
/** "No licence is required" asks for nothing. Rules about needing a visa stay, because there "don't need" is the rule. */
const needed = (t: string) =>
  t.replace(NO_NEED, (m) => (/sponsor|visa|permit|authori[sz]/i.test(m) ? m : ' '.repeat(m.length)));
/** Everything a sentence asks for that a resume or the setup can answer, apart from skills and the field of study. */
export function limitsOf(line: string): Limit[] {
  const t = needed(line);
  // "For any candidates who are…" and "For 16 month internships…" only speak to some people.
  if (/^\W*(?:alternatively|for any candidates?|for (?:candidates|students|applicants) who|if you)\b/i.test(t))
    return [];
  const around = AROUND.test(t),
    // Something else can stand in for a degree or for years of work, but not for a graduation date.
    equal = EQUIVALENT.test(t),
    // "Third year of a program, or a master's program" takes both, so the master's isn't needed.
    either = /year[^.;]*\bor\b[^.;]*(?:master|graduate)/i.test(t) && t.search(YEARS_OF_STUDY) >= 0;
  return [
    ...yearLimits(t),
    ...graduationLimits(t),
    ...schoolLimits(t),
    ...(either ? [] : levelLimits(t)),
    ...statusLimits(t),
    ...clearanceLimits(t),
    ...licenceLimits(t),
    ...languageLimits(t),
    ...gradeLimits(t),
    ...experienceLimits(t),
    ...availabilityLimits(t),
    ...placeLimits(t),
  ].map((l) => ({
    minor: false,
    ...l,
    loose: around || !!l.loose || (equal && ['level', 'year', 'years', 'licence', 'program'].includes(l.kind)),

    soft: !!l.soft || softAt(t, l.at, l.end),
  }));
}

// ---------------------------------------------------------------- the field of study

type Group = 'computing' | 'engineering' | 'math' | 'science' | 'business' | 'arts' | 'design' | 'health';
const SUBJECTS: [name: string, group: Group, re: RegExp][] = [
  [
    'computer science',
    'computing',
    /\bcomp(?:uter|\.)? ?sci(?:ences?)?\b|\bcomputing(?: science)?\b|\binformatics\b|\bcomputational \w+|\bC\.?S\.?\b(?![-/]\w)/gi,
  ],
  [
    'software engineering',
    'engineering',
    /\bsoftware(?: development)?(?:\s*(?:\/|,|or|and)\s*(?:\w+\s*(?:\/|,|or|and)*\s*){0,3})?\s*(?:engineering|development)\b/gi,
  ],
  [
    'computer engineering',
    'engineering',
    /\bcomp(?:uter)?(?:\/systems design\S*)?(?:\s*(?:\/|,|or|and)\s*(?:\w+\s*(?:\/|,|or|and)*\s*){0,2})?\s*eng(?:ineering)?\b|\bE?CE\b/gi,
  ],
  ['data science', 'computing', /\bdata (?:science|analytics|analysis|engineering)\b|\b(?:business )?analytics\b/gi],
  [
    'artificial intelligence',
    'computing',
    /\bartificial intelligence\b|\bAI\b|\bmachine learning\b|\bcomputer vision\b/gi,
  ],
  ['information technology', 'computing', /\b[Ii]nformation [Tt]echnolog(?:y|ies)\b|\bI\.?T\b(?= |,|\.|$)/g],
  ['information systems', 'computing', /(?<!geographic(?:al)? )\b(?:management )?information systems\b|\bMIS\b/gi],
  ['cybersecurity', 'computing', /\bcyber ?security\b|\binformation security\b/gi],
  ['robotics', 'engineering', /\brobotics\b/gi],
  [
    'electrical engineering',
    'engineering',
    /\b[Ee]lectrical\b(?: [Ee]ngineering)?|\b[Ee]lectronics?\b(?: [Ee]ngineering)?|\bE(?:C)?E\b/g,
  ],
  ['mechanical engineering', 'engineering', /\bmechanical\b(?: engineering)?/gi],
  [
    'civil engineering',
    'engineering',
    /\bcivil\b(?:\/structural)?(?: engineering)?|\bstructural(?: engineering)?|\bconstruction(?: engineering| management| project management)?/gi,
  ],
  ['chemical engineering', 'engineering', /\bchemical\b(?: engineering)?|\bprocess engineering\b/gi],
  ['aerospace engineering', 'engineering', /\baerospace\b(?: engineering)?/gi],
  [
    'mining engineering',
    'engineering',
    /\bmining\b(?:\/\w+ \w+)?(?: engineering)?|\bmetallurg\w+(?: engineering)?|\bmaterials?(?: science)?(?: and)?(?: engineering)/gi,
  ],
  ['geological engineering', 'engineering', /\bgeological engineering|\bgeotechnical(?: engineering)?/gi],
  ['industrial engineering', 'engineering', /\bindustrial\b(?: engineering)?|\bsystems engineering\b/gi],
  ['mechatronics', 'engineering', /\bmechatronics?\b(?: engineering)?|\bautomation\b/gi],
  ['biomedical engineering', 'engineering', /\bbiomedical\b(?: engineering)?/gi],
  ['environmental engineering', 'engineering', /\benvironmental engineering\b/gi],
  ['engineering science', 'engineering', /\bengineering (?:science|physics)\b/gi],
  ['mathematics', 'math', /\b(?:applied |pure )?math(?:s|ematics|ematical sciences?)?\b|\boperations research\b/gi],
  ['statistics', 'math', /\bstatistics?\b|\bactuarial(?: science)?/gi],
  ['physics', 'science', /\b(?:theoretical |applied )?physics\b/gi],
  ['chemistry', 'science', /\b(?:bio|geo)?chemistry\b/gi],
  ['biology', 'science', /\bbiolog(?:y|ical sciences?)\b|\blife sciences?\b|\banimal science\b|\bagricultur\w+\b/gi],
  [
    'environmental science',
    'science',
    /\benvironmental (?:sciences?|studies|management|performance|design)\b|\bforestry\b|\bhydrology\b|\bnatural resource\w*(?: science)?/gi,
  ],
  ['geology', 'science', /\bgeolog(?:y|ical)\b(?! engineering)/gi],
  [
    'geography or GIS',
    'science',
    /\bgeograph(?:y|ic)\b(?: information systems)?|\bgeomatics\b|\bGIS\b|\burban planning\b/gi,
  ],
  [
    'health sciences',
    'health',
    /\bhealth (?:sciences?|informatics)\b|\bnursing\b|\bkinesiology\b|\bpharm\w+\b|\boccupational\b[^,.]{0,30}|\bindustrial hygiene\b|\bmedical \w+/gi,
  ],
  [
    'business',
    'business',
    /\bbusiness(?: administration| technology management| management)?\b|\bcommerce\b|\bBBA\b|\bB\.?Com\w*|\bmanagement\b(?! information)/gi,
  ],
  ['finance', 'business', /\bfinance\b/gi],
  ['accounting', 'business', /\baccounting\b/gi],
  ['economics', 'business', /\beconom\w+\b/gi],
  ['marketing', 'business', /\bmarketing\b|\badvertising\b/gi],
  ['human resources', 'business', /\bhuman resources\b|\bHR\b/g],
  ['supply chain', 'business', /\bsupply chain\b(?: management)?|\boperations\b(?! research)|\blogistics\b/gi],
  [
    'communications',
    'arts',
    /\b(?:mass )?communications?\b(?! skills)|\bjournalism\b|\benglish\b|\bcreative writing\b/gi,
  ],
  ['psychology', 'arts', /\bpsycholog\w+\b|\bcognitive science\b|\bbehaviou?ral science\b/gi],
  [
    'social sciences',
    'arts',
    /\bsocial sciences?\b|\bsociolog\w+\b|\banthropology\b|\bpolitical science\b|\bpublic policy\b|\beducation\b(?=,| or)|\bindigenous studies\b|\blaw\b|\blibrary\b[^,.]{0,30}/gi,
  ],
  [
    'design',
    'design',
    /\b(?:graphic|visual|interaction|industrial|communication|information|digital|ux(?:\/ui)?|human interface)[- ](?:design|communication|media)\b|\bhuman interface\b|\bdesign(?:-related)?\b|\barchitecture\b|\bmultimedia\b|\bUX(?:\/UI)?\b|\bhuman[- ]computer interaction\b|\bHCI\b|\bfine arts?\b/gi,
  ],
];
interface Subjects {
  names: string[];
  groups: Set<Group>;
  engineering: boolean;
  technical: boolean;
  spans: [number, number][];
}
function subjectsIn(text: string): Subjects {
  const spans: [number, number][] = [],
    names: string[] = [],
    groups = new Set<Group>();
  for (const [name, group, re] of SUBJECTS)
    for (const m of text.matchAll(re)) {
      // "Software engineering" is a subject of its own, and not also "engineering".
      if (spans.some(([a, b]) => m.index >= a && m.index + m[0].length <= b) && name !== 'computer engineering')
        continue;
      spans.push([m.index, m.index + m[0].length]);
      if (!names.includes(name)) names.push(name);
      groups.add(group);
    }
  const rest = blank(text, spans);
  let engineering = false,
    technical = false;
  for (const m of rest.matchAll(
    /\bengineering\b|(?<!related |similar )\b(?:technical|STEM|quantitative) (?:field|discipline|degree)s?\b|\bSTEM\b/gi,
  )) {
    if (/^eng/i.test(m[0])) engineering = true;
    else if (!/quantitative/i.test(m[0])) technical = true;
    spans.push([m.index, m.index + m[0].length]);
  }
  return { names, groups, engineering, technical, spans };
}
const blank = (text: string, spans: [number, number][]) => {
  let t = text;
  for (const [a, b] of spans) t = t.slice(0, a) + ' '.repeat(b - a) + t.slice(b);
  return t;
};
const RELATED = /\b(?:related|similar|equivalent|relevant|comparable|associated|adjacent|other)\b/i;
const COMPUTING = new Set([
  'computer science',
  'software engineering',
  'information technology',
  'information systems',
]);
/** The field of study as a limit on the whole job. Another field is only ever a question, never a no. */
export function fieldLimit(sentence: string, line: string): Limit | null {
  const want = subjectsIn(sentence),
    all = subjectsIn(line);
  if (!want.names.length || softAt(sentence, want.spans[0]![0], want.spans[0]![1])) return null;
  const name = subjectPart(all, line, { schools: [] } as unknown as Me)?.name;
  return {
    kind: 'subject',
    name: `a degree in ${name}`,
    at: want.spans[0]![0],
    end: want.spans[0]![1],
    soft: false,
    loose: false,
    minor: false,
    ask: (me) => ({ answer: me.schools.length && subjectPart(all, line, me)?.answer === 'no' ? 'ask' : 'yes' }),
  };
}
function subjectPart(want: Subjects, text: string, me: Me): Found | null {
  if (!want.names.length && !want.engineering && !want.technical) return null;
  const name = [
      ...want.names,
      ...(want.engineering ? ['engineering'] : []),
      ...(want.technical ? ['a technical field'] : []),
    ],
    said = name.length > 4 ? `${name.slice(0, 3).join(', ')} or another field it names` : list(name);
  if (!me.schools.length) return { kind: 'subject', name: said, answer: 'ask', proof: [] };
  for (const s of me.schools) {
    const have = subjectsIn(s.degree),
      yes =
        have.names.some((n) => want.names.includes(n)) ||
        (want.engineering && (have.groups.has('engineering') || have.engineering)) ||
        (want.technical &&
          (have.engineering || (['computing', 'engineering', 'math'] as const).some((g) => have.groups.has(g))));
    if (yes) return { kind: 'subject', name: said, answer: 'yes', proof: [s.proof] };
  }
  // Computing fields are plainly related to each other. For the rest, the employer decides.
  const close =
    RELATED.test(text) &&
    want.names.some((n) => COMPUTING.has(n)) &&
    me.schools.find((s) => subjectsIn(s.degree).names.some((n) => COMPUTING.has(n)));
  if (close) return { kind: 'subject', name: said, answer: 'yes', proof: [close.proof] };
  return RELATED.test(text)
    ? { kind: 'subject', name: 'if your degree counts as a related field', answer: 'ask', proof: [] }
    : { kind: 'subject', name: said, answer: 'no', proof: [] };
}

// ---------------------------------------------------------------- skills

/** Broad things a post asks for that a named tool or a course on the resume plainly shows. Not shown is a question. */
const BROAD: { name: string; asks: RegExp; shown: RegExp; by: string[] }[] = [
  {
    name: 'databases',
    asks: /\bdatabases\b|\bdatabase (?:systems?|design|management|concepts?|fundamentals)\b/gi,
    shown: /\bdatabases?\b/i,
    by: ['PostgreSQL', 'MySQL', 'MongoDB'],
  },
  { name: 'data structures', asks: /\bdata structures?\b/gi, shown: /\bdata structures?\b/i, by: [] },
  {
    name: 'web development',
    asks: /\bweb (?:application |app )?development\b/gi,
    shown: /\bweb (?:app|application|development)s?\b/i,
    by: [],
  },
  {
    name: 'a programming language',
    asks: /\b(?:at least one|any|one or more)(?: (?:modern|common|popular|major|general[- ]purpose))? (?:programming|coding) languages?\b/gi,
    shown: /(?!)/,
    by: 'Python|JavaScript|TypeScript|Java|C++|C#|C|Go|Rust|Kotlin|Swift|Ruby|PHP|Scala'.split('|'),
  },
];
const BROADLY = new Set(BROAD.map((b) => b.name));
const broadAt = (text: string) =>
  BROAD.flatMap((b) =>
    [...text.matchAll(b.asks)].map((m) => ({ name: b.name, at: m.index, end: m.index + m[0].length })),
  );
const broadIn = (text: string, skills: string[]) =>
  BROAD.filter((b) => b.shown.test(text) || b.by.some((x) => skills.includes(x))).map((b) => b.name);

/** Words that say how someone knows a thing, or that every post uses. They ask for nothing more by themselves. */
const FILLER = new Set(
  `a an the and or of in on with to for from by at as is are be been being was were will would can could should may might must have has had having do does you your yours we our us their they them this that these those it its i who which what where when while if not no any all some each both either one two at least more most many several various multiple other another others such etc e g i.e e.g eg ie
  experience experienced experiences knowledge knowledgeable understanding understand familiar familiarity familiarities proficiency proficient proficiencies skill skills skilled ability abilities able capable capability comfortable comfort competent competence competency background exposure expertise use used uses using usage work works worked working hands-on hands practical basic basics fundamental fundamentals foundational foundation foundations general generally good great strong solid excellent sound sufficient intermediate beginner introductory entry-level level prior previous past relevant demonstrated demonstrable proven some coursework courses course academic professional personal school class classroom internship internships co-op coop industry project projects portfolio learn learning learned taught self-taught interest interested interests willingness willing eager eagerness desire passion passionate curious curiosity enthusiasm confident confidence ideally preferably preferred prefer preference required require requires requirement requirements asset assets plus bonus nice considered desirable desired helpful essential necessary mandatory highly very well especially particularly specifically mainly primarily including include includes included like similar equivalent related comparable relevant applicable common popular modern current currently new
  programming program programs programme programmes programmer coding code develop developing developed development developer software application applications app apps tool tools tooling toolset toolsets toolkit suite suites platform platforms technology technologies tech technical technically system systems language languages framework frameworks library libraries package packages environment environments product products solution solutions service services scripting script scripts write writing written read reading build building built create creating created design designing designed implement implementing implemented concept concepts principle principles method methods methodology methodologies technique techniques practice practices best standard standards process processes procedure procedures pipeline pipelines workflow workflows database databases data query queries querying web website websites backend back-end frontend front-end full-stack stack server side object-oriented object oriented computer computers computing cloud based ms microsoft google amazon apache adobe atlassian version control source vcs repository repositories spreadsheet spreadsheets office operating os command line via within across through into over under between during about around toward towards e.g. set sets area areas aspect aspects key core main specific different variety range wide broad types type kind kinds high low large small
  please note candidate candidates applicant applicants student students individual person people someone member team teams ideal successful day daily regular regularly also well-versed versed fluency fluent spoken oral verbal verbally both reasonable reasonably quickly effectively efficiently effective efficient independently clear clearly valid
  know knowing bilingual bilingualism bilinguisme minimum understanding: we're you're you'll you've i.e. etc. per nice-to-have must-have yrs year years month months`.split(
    /\s+/,
  ),
);
/** A purpose or a setting after the skill: "for testing", "to support the team", "in a fast-paced team". */
const TAIL =
  /\s(?:for|to|enabling|allowing|in order to|so that|that|which|who|when|while|where|within|across|in an?|at an?|as part of|on real|during|through|via|from)\s.*$/i;
interface Found extends Part {
  proof: Proof[];
  /** What to list as missing, when that is more exact than the name. */
  missing?: string[];
}
const HARDER =
  /\b(?:expert(?:ise|[- ]level)?|advanced|extensive|in[- ]depth|deep (?:knowledge|understanding|experience|expertise|proficiency)|mastery|seasoned|excellent|exceptional|highly (?:skilled|proficient)|(?:professional|industry|commercial|production|significant|proven|substantial|demonstrated) (?:\w+ )?experience|proven (?:track|ability|expertise)|production[- ](?:grade|level|quality))\b(?!\s+(?:degree|manufactur|driver|communication|verbal|written|customer))/i;
interface Item {
  text: string;
  skills: string[];
  /** Words that ask for something the list of skills doesn't know. */
  extra: string;
  /** How it joins the item before it. */
  join: 'and' | 'or';
}
const SEP =
  /(\s*[;•]\s*|\.(?:\s+|$)|\s*:\s+|\s+[–—-]\s+|\s*[()]\s*|\s*,\s*(?:and\/or|and|or|plus|as well as)\b\s*|\s*,\s*|\s*\band\/or\b\s*|\s*\b(?:and|or|plus|as well as)\b\s*|\s*[/&+]\s*|\s*\b(?:such as|like|for example|namely)\b\s*|\s*\be·g·,?\s*|\s*\bi·e·,?\s*)/i;
/** Cuts a line into the things it lists, and works out which are choices and which are all needed. */
function itemsIn(text: string, spans: [number, number][], names: Set<string>, more: Set<string>): Item[][] {
  const hits = [...skillsAt(text, names), ...broadAt(text).filter((b) => names.has(b.name))]
    .sort((a, b) => a.at - b.at)
    .filter((s) => !spans.some(([a, b]) => s.at < b && s.end > a));
  let t = '',
    from = 0;
  const cut = blank(text, spans).replace(
    /\((?:strongly )?(?:\d+ [^()]{3,40} (?:street|st|avenue|ave|road|rd|drive|blvd)\b\.?|preferred|required|optional|an asset|mandatory|or higher)\)/gi,
    (m) => ' '.repeat(m.length),
  );
  hits.forEach((h, i) => {
    t += `${cut.slice(from, h.at)}\uE000${i}\uE001`;
    from = h.end;
  });
  t = (t + cut.slice(from))
    .replace(/\be\.\s?g\.?|(?<=\()ex\b[.:]?/gi, 'e·g·')
    .replace(/\bi\.\s?e\.?/gi, 'i·e·')
    .replace(/\betc\b\.?/gi, 'etc')
    .replace(/\uE001\uE000/g, '\uE001 , \uE000');
  const bits = t.split(SEP),
    items: { text: string; sep: string; open: boolean; example: boolean }[] = [];
  let open = false,
    example = false,
    depth = 0;
  for (let i = 0; i < bits.length; i += 2) {
    const sep = (bits[i - 1] ?? '').trim().toLowerCase();
    if (/^[;•.]|^$/.test(sep) && i) open = example = false;
    if (sep === '(') depth++;
    if (sep === ')') {
      depth = Math.max(0, depth - 1);
      open = example = false;
    }
    if (/such as|like|for example|namely|e·g/.test(sep)) open = example = true;
    items.push({ text: bits[i]!, sep, open, example });
    if (/\b(?:one|any) (?:or more |or two )?of\b|\bat least (?:one|1)\b|\beither\b|\bone or more\b/i.test(bits[i]!))
      open = true;
  }
  // "etc" at the end of a bracket means the list was only examples.
  items.forEach((x, i) => {
    if (!/\betc\b/.test(x.text)) return;
    for (let j = i; j >= 0; j--) {
      items[j]!.open = true;
      if (items[j]!.sep === '(' || !/^(?:,|\/|$)/.test(items[j]!.sep)) break;
    }
  });
  const joins = items.map((x) => (/\bor\b/.test(x.sep) ? 'or' : /^,$|^\/$/.test(x.sep) ? null : 'and'));
  for (let i = items.length - 1; i > 0; i--)
    if (joins[i] === null) {
      const starts =
        /^\s*(?:with|experience|knowledge|familiar|proficien|including|understanding|strong|exposure|ability)\b/i.test(
          items[i]!.text,
        );
      const slash = items[i]!.sep === '/';
      joins[i] = starts
        ? 'and'
        : slash
          ? joins[i + 1] === 'or' || joins[i - 1] === 'or'
            ? 'or'
            : 'and'
          : /^(?:,.*|and|or|and\/or|\/|plus|as well as)$/.test(items[i + 1]?.sep ?? '')
            ? (joins[i + 1] ?? 'and')
            : 'and';
    }
  const groups: Item[][] = [];
  items.forEach((x, i) => {
    const skills = [...x.text.matchAll(/\uE000(\d+)\uE001/g)].map((m) => hits[Number(m[1])]!.name),
      plain = x.text.replace(/\uE000\d+\uE001/g, ' ').replace(/·/g, '.');
    const extra = plain
      .replace(/^\s*(?:enabling|allowing) you to\b.*$/i, ' ')
      .replace(TAIL, ' ')
      .split(/[^\p{L}\p{N}.+#'’-]+/u)
      .map((w) => w.replace(/^[.'’-]+|[.'’-]+$/g, ''))
      .filter(
        (w) =>
          w &&
          /\p{L}/u.test(w) &&
          !FILLER.has(w.toLowerCase()) &&
          !more.has(w.toLowerCase()) &&
          !/^\d+-(?:month|week|day)s?$/i.test(w),
      )
      .join(' ');
    const before = groups.at(-1),
      choice = (x.open && items[i - 1]?.open) || joins[i] === 'or';
    const raw = x.text
      .replace(/\uE000(\d+)\uE001/g, (_, n) => ` ${text.slice(hits[Number(n)]!.at, hits[Number(n)]!.end)} `)
      .replace(/·/g, '.');
    const item: Item = { text: tidy(raw, extra), skills, extra, join: choice ? 'or' : 'and' };
    if (choice && before) before.push(item);
    else groups.push([item]);
  });
  return groups;
}
const LEAD =
  /^(?:(?:and|or|with|a|an|the|any|some|have|has|your|our|strong|good|basic|solid|general|working|previous|prior|proven|demonstrated|relevant|experience|knowledge|understanding|familiarity|familiar|proficiency|proficient|exposure|skills?|ability|able|background|expertise|comfortable|competent|interest|foundational|hands-on|using|to|of|in|on|for|is|are|be|you|also)\b[\s,]*)+/i;
/** The words to show for a part Workterm can't check. */
function tidy(raw: string, extra: string): string {
  const first = extra.split(' ')[0]!;
  // Parts that were read already leave a gap. What's shown is the piece with the words nobody understood.
  const piece =
    raw
      .replace(TAIL, ' ')
      .split(/\s{3,}/)
      .find((x) => x.includes(first)) ?? extra;
  const s = piece
    .replace(/\s+/g, ' ')
    .trim()
    .replace(LEAD, '')
    .replace(/[.,:;\s]+$/, '');
  if (s.length < 2) return extra;
  return s.length <= 60 && s.split(' ').length <= 8 ? s : REST;
}
const REST = 'the rest of this line';
/** Skills named in a line, and anything else it lists that Workterm doesn't know. */
function skillParts({ groups, names }: Asked, me: Me): Found[] {
  const out: Found[] = [],
    lineFor = (s: string) => me.known.find((l) => l.skills.has(s)),
    asked = new Set<string>();
  // Excel and PowerPoint on a resume show some of Microsoft Office, so the rest is a question and not a gap.
  const some = ['Excel', 'PowerPoint'].some((x) => names.has(x) && lineFor(x));
  for (const g of groups) {
    const skills = [...new Set(g.flatMap((x) => x.skills))].filter((s) => !asked.has(s)),
      extras = g.filter((x) => x.extra && !x.skills.length),
      whole = (s: string) => g.some((x) => x.skills.includes(s) && !x.extra),
      shown = extras.flatMap((x) => {
        // One everyday word in common, like "history", proves nothing.
        if (!/\s|\d|[\p{L}\p{N}]\p{Lu}|^\p{Lu}/u.test(x.extra)) return [];
        const l = me.known.find((k) =>
          ` ${k.text.toLowerCase()} `.replace(/[^\p{L}\p{N}+#]+/gu, ' ').includes(` ${x.extra.toLowerCase()} `),
        );
        return l ? [{ x, l }] : [];
      });
    if (!skills.length && !extras.length) continue;
    if (g.length > 1 && (skills.length || extras.length) && g.some((x) => x.join === 'or')) {
      const have = skills.filter((s) => lineFor(s) && whole(s)),
        near = skills.some((s) => lineFor(s));
      skills.forEach((s) => asked.add(s));
      const yes = have.length > 0 || shown.length > 0;
      if (!skills.length && !yes && g.every((x) => !x.extra || !x.skills.length) && !extras.length) continue;
      out.push({
        kind: 'skill',
        name: list([...skills, ...extras.map((x) => x.text).filter((x) => x !== REST)].slice(0, 6)) || REST,
        answer: yes ? 'yes' : skills.length && !near && !skills.some((s) => BROADLY.has(s)) ? 'no' : 'ask',
        proof: [
          ...have.map((s) => ({ text: lineFor(s)!.text, where: lineFor(s)!.where, for: [s] })),
          ...shown.map(({ x, l }) => ({ text: l.text, where: l.where, for: [x.extra] })),
        ],
        missing: skills,
      });
      continue;
    }
    for (const s of skills) {
      asked.add(s);
      const l = lineFor(s);
      if (!l && some && s === 'Microsoft Office') {
        out.push({ kind: 'skill', name: 'the rest of Microsoft Office', answer: 'ask', proof: [] });
        continue;
      }
      out.push({
        kind: 'skill',
        name: s,
        answer: l ? 'yes' : BROADLY.has(s) ? 'ask' : 'no',
        proof: l ? [{ text: l.text, where: l.where, for: [s] }] : [],
      });
    }
    // "Linux kernel" is more than Linux, so the rest of the words are asked about too.
    for (const x of g.filter((y) => y.extra && y.skills.length && y.skills.some(lineFor)))
      out.push({ kind: 'skill', name: x.text, answer: 'ask', proof: [] });
    for (const x of extras) {
      const l = shown.find((y) => y.x === x)?.l;
      out.push({
        kind: 'skill',
        name: x.text,
        answer: l ? 'yes' : 'ask',
        proof: l ? [{ text: l.text, where: l.where, for: [x.extra] }] : [],
      });
    }
  }
  return out;
}
const STUDY_WORDS = new Set(
  `live lives living reside resides canada canadian maintaining entering possess located continue finishing available availability later earlier onward onwards hybrid on-site onsite in-person location locations street duration entire commit week weeks weekly days hours hour legal legally full valid possess hold obtain record overall minimum maximum anticipated presently seeking looking following country hire position role opportunity internship internships co-ops placement placements employment work-term student's whole period dates speak spoken fluently level citizen citizens status province sophomore junior senior freshman upper entry cumulative scale oral native candidates must actively preferred currently current presently actively enrolled enrolment enrollment enrol enrolling registered pursuing pursing pursuit completing completion complete completed towards degree degrees diploma diplomas certificate certification college colleges university universities post-secondary postsecondary secondary post institution institutions institute accredited recognized approved field fields discipline disciplines area areas major majors faculty studies study studying students undergraduate graduate graduating graduation graduated bachelor bachelor's bachelor’s bachelors master master's master’s masters phd continuing intend intention intent returning return expected expect anticipated date obtain higher formal full-time full time co-op internship intern term terms season summer winter fall spring start starting begin beginning after following duration entire throughout associated closely specialization semester standing status good academic education eligible eligibility recent recently canada canadian ongoing related discipline-related advanced credited part fulfillment aimed first second third fourth final next one january february march april may june july august september october november december sept oct nov dec jan feb mar apr jun jul aug`.split(
    /\s+/,
  ),
);
const IN_SCHOOL =
    /\b(?:enrol\w*|purs(?:u)?ing|pursuit of|working toward|working towards|in study|studying|undertaking|student|students|undergraduate|continuing|intend to be|in progress)\b/i,
  SKILL_TAIL =
    /\b(?:experience|knowledge|proficien\w+|skills?|familiar\w*|background|exposure|coursework)\b(?: \w+)? (?:with|in|of|using)\b/i;
/** What a requirement asks for, before looking at any person. */
interface Asked {
  limits: Limit[];
  subjects: Subjects | null;
  /** Asks for someone who is in school now, or for a degree that is done. */
  school: 'now' | 'done' | null;
  hard: string | null;
  /** Skills the line was given that its words don't show. */
  loose: string[];
  names: Set<string>;
  groups: Item[][];
}
function reading(r: Requirement): Asked {
  const text = needed(r.text),
    limits = limitsOf(text),
    spans = limits.map((l): [number, number] => [l.at, l.end]),
    has = (k: PartKind) => limits.some((l) => l.kind === k);
  // French and a driver's licence are skills on a resume, but the setup answers them better.
  const settled = new Set([
    ...(has('language') ? ['French', 'Mandarin', 'Spanish', 'bilingual'] : []),
    "driver's license",
  ]);
  let names = new Set(r.skills.filter((s) => !settled.has(s) && (text === r.text || skillsAt(text, [s]).length))),
    subjects: Subjects | null = null,
    school: Asked['school'] = null;
  const places = skillsAt(text, names);
  if (r.kind === 'study') {
    subjects = subjectsIn(
      blank(
        text,
        // "A computer science co-op program" names a field inside the words about co-op.
        spans.filter(
          (_, i) => !['level', 'dates'].includes(limits[i]!.kind) && !/^an? (?:co-op|intern)/.test(limits[i]!.name),
        ),
      ),
    );
    const now = IN_SCHOOL.test(text),
      named = (re: RegExp) => limits.some((l) => re.test(l.name));
    // Being in a co-op program is already about being in school.
    if (named(/^a co-op program/)) school = null;
    else if ((now || named(/^graduating/)) && !has('year') && !named(/^a finished/)) school = 'now';
    else if (
      !now &&
      !has('year') &&
      !named(/^graduating|^a finished|^going back/) &&
      /degree|diploma|bachelor|master|ph\.?d|B\.?Sc/i.test(text)
    )
      school = 'done';
    // Skills count in a study line only after words like "experience with". Before that they are fields of study.
    const tail = SKILL_TAIL.exec(text);
    names = new Set(tail ? [...names].filter((n) => places.some((x) => x.name === n && x.at > tail.index)) : []);
    spans.push(...subjects.spans.filter(([a]) => !tail || a < tail.index));
  }
  // When the line names the languages it wants, those are the question.
  if (r.kind !== 'study')
    for (const b of broadAt(text)) if (b.name !== 'a programming language' || !names.size) names.add(b.name);
  const hard = names.size ? HARDER.exec(blank(text, spans)) : null;
  if (hard) spans.push([hard.index, hard.index + hard[0].length]);
  // A line with nothing to check stays a line only the person can judge.
  const any = limits.length || names.size || school || (subjects && subjects.spans.length);
  return {
    limits,
    subjects,
    school,
    hard: hard
      ? hard[0]
          .toLowerCase()
          .replace(/^(expert|advanced|excellent|exceptional|extensive|in-depth|in depth)$/, '$1 level')
      : null,
    loose: [...names].filter((n) => !BROADLY.has(n) && !places.some((x) => x.name === n)),
    names,
    groups: any ? itemsIn(text, spans, names, r.kind === 'skill' ? NONE : STUDY_WORDS) : [],
  };
}
/** Reading a sentence gives the same result every time, so the last ones read are kept. */
export function remember<T, R>(size: number, key: (x: T) => string, work: (x: T) => R): (x: T) => R {
  const kept = new Map<string, R>();
  return (x) => {
    const k = key(x),
      had = kept.get(k);
    if (had) return had;
    if (kept.size >= size) kept.clear();
    const made = work(x);
    kept.set(k, made);
    return made;
  };
}
const asked = remember(30_000, (r: Requirement) => `${r.kind}|${r.skills.join()}|${r.text}`, reading);
/** Every part of a requirement with its answer, and the exact line that answers it. */
export function answers(r: Requirement, me: Me): Found[] {
  const a = asked(r),
    out: Found[] = a.limits.map((l) => {
      const said = l.ask(me);
      return { kind: l.kind, name: l.name, answer: said.answer, proof: said.proof ?? [] };
    });
  if (a.subjects) {
    // "A master's in computer science" is one thing. Another degree in the same field doesn't meet half of it.
    const tooLow = out.some((x) => x.kind === 'level' && x.answer === 'no'),
      subject = subjectPart(a.subjects, r.text, me);
    if (subject) out.push(tooLow ? { ...subject, answer: 'no', proof: [], missing: [] } : subject);
    if (a.school === 'now') {
      const going = tooLow ? false : inSchool(me);
      out.push({
        kind: 'program',
        name: 'being in school now',
        answer: going === null ? 'ask' : going ? 'yes' : 'no',
        proof: !going ? [] : [me.finish?.proof ?? me.year?.proof ?? mine('In school')[0]!],
        missing: tooLow ? [] : undefined,
      });
    }
    if (a.school === 'done') {
      const done = me.schools.find((s) => s.to && s.to[1] < me.now);
      out.push({
        kind: 'level',
        name: 'a finished degree',
        answer: done ? 'yes' : 'ask',
        proof: done ? [done.proof] : [],
      });
    }
  }
  if (a.hard) out.push({ kind: 'level', name: a.hard, answer: 'ask', proof: [] });
  if (a.loose.length) out.push(...plainSkills(a.loose, r.any, me));
  if (out.length || a.names.size) out.push(...skillParts(a, me));
  return out;
}
const NONE = new Set<string>();
function plainSkills(names: string[], any: boolean, me: Me): Found[] {
  const all = names.map((s): Found => {
    const l = me.known.find((x) => x.skills.has(s));
    return {
      kind: 'skill',
      name: s,
      answer: l ? 'yes' : 'no',
      proof: l ? [{ text: l.text, where: l.where, for: [s] }] : [],
    };
  });
  if (!any || all.length < 2) return all;
  const have = all.filter((x) => x.answer === 'yes');
  return [
    {
      kind: 'skill',
      name: list(names),
      answer: have.length ? 'yes' : 'no',
      proof: have.flatMap((x) => x.proof),
      missing: names,
    },
  ];
}
/** Splits one requirement into its parts and answers each: yes, no, or a question for the person. */
export function partsOf(r: Requirement, person: { profile: Profile; setup: Setup; now: Date }): Part[] {
  return answers(r, read(person.profile, person.setup, person.now)).map(({ kind, name, answer }) => ({
    kind,
    name,
    answer,
  }));
}
