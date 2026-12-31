import { hasWord } from '../core/matching.ts';
import type { Draft, Profile } from './profile.ts';

export interface Keyword {
  term: string;
  required: boolean;
}
export interface Screening {
  /** In the resume. */ covered: Keyword[];
  /** True of the user, but not in this resume. */ unused: Keyword[];
  /** Not in the profile. Shown to the user and never added. */ absent: Keyword[];
  /** The finished PDF's text could be read back in full. */ readable: boolean;
}

/** Different names for the same thing. Swapping one for another doesn't change a claim. */
const ALIASES = [
  ['JavaScript', 'JS'],
  ['TypeScript', 'TS'],
  ['machine learning', 'ML'],
  ['artificial intelligence', 'AI'],
  ['object-oriented programming', 'OOP'],
  ['natural language processing', 'NLP'],
  ['Bluetooth Low Energy', 'BLE'],
  ['Internet of Things', 'IoT'],
  ['continuous integration', 'CI'],
  ['PostgreSQL', 'Postgres'],
  ['Kubernetes', 'K8s'],
  ['Go', 'Golang'],
  ['Amazon Web Services', 'AWS'],
  ['Google Cloud Platform', 'GCP'],
  ['Node.js', 'Node', 'NodeJS'],
  ['React', 'React.js', 'ReactJS'],
  ['user interface', 'UI'],
  ['user experience', 'UX'],
  ['version control', 'source control'],
  ['operating systems', 'OS'],
];

/** Go, C and R are also ordinary words or letters, so they count only when written as the language: not "go outside", "Objective-C" or "R&D". */
function asSkill(text: string, name: string): boolean {
  const n = name.toLowerCase() === 'go' ? 'Go(?!\\s+to\\b)' : name.toUpperCase();
  return new RegExp(`(?<![\\p{L}\\p{N}&'’-])${n}(?![\\p{L}\\p{N}+#&'’-])`, 'u').test(text);
}

export function mentions(text: string, term: string): boolean {
  // "Version control tools" asks for version control.
  const core = term.replace(/\s+(tools?|skills?|experience|knowledge|concepts|principles|languages?)$/i, '');
  const names = [term, core, ...ALIASES.filter((g) => g.some((n) => n.toLowerCase() === core.toLowerCase())).flat()];
  return names.some((n) =>
    /^(go|[a-z])$/i.test(n)
      ? asSkill(text, n)
      : hasWord(text, n) ||
        hasWord(text, `${n}s`) ||
        (n.length > 3 && /[^s]s$/.test(n) && hasWord(text, n.slice(0, -1))),
  );
}
/** Evidence plus the other accepted names for whatever it mentions. */
export const withAliases = (text: string): string =>
  `${text}\n${ALIASES.filter((g) => g.some((n) => (n === 'Go' ? /\bGo\b/.test(text) : hasWord(text, n))))
    .flat()
    .join(' . ')}`;

export function resumeWords(d: Draft, p: Profile): string {
  const entries = (['projects', 'experience'] as const).flatMap((k) =>
    d[k].flatMap((t) => {
      const e = p[k].find((x) => x.id === t.id);
      return e ? [e.title, e.org, e.note, ...t.bullets.map((b) => b.text)] : [];
    }),
  );
  return [
    d.summary,
    ...p.education.flatMap((e) => [e.degree, e.school, ...e.details]),
    ...d.skills.flatMap((g) => [g.group, ...g.items]),
    ...entries,
  ].join('\n');
}
export function screen(keywords: Keyword[], d: Draft, p: Profile, profileWords: string): Omit<Screening, 'readable'> {
  const words = resumeWords(d, p),
    out: Omit<Screening, 'readable'> = { covered: [], unused: [], absent: [] };
  for (const k of keywords)
    (mentions(words, k.term) ? out.covered : mentions(profileWords, k.term) ? out.unused : out.absent).push(k);
  return out;
}

const flat = (t: string) =>
  t
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, '');
/** Read the PDF the way screening software does and confirm that nothing was lost. */
export function readsBack(pdfText: string, d: Draft, p: Profile): boolean {
  const got = flat(pdfText);
  return [
    p.contact.name,
    p.contact.email,
    p.contact.phone,
    d.summary,
    ...p.education.map((e) => e.degree),
    ...d.skills.flatMap((g) => g.items),
    ...[...d.projects, ...d.experience].flatMap((e) => e.bullets.map((b) => b.text)),
  ].every((x) => got.includes(flat(x)));
}
