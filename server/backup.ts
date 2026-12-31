import { createHash } from 'node:crypto';
import type { Draft, Profile, TailoredBullet } from '../src/resume/profile.ts';
import { validateDraft } from '../src/resume/validate.ts';
import { skillsIn } from './skills.ts';
import { GLUE, stem, wordsOf } from './starters.ts';

/** Can you back it up? Three lines an interviewer would ask about, picked and worded by rules. */
export type Rule = 'number' | 'reworded' | 'skill';
export interface Question {
  /** Stays the same for as long as the line does. */
  key: string;
  line: string;
  /** Where the line is: the entry's id, and its place in that entry. */
  entry: string;
  at: number;
  where: string;
  /** The confirmed facts behind the line, word for word. */
  original: string[];
  why: { rule: Rule; text: string }[];
  question: string;
  /** What to put in the line's place to go back to their own words. Empty when those are already on the page. Null when nothing was reworded. */
  back: TailoredBullet[] | null;
}

const SMALL = 'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty',
  MANY = 'dozens?|hundreds?|thousands?|millions?',
  DIGITS = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`,
  FIGURE = new RegExp(
    String.raw`(?<![\p{L}\p{N}.#$/+-])(\$\s?)?(?:${DIGITS}(?:\s?[-–]\s?${DIGITS})?(?:\s(?:${MANY}))?|(?:${SMALL})(?:\s(?:${MANY}))?|${MANY})(\s?%|\spercent|x|k|\+|-\p{L}+)?(?![\p{L}\p{N}/]|\.\d)`,
    'giu',
  ),
  CHANGE = /\b(?:doubl|tripl|halv)(?:e|ed|ing)\b|\bin half\b/i,
  STOP =
    /^(?:in|on|at|to|for|from|with|by|and|or|as|that|which|who|using|into|over|during|per|a|an|each|every|the|out|while|when|so|than|of|across|between|\p{L}+ly)$/iu,
  TIME = /^(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?|terms?|semesters?)$/i;
/** The first number someone could ask about, with the thing it counts. Years and versions aren't claims. */
export function figureIn(line: string): { text: string; question: string } | null {
  for (const m of line.matchAll(FIGURE)) {
    const text = m[0].trim(),
      before = line.slice(0, m.index).trim(),
      last = before.split(/\s+/).at(-1) ?? '';
    if (
      /^(?:19|20)\d\d$/.test(text) &&
      (/^(?:in|since|by|until|from|to|during|spring|summer|fall|winter)$/i.test(last) ||
        !/^\s+\p{Ll}+s\b/u.test(line.slice(m.index + text.length)))
    )
      continue;
    // "Python 3" is a name. "Helped 3" is not, because a line starts with a capital anyway.
    if (/^\d/.test(text) && before.includes(' ') && /^\p{Lu}/u.test(last)) continue;
    if (m[2]?.startsWith('-')) return { text, question: `Where does “${text}” come from?` };
    if (m[1]) return { text, question: `How did you work out ${text}?` };
    if (/%|percent|x$/i.test(m[2] ?? '')) return { text, question: `How did you measure ${text}?` };
    const after = line.slice(m.index + m[0].length),
      of = /^\s+of\s+/.exec(after)?.[0] ?? '',
      things: string[] = [];
    for (const w of after
      .slice(of.length)
      .match(/^\s*[^,.;:()!?]*/)![0]
      .trim()
      .split(/\s+/)) {
      if (!w || STOP.test(w) || things.length === 3) break;
      things.push(w);
    }
    if (!things.length) return { text, question: `Where does ${text} come from?` };
    const thing = `${text}${of ? ' of' : ''} ${things.join(' ')}`,
      rest = after.slice(after.indexOf(things.at(-1)!) + things.at(-1)!.length),
      often = /^\s+(?:a|an|per|each|every)\s+(?:hour|day|night|shift|week|month|term|year)\b/i.exec(rest)?.[0] ?? '';
    return TIME.test(things[0]!)
      ? { text: thing, question: `How do you know it was ${thing}?` }
      : { text: thing + often, question: `How did you count ${thing}${often}?` };
  }
  const change = CHANGE.exec(line)?.[0].toLowerCase();
  return change ? { text: change, question: `How did you measure “${change}”?` } : null;
}
const flat = (t: string) =>
  t
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#%$]+/gu, ' ')
    .trim();
const keyOf = (entry: string, line: string) =>
  createHash('sha256').update(`${entry}\n${line}`).digest('hex').slice(0, 16);

export function questionsFor(d: Draft, p: Profile, main: string[]): Question[] {
  const wrong = new Set(validateDraft(d, p).map((i) => i.where)),
    asked = new Set(main),
    all: (Question & { risk: number })[] = [];
  for (const section of ['projects', 'experience'] as const)
    for (const t of d[section]) {
      const e = p[section].find((x) => x.id === t.id);
      if (!e) continue;
      for (const [at, b] of t.bullets.entries()) {
        const facts = e.bullets.filter((f) => b.sources.includes(f.id)),
          key = keyOf(e.id, b.text);
        if (!b.text.trim() || all.some((q) => q.key === key)) continue;
        const reworded = !facts.some((f) => flat(f.text) === flat(b.text)),
          figure = figureIn(b.text),
          skill = skillsIn(b.text).find((s) => asked.has(s)),
          own = new Set(wordsOf([e.title, e.org, e.note, ...facts.map((f) => f.text)].join(' ')).map(stem)),
          fresh =
            reworded && wordsOf(b.text).find((w) => !/\d/.test(w) && !GLUE.has(w.toLowerCase()) && !own.has(stem(w)));
        const why: Question['why'] = [
          ...(figure ? [{ rule: 'number' as const, text: `It has a number in it: ${figure.text}.` }] : []),
          ...(reworded ? [{ rule: 'reworded' as const, text: 'It isn’t worded the way you wrote it.' }] : []),
          ...(skill ? [{ rule: 'skill' as const, text: `This job asks for ${skill}.` }] : []),
        ];
        if (!why.length) continue;
        const here = e.org ? `at ${e.org}` : `in ${e.title || 'this project'}`,
          onPage = new Set(t.bullets.filter((x) => x !== b).map((x) => flat(x.text)));
        all.push({
          key,
          line: b.text,
          entry: e.id,
          at,
          where: [e.title, e.org].filter(Boolean).join(', '),
          original: facts.map((f) => f.text),
          why,
          question: figure
            ? figure.question
            : fresh
              ? `Your own line doesn’t say “${fresh.toLowerCase()}”. What did you do, exactly?`
              : skill
                ? `What did you use ${skill} for ${here}?`
                : `What was your part ${here}?`,
          back: reworded
            ? facts.filter((f) => !onPage.has(flat(f.text))).map((f) => ({ text: f.text, sources: [f.id] }))
            : null,
          risk: (wrong.has(`${e.id}.${at}`) ? 100 : 0) + why.length * 10 + (figure ? 2 : 0) + (reworded ? 1 : 0),
        });
      }
    }
  // Sorting keeps the order of the page when two are equally risky.
  return all
    .sort((a, b) => b.risk - a.risk)
    .slice(0, 3)
    .map(({ risk: _, ...q }) => q);
}
