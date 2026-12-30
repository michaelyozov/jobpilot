import type { Draft, Entry, Profile, TailoredEntry } from './profile.ts';
import { withAliases } from './screening.ts';

export interface Issue { where: string; problem: string }

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const TENS: Record<string, string> = { twenty: '20', thirty: '30', forty: '40', fifty: '50', hundred: '100', hundreds: '100', dozen: '12', dozens: '12', thousand: '1000', thousands: '1000', million: '1000000', millions: '1000000' };
/** Common technologies, so a lowercase mention such as "kubernetes" is caught too. */
const TECH = new Set(`javascript typescript python java kotlin swift rust golang ruby php scala perl matlab sql nosql html css react angular vue svelte node express django flask fastapi spring rails
  aws azure gcp kubernetes docker terraform ansible jenkins linux bash git github gitlab jira postgres postgresql mysql mongodb redis kafka spark hadoop airflow snowflake databricks tableau excel
  pandas numpy pytorch tensorflow keras opencv scikit-learn llm llms nlp rag langchain graphql rest grpc microservices serverless ci/cd devops agile scrum selenium pytest junit figma android ios
  bluetooth ble rfid mqtt arduino embedded firmware fpga verilog cuda unity assembly blockchain cybersecurity etl api apis`.split(/\s+/));
/** Words that raise the level of a claim. Allowed only when a cited fact already says so. */
const STRONG: [RegExp, RegExp][] = [
  [/\b(led|leads?|leading|leadership|headed|spearhead\w*|direct(ed|ing)|chief)\b/i, /\b(led|lead\w*|chief|head\w*|direct\w*|spearhead\w*)\b/i],
  [/\b(manag(ed|ing)|supervis\w+)\b/i, /\b(manag\w+|supervis\w+|led|chief)\b/i],
  [/\b(architect(ed|ing)|owned|owning)\b/i, /\b(architect\w+|own(ed|ing))\b/i],
  [/\b(mentor(ed|ing)|trained)\b/i, /\b(mentor\w*|train\w*|instruct\w*|taught|teach\w*)\b/i],
  [/\b(expert\w*|advanced|extensive|proficien\w+|mastery|senior)\b/i, /\b(expert\w*|advanced|extensive|proficien\w+|master\w*|senior)\b/i],
  [/\b(production|enterprise|large[- ]scale|scalable|high[- ]performance|real[- ]time|mission[- ]critical)\b/i, /\b(production|enterprise|large[- ]scale|scalable|high[- ]performance|real[- ]time|mission[- ]critical)\b/i],
  [/\b(award\w*|publish\w+|patent\w*|certifi\w+)\b/i, /\b(award\w*|publish\w+|patent\w*|certifi\w+)\b/i],
  [/\b(improv|increas|reduc|decreas|boost|accelerat|optimi[sz])\w*/i, /\b(improv|increas|reduc|decreas|boost|accelerat|optimi[sz])\w*/i],
];

const tokens = (t: string) => t.match(/[\p{L}\p{N}][\p{L}\p{N}+#./-]*/gu)?.map((x) => x.replace(/[./-]+$/, '')) ?? [];

export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.replace(/(\d),(?=\d{3})/g, '$1').matchAll(/\d+(?:\.\d+)?/g)) out.add(String(Number(m[0])));
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    // "one" is usually a pronoun, so it isn't treated as a figure.
    const i = WORDS.indexOf(w); if (i > 1) out.add(String(i));
    if (TENS[w]) out.add(TENS[w]);
  }
  return out;
}

/** Problems with `text` when only `evidence` is known to be true. */
export function unsupported(text: string, source: string): string[] {
  const evidence = withAliases(source);
  const out: string[] = [], known = numbersIn(evidence);
  for (const n of numbersIn(text)) if (!known.has(n)) out.push(`the figure ${n} is not in the source`);
  const have = new Set(tokens(evidence).flatMap((t) => [t.toLowerCase(), ...t.toLowerCase().split(/[/-]/)]));
  const supported = (t: string) => { const l = t.toLowerCase(); return have.has(l) || have.has(l.replace(/s$/, '')) || have.has(`${l}s`) || l.split(/[/-]/).every((p) => have.has(p)); };
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    tokens(sentence).forEach((t, i) => {
      const lower = t.toLowerCase();
      const name = /\p{L}.*\p{Lu}|[+#]/u.test(t) || (i > 0 && /^\p{Lu}/u.test(t) && t.length > 1);
      const tech = TECH.has(lower) || lower.split('/').some((p) => TECH.has(p));
      if ((name || tech) && !supported(t)) out.push(`"${t}" is not in the source`);
    });
  }
  for (const [claim, proof] of STRONG) { const m = claim.exec(text); if (m && !proof.test(evidence)) out.push(`"${m[0]}" overstates the source`); }
  return [...new Set(out)];
}

