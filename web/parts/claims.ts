import { skillsIn } from '../../server/skills.ts';
import type { Draft } from '../../src/resume/profile.ts';
import { profileText, unsupported, validateDraft } from '../../src/resume/validate.ts';
import type { Job, Profile } from '../lib/api.ts';

/** One line on the page. The key never changes, so an edit, an undo and a thread always mean the same line. */
export interface Line {
  key: string;
  text: string;
  sources: string[];
}
export interface Sheet {
  summary: string;
  skills: Draft['skills'];
  projects: { id: string; bullets: Line[] }[];
  experience: { id: string; bullets: Line[] }[];
}
export const KINDS = ['projects', 'experience'] as const;
export type Kind = (typeof KINDS)[number];

export const toSheet = (d: Draft): Sheet => {
  const part = (k: Kind) =>
    d[k].map((e) => ({ id: e.id, bullets: e.bullets.map((b, i) => ({ ...b, key: `${e.id}.${i}` })) }));
  return { ...d, projects: part('projects'), experience: part('experience') };
};
/** What gets saved: the same page without the lines and skills that are empty right now. */
export const toDraft = (s: Sheet): Draft => {
  const part = (k: Kind) =>
    s[k].map((e) => ({
      id: e.id,
      bullets: e.bullets.filter((b) => b.text.trim()).map((b) => ({ text: b.text.trim(), sources: b.sources })),
    }));
  return {
    summary: s.summary.trim(),
    skills: s.skills
      .map((g) => ({ group: g.group, items: g.items.map((x) => x.trim()).filter(Boolean) }))
      .filter((g) => g.items.length),
    projects: part('projects'),
    experience: part('experience'),
  };
};

export interface Past {
  /** The words the person's own lines can't back up. */
  words: string[];
  say: string;
}
const quoted = (l: string[]) => {
  const q = l.slice(0, 4).map((w) => `“${w}”`),
    more = l.length - q.length;
  return more ? `${q.join(', ')} and ${more} more` : q.join(', ').replace(/, ([^,]*)$/, ' or $1');
};
function past(problems: string[], text = ''): Past | null {
  if (!problems.length) return null;
  const words: string[] = [],
    other: string[] = [];
  for (const p of problems) {
    const m = /^(?:"(.+)"|the figure (\S+)) (?:is not in|overstates|is not one)/.exec(p);
    if (m) words.push((m[1] ?? m[2])!);
    else if (/leaves out that you helped/.test(p)) other.push('It hides that you helped, and didn’t do it alone');
    else other.push(p[0]!.toUpperCase() + p.slice(1));
  }
  const low = text.toLowerCase(),
    at = (w: string) => low.indexOf(w.toLowerCase());
  // "Second" and "year" side by side read better as one: “Second year”.
  const runs: string[] = [];
  for (const w of words.sort((a, b) => at(a) - at(b))) {
    const both = `${runs.at(-1)} ${w}`;
    if (runs.length && low.includes(both.toLowerCase())) runs[runs.length - 1] = both;
    else runs.push(w);
  }
  return { words: runs, say: [...(runs.length ? [`Your words don’t say ${quoted(runs)}`] : []), ...other].join('. ') };
}
/** What goes past the person's own facts, by line. The engine's own rule, run here so the thread breaks at once. */
export function pastFacts(s: Sheet, p: Profile): Map<string, Past> {
  const all = new Map<string, string[]>();
  for (const { where, problem } of validateDraft(
    { ...s, skills: s.skills.map((g) => ({ ...g, items: g.items.map((x) => x.trim()).filter(Boolean) })) },
    p,
  )) {
    const [id, n] = where.split('.') as [string, string | undefined],
      line = [...s.projects, ...s.experience].find((e) => e.id === id)?.bullets[Number(n)],
      key = line?.key ?? where;
    if (line && !line.text.trim()) continue;
    all.set(key, [...(all.get(key) ?? []), problem]);
  }
  const texts = new Map(
    [...s.projects, ...s.experience].flatMap((e) => e.bullets.map((b) => [b.key, b.text] as const)),
  );
  return new Map([...all].map(([k, v]) => [k, past(v, texts.get(k) ?? s.summary)!]));
}
/** The next line the PDF drops when the page is full. The engine does the same in src/resume/render.ts, trimOnce. */
export function nextToGo(s: Sheet): Line | undefined {
  let longest: Sheet['projects'][number] | null = null;
  for (const e of [...s.projects, ...s.experience])
    if (e.bullets.length > 1 && e.bullets.length >= (longest?.bullets.length ?? 2)) longest = e;
  return longest?.bullets.pop();
}

