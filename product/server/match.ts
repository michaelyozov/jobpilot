import type { Profile } from '../../src/resume/profile.ts';
import type { Requirement } from './facts.ts';
import { SKILLS, skillsIn } from './skills.ts';

export type State = 'have' | 'partly' | 'none' | 'judge';
export interface Proof {
  text: string;
  where: string;
  for: string[];
}
export interface Row extends Requirement {
  state: State;
  proof: Proof[];
  missing: string[];
}
export interface Line {
  id: string;
  text: string;
  where: string;
}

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
const FIELDS: [string, RegExp][] = [
  [
    'computing',
    /comput(?:er|ing)|software|informatics|information (?:technology|systems)|data science|artificial intelligence|cyber/i,
  ],
  ['engineering', /engineering/i],
  ['electrical', /electrical|electronic|mechatronic|computer engineering/i],
  ['math', /mathemat|statistic|actuarial|quantitative/i],
  ['business', /business|commerce|finance|accounting|economics|marketing|management|human resources|supply chain/i],
  ['science', /biolog|chemi|physics|life science|health|biomedical|environmental|geolog|\bscience\b(?! degree)/i],
  ['design', /design|architecture|visual|media/i],
  ['arts', /communications?|journalism|english|psycholog|sociolog|political|humanities|arts\b|public policy|law\b/i],
  ['stem', /\bSTEM\b|technical (?:field|discipline)/i],
];
const NEAR: Record<string, string[]> = {
  computing: ['math', 'electrical', 'engineering', 'stem'],
  electrical: ['computing', 'engineering', 'stem'],
  engineering: ['electrical', 'stem'],
  math: ['computing', 'stem'],
  science: ['stem'],
};
const fields = (t: string) =>
  FIELDS.filter(([, re]) => re.test(t.replace(/computer science|data science/gi, 'computing'))).map(([n]) => n);

function study(r: Requirement, p: Profile): Pick<Row, 'state' | 'proof'> {
  if (!p.education.length) return { state: 'none', proof: [] };
  const wants = fields(r.text),
    higher =
      /\b(master|ph\.?d|doctora|graduate student)/i.test(r.text) &&
      !/\b(bachelor|undergraduate|diploma|any)/i.test(r.text);
  const proof = (e: Profile['education'][number]): Proof[] => [
    { text: [e.degree, e.dates].filter(Boolean).join(', '), where: e.school, for: [] },
  ];
  const fits = p.education.filter((e) => !higher || /\b(master|ph\.?d|MSc|MEng|MBA)/i.test(e.degree));
  if (!fits.length) return { state: 'none', proof: [] };
  if (!wants.length) return { state: 'have', proof: proof(fits[0]!) };
  const exact = fits.find((e) => fields(e.degree).some((f) => wants.includes(f)));
  if (exact) return { state: 'have', proof: proof(exact) };
  const near =
    fits.find((e) => fields(e.degree).some((f) => NEAR[f]?.some((n) => wants.includes(n)))) ??
    (/related|similar|equivalent/i.test(r.text) ? fits[0] : undefined);
  return near ? { state: 'partly', proof: proof(near) } : { state: 'none', proof: [] };
}
/** The years a post wants people to graduate in, when it says so. */
function graduating(text: string): [from: number, to: number] | null {
  const m =
    /(?:graduat\w*|\b(?:obtain|complet|earn|receiv|finish|conferr)\w*[^.;]{0,40}\b(?:degree|bachelor|master|diploma|program|studies)\w*|\bdegree[^.;]{0,30}\b(?:completed|conferred|obtained))[^.;]*/i.exec(
      text,
    );
  if (!m) return null;
  const years = [...m[0].matchAll(/\b20\d\d\b/g)].map((y) => Number(y[0]));
  if (!years.length) return null;
  const from = Math.min(...years),
    to = Math.max(...years);
  return /\b(or later|onwards?|after|no earlier)\b/i.test(m[0])
    ? [from, 9999]
    : /\b(or earlier|before|by|no later)\b/i.test(m[0])
      ? [0, to]
      : [from, to];
}
const lastYear = (p: Profile) =>
  Math.max(0, ...p.education.flatMap((e) => [...e.dates.matchAll(/\b20\d\d\b/g)].map((m) => Number(m[0]))));
/** Compare each requirement with the resume. Every "have it" points at a real line, and nothing is inferred. */
export const match = (requirements: Requirement[], p: Profile): Row[] => matcher(p)(requirements);
/** The same for many jobs: the resume is read only once. */
export function matcher(p: Profile): (requirements: Requirement[]) => Row[] {
  const lines = linesOf(p),
    known = lines.map((l) => ({ ...l, skills: new Set(skillsIn(l.text)) }));
  return (requirements) =>
    requirements.map((r) => {
      if (r.kind === 'judge') return { ...r, state: 'judge', proof: [], missing: [] };
      if (r.kind === 'study') {
        const s = study(r, p),
          window = graduating(r.text),
          end = lastYear(p),
          outside = !!window && !!end && (end < window[0] || end > window[1]);
        const when =
          window &&
          (window[1] === 9999
            ? `${window[0]} or later`
            : !window[0]
              ? `by ${window[1]}`
              : window[0] === window[1]
                ? `in ${window[0]}`
                : `${window[0]} to ${window[1]}`);
        return {
          ...r,
          ...s,
          state: outside && s.state === 'have' ? 'partly' : s.state,
          missing: s.state === 'none' ? ['this study requirement'] : outside ? [`graduating ${when}`] : [],
        };
      }
      const proof: Proof[] = [],
        missing: string[] = [];
      for (const skill of r.skills) {
        const l = known.find((x) => x.skills.has(skill));
        if (!l) {
          missing.push(skill);
          continue;
        }
        const same = proof.find((x) => x.text === l.text);
        if (same) same.for.push(skill);
        else proof.push({ text: l.text, where: l.where, for: [skill] });
      }
      const state: State = !proof.length ? 'none' : !missing.length || r.any ? 'have' : 'partly';
      return { ...r, state, proof, missing: state === 'have' ? [] : missing };
    });
}
export const tally = (rows: Pick<Row, 'state'>[]): { met: number; of: number } => ({
  met: rows.filter((r) => r.state === 'have').length,
  of: rows.filter((r) => r.state !== 'judge').length,
});
export const knownSkill = (s: string): boolean => SKILLS.some((x) => x.name === s);