const entryText = (e: Entry) => [e.title, e.org, e.note].join(' . ');
export const profileText = (p: Profile): string => [p.summary, ...p.education.flatMap((e) => [e.degree, e.school, e.dates, ...e.details]), ...p.skills.flatMap((g) => [g.group, ...g.items]),
  ...[...p.projects, ...p.experience].flatMap((e) => [entryText(e), e.dates, ...e.bullets.map((b) => b.text)])].join('\n');

export function validateDraft(d: Draft, p: Profile): Issue[] {
  const issues: Issue[] = [];
  const add = (where: string, problem: string) => issues.push({ where, problem });
  unsupported(d.summary, profileText(p)).forEach((x) => add('summary', x));
  const skills = new Set(p.skills.flatMap((g) => g.items.map((i) => i.toLowerCase())));
  d.skills.forEach((g, i) => g.items.forEach((x) => { if (!skills.has(x.toLowerCase())) add(`skills.${i}`, `"${x}" is not one of your skills`); }));
  for (const section of ['projects', 'experience'] as const) {
    const seen = new Set<string>();
    for (const t of d[section]) {
      const src = p[section].find((e) => e.id === t.id);
      if (!src || seen.has(t.id)) { add(`${section}.${t.id}`, src ? 'listed twice' : 'unknown entry'); continue; }
      seen.add(t.id);
      t.bullets.forEach((b, i) => {
        const where = `${t.id}.${i}`, cited = src.bullets.filter((f) => b.sources.includes(f.id));
        if (!cited.length || cited.length !== new Set(b.sources).size) return add(where, 'cites a fact that does not belong to this entry');
        unsupported(b.text, `${entryText(src)}\n${cited.map((f) => f.text).join('\n')}`).forEach((x) => add(where, x));
      });
    }
    // Projects may be left out. A job may not: a gap in work history misleads the employer.
    if (section === 'experience') for (const e of p.experience) if (!d.experience.some((t) => t.id === e.id && t.bullets.length) && e.bullets.length) add(`experience.${e.id}`, 'this job is missing, and every job must stay on the resume');
  }
  return issues;
}

/** Replace only what failed with the user's own wording. The result always validates. */
export function repair(d: Draft, p: Profile): Draft {
  const bad = new Set(validateDraft(d, p).map((i) => i.where));
  const own = new Map(p.skills.flatMap((g) => g.items.map((i) => [i.toLowerCase(), { group: g.group, item: i }] as const)));
  const wanted = d.skills.flatMap((g) => g.items).map((i) => own.get(i.toLowerCase())).filter((x) => !!x);
  const groups = new Map<string, string[]>();
  for (const w of wanted) { const g = groups.get(w.group) ?? []; if (!g.includes(w.item)) g.push(w.item); groups.set(w.group, g); }
  const fix = (section: 'projects' | 'experience'): TailoredEntry[] => p[section].flatMap((src) => {
    const t = d[section].find((e) => e.id === src.id);
    const original = () => section === 'experience' ? [{ id: src.id, bullets: src.bullets.map((f) => ({ text: f.text, sources: [f.id] })) }] : [];
    if (!t) return original();
    const used = new Set<string>();
    const bullets = t.bullets.flatMap((b, i) => {
      if (!bad.has(`${src.id}.${i}`)) { b.sources.forEach((x) => used.add(x)); return [b]; }
      return src.bullets.filter((f) => b.sources.includes(f.id) && !used.has(f.id)).map((f) => { used.add(f.id); return { text: f.text, sources: [f.id] }; });
    });
    return bullets.length ? [{ id: src.id, bullets }] : original();
  });
  return { summary: bad.has('summary') ? p.summary : d.summary, projects: fix('projects'), experience: fix('experience'),
    skills: groups.size ? [...groups].map(([group, items]) => ({ group, items })) : p.skills };
}