/** Words of the person's that are on this page, and the text that now stands for them. */
export interface Carried {
  spot: string;
  from: string[];
  text: string;
}
export interface Ask {
  name: string;
  /** The full sentence in the post. */
  quotes: string[];
  spots: string[];
}
type Rows = NonNullable<Job['rows']>;
const short = (t: string) => (t.length > 58 ? `${t.slice(0, 56).replace(/[\s,;:(]+\S*$/, '')}…` : t);
/** What the post asks that this page answers. A skill edited out of its line stops counting. */
export function asksFor(rows: Rows | null, page: Carried[]): { asks: Ask[]; off: string[]; lacks: string[] } {
  const asks = new Map<string, Ask>(),
    off = new Set<string>(),
    lacks = new Set<string>();
  for (const r of rows ?? []) {
    if (r.state === 'judge') continue;
    for (const m of r.missing) if (r.skills.includes(m)) lacks.add(m);
    for (const p of r.proof) {
      // A degree on the page doesn't answer a date or a year it misses.
      if (!p.for.length && r.state === 'partly') continue;
      const name = p.for.join(' and ') || short(r.text),
        was = skillsIn(p.text),
        spots = page
          .filter((c) => {
            if (!c.from.includes(p.text)) return false;
            const now = c.text === p.text ? was : skillsIn(c.text);
            return p.for.every((s) => !was.includes(s) || now.includes(s));
          })
          .map((c) => c.spot);
      if (!spots.length) {
        if (p.for.length) off.add(name);
        continue;
      }
      const a = asks.get(name) ?? { name, quotes: [], spots: [] };
      if (!a.quotes.includes(r.text)) a.quotes.push(r.text);
      a.spots.push(...spots.filter((x) => !a.spots.includes(x)));
      asks.set(name, a);
    }
  }
  return {
    asks: [...asks.values()],
    off: [...off].filter((x) => !asks.has(x)),
    lacks: [...lacks].filter((x) => !asks.has(x)),
  };
}

// ---------------------------------------------------------------- letters

export interface Sentence {
  key: string;
  text: string;
  /** The person's own lines behind it. Empty when it is about the employer, or a wish. */
  from: string[];
  /** How it was first written, so an edit can be put back. */
  first: string;
}
interface About {
  company: string;
  title: string;
}
const claimsMe = (t: string) =>
  /\bmy (?:experience|background|skills?|degree|studies|work|projects?)\b/i.test(t) ||
  /\b(I|I've|I’ve)\s+(?!am (?:applying|writing|interested)|would|want|hope|like|'d|’d)\w+/.test(t);
/** Every fact a letter can rest on, with the job or project around it. The engine keeps the same list in letter.ts. */
const facts = (p: Profile): [text: string, around: string][] => [
  [p.skills.flatMap((g) => g.items).join(', '), ''],
  ...[...p.projects, ...p.experience].flatMap((e): [string, string][] => [
    [[e.title, e.org, e.note].filter(Boolean).join(', '), e.dates],
    ...e.bullets.map((b): [string, string] => [b.text, [e.title, e.org, e.note, e.dates].join(' . ')]),
  ]),
  ...p.education.map((e): [string, string] => [
    [e.degree, e.school, e.dates, ...e.details].filter(Boolean).join(', '),
    '',
  ]),
];
export const whereFrom = (text: string, p: Profile): string =>
  [...p.projects, ...p.experience].find((e) => e.bullets.some((b) => b.text === text))?.title ?? 'your resume';
const wordsIn = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]{4,}|\d+/gu));
const shared = (a: string, b: string) => {
  const y = wordsIn(b);
  return [...wordsIn(a)].filter((w) => y.has(w)).length;
};
function problemsIn(text: string, from: string[], p: Profile, job: About): string[] {
  const all = facts(p),
    source = from.map((t) => `${t} . ${all.find((f) => f[0] === t)?.[1] ?? profileText(p)}`).join('\n'),
    own = new Set(skillsIn(source));
  const extra = skillsIn(text.replaceAll(job.title, ' ').replaceAll(job.company, ' ')).filter((x) => !own.has(x));
  return [
    ...new Set([
      ...extra.map((x) => `"${x}" is not in the source`),
      ...unsupported(
        text.replace(/\bI(?:['’]\p{L}+)?(?!\p{L})/gu, '').trim(),
        `${job.company} . ${job.title} . ${source}`,
      ).filter((x) => /figure|overstates|leaves out/.test(x) || /^"[^"]*\p{Lu}/u.test(x)),
    ]),
  ];
}
/** The line behind a sentence, and what goes past it. A sentence someone typed is joined to a line only if that line says it all. */
export function backing(s: Sentence, p: Profile, job: About): { from: string[]; past: Past | null } {
  if (!s.text.trim()) return { from: s.from, past: null };
  if (s.from.length) return { from: s.from, past: past(problemsIn(s.text, s.from, p, job), s.text) };
  if (!claimsMe(s.text)) return { from: [], past: null };
  const best = facts(p)
    .map(([text]) => ({ text, n: shared(s.text, text) }))
    .filter((x) => x.n > 1 && !problemsIn(s.text, [x.text], p, job).length)
    .sort((a, b) => b.n - a.n)[0];
  return best
    ? { from: [best.text], past: null }
    : { from: [], past: { words: [], say: 'This is about you, and no line on your resume backs it up' } };
}
/**
 * Whether a sentence would still work with another company's name in it, and the words that tie it to this one.
 * Null while the engine hasn't seen these exact words.
 */
export function fitsAnyone(
  text: string,
  swap: { text: string; anyone: boolean; because: string[] }[],
): { anyone: boolean; because: string[] } | null {
  const seen = new Map(swap.map((x) => [x.text.trim(), x])),
    parts = text
      .trim()
      .split(/(?<=[.!?])\s+/)
      .map((t) => seen.get(t)),
    words = text.match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? [];
  if (parts.some((x) => !x)) return null;
  // The engine keeps the start of each word, like "sensor". People see the word they wrote.
  const because = parts
    .flatMap((x) => x!.because)
    .map((b) => (words.find((w) => w.toLowerCase().startsWith(b)) ?? b).replace(/[.-]+$/, ''));
  return { anyone: parts.every((x) => x!.anyone), because: [...new Set(because)] };
}
/** New sentences typed at the end of one become their own, so each can have its own proof. */
export const sentences = (text: string): string[] =>
  text
    .trim()
    .split(/(?<=[.!?])\s+(?=\p{Lu})/u)
    .filter(Boolean);
/** Cuts a saved paragraph into sentences and finds each one's proof again, even after it was edited. */
export function readParagraph(
  text: string,
  at: number,
  proof: { text: string; from: string[] }[],
  used: Set<string>,
): Sentence[] {
  const out: { text: string; from: string[]; first: string }[] = [];
  let rest = text;
  const loose = (t: string) => {
    for (const x of sentences(t)) out.push({ text: x, from: [], first: x });
  };
  for (;;) {
    const next = proof
      .filter((x) => !used.has(x.text) && rest.includes(x.text))
      .sort((a, b) => rest.indexOf(a.text) - rest.indexOf(b.text))[0];
    if (!next) break;
    const i = rest.indexOf(next.text);
    loose(rest.slice(0, i));
    out.push({ text: next.text, from: next.from, first: next.text });
    used.add(next.text);
    rest = rest.slice(i + next.text.length);
  }
  loose(rest);
  return out.map((s, i) => ({ ...s, key: `s${at}.${i}` }));
}
/** After every paragraph is read: an edited claim goes back to the proof it most resembles. */
export function findProof(all: Sentence[], proof: { text: string; from: string[] }[], used: Set<string>): Sentence[] {
  return all.map((s) => {
    if (s.from.length) return s;
    const best = proof
      .filter((x) => !used.has(x.text))
      .map((x) => ({ x, n: shared(s.text, x.text) / Math.max(1, wordsIn(x.text).size) }))
      .sort((a, b) => b.n - a.n)[0];
    if (!best || best.n < 0.5) return s;
    used.add(best.x.text);
    return { ...s, from: best.x.from, first: best.x.text };
  });
}
