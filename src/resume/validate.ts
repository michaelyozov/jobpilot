import type { Draft, Entry, Profile, TailoredEntry } from './profile.ts';
import { withAliases } from './screening.ts';

export interface Issue {
  where: string;
  problem: string;
}

const WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
const TENS: Record<string, string> = {
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  hundred: '100',
  hundreds: '100',
  dozen: '12',
  dozens: '12',
  thousand: '1000',
  thousands: '1000',
  million: '1000000',
  millions: '1000000',
  half: '0.5',
  halved: '0.5',
  double: '2',
  doubled: '2',
  doubling: '2',
  twice: '2',
  triple: '3',
  tripled: '3',
  tripling: '3',
};
/** Common technologies, so a lowercase mention such as "kubernetes" is caught too. */
const TECH = new Set(
  `javascript typescript python java kotlin swift rust golang ruby php scala perl matlab sql nosql html css react angular vue svelte node express django flask fastapi spring rails
  aws azure gcp kubernetes docker terraform ansible jenkins linux bash git github gitlab jira postgres postgresql mysql mongodb redis kafka spark hadoop airflow snowflake databricks tableau excel
  pandas numpy pytorch tensorflow keras opencv scikit-learn llm llms nlp rag langchain graphql rest grpc microservices serverless ci/cd devops agile scrum selenium pytest junit figma android ios
  bluetooth ble rfid mqtt arduino embedded firmware fpga verilog cuda unity assembly blockchain cybersecurity etl api apis`.split(
    /\s+/,
  ),
);
/** Words that raise the level of a claim. Allowed only when a cited fact already says so. */
const STRONG: [RegExp, RegExp][] = [
  [
    /\b(led|leads?|leading|leadership|headed|spearhead\w*|direct(ed|ing)|chief)\b/i,
    /\b(led|lead\w*|chief|head\w*|direct\w*|spearhead\w*)\b/i,
  ],
  [/\b(manag(ed|ing)|supervis\w+)\b/i, /\b(manag\w+|supervis\w+|led|chief)\b/i],
  [/\b(architect(ed|ing)|owned|owning)\b/i, /\b(architect\w+|own(ed|ing))\b/i],
  [/\b(mentor(ed|ing)|trained)\b/i, /\b(mentor\w*|train\w*|instruct\w*|taught|teach\w*)\b/i],
  [
    /\b(expert\w*|advanced|extensive|proficien\w+|mastery|senior)\b/i,
    /\b(expert\w*|advanced|extensive|proficien\w+|master\w*|senior)\b/i,
  ],
  [
    /\b(production|enterprise|large[- ]scale|scalable|high[- ]performance|real[- ]time|mission[- ]critical)\b/i,
    /\b(production|enterprise|large[- ]scale|scalable|high[- ]performance|real[- ]time|mission[- ]critical)\b/i,
  ],
  [/\b(award\w*|publish\w+|patent\w*|certifi\w+)\b/i, /\b(award\w*|publish\w+|patent\w*|certifi\w+)\b/i],
  [
    /\b(improv|increas|reduc|decreas|boost|accelerat|optimi[sz])\w*/i,
    /\b(improv|increas|reduc|decreas|boost|accelerat|optimi[sz])\w*/i,
  ],
];

/**
 * Words that may appear in a rewrite without support, because they add no claim: connecting words, and plain verbs and nouns
 * for making software. Anything about scale, users, results, time or who did it is left out on purpose.
 */
const PLAIN = new Set(
  `a an the and or but nor of in on at to for from with within without into onto over under by as via per between among through throughout during before after while when where which that this these those it its their his her my our who whose so then than also both each all any other others such same own is are was were be been being has have had do does did done can could would will may not no more less most least new
  build building built create creating created develop developing developed development implement implementing implemented implementation write writing written wrote make making made code coding coded program programming programmed design designing designed work working worked use using used utilize add adding added include including included support supporting supported provide providing provided enable enabling enabled allow allowing allowed let help helping helped apply applying applied set setup up handle handling handled perform performing performed complete completing completed run running ran convert turn show showing display connect connecting connected integrate integrating integrated integration communicate interact interface
  software application applications app apps program programs project projects tool tools system systems solution solutions feature features functionality function functions code codebase component components logic data user-facing hands-on across based focused focus experience experienced skill skills skilled strong solid background knowledge familiar interested interest interests student developer engineer engineering programmer candidate who seeking looking role intern internship co-op team teams collaborate collaborated collaborating together one-page variety several multiple various key clear clean simple well effectively successfully`.split(
    /\s+/,
  ),
);
/** Pairs that mean the same on a resume. Either can stand for the other. */
const SAME = [
  'test tested testing verify verified verifying check checked',
  'fix fixed fixing debug debugged debugging resolve resolved bug bugs',
  'crew team group',
  'led lead leads leading',
  'help helped helping assist assisted assisting contribute contributed contributing',
  'finish finished complete completed deliver delivered',
  'job jobs task tasks',
  'data dataset datasets information',
  'import imported importing load loaded loading',
  'export exported exporting',
  'deploy deployed deploying deployment ship shipped release released',
  'analyze analyzed analyzing analysis',
  'website site web webpage',
  'customer customers client clients',
  'computer computing',
  'automate automated automating automation script scripts scripted',
  'document documented documenting documentation',
  'store stored storing storage save saved saving',
  'device devices hardware',
  'read reads reading receive received collect collected collecting',
  'teach taught teaching tutor tutored tutoring',
  'large big',
  'exceed exceeding more over',
].map((g) => new Set(g.split(' ')));
/** A rough word root, enough to match "connects" with "connecting". */
const root = (w: string): string => {
  let r = w.toLowerCase().replace(/['’]s$/, '');
  if (r.length > 4)
    r = r.replace(/(?:ies|ied)$/, 'y').replace(/(?:ings?|ers?|ors?|ed|es|s|ly|ments?|ations?|ions?)$/, '');
  if (r.length > 3) r = r.replace(/(.)\1$/, '$1').replace(/e$/, '');
  return r;
};

const tokens = (t: string) => t.match(/[\p{L}\p{N}][\p{L}\p{N}+#./-]*/gu)?.map((x) => x.replace(/[./-]+$/, '')) ?? [];

export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.replace(/(\d),(?=\d{3})/g, '$1').matchAll(/\d+(?:\.\d+)?/g)) out.add(String(Number(m[0])));
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    // "one" is usually a pronoun, so it isn't treated as a figure.
    const i = WORDS.indexOf(w);
    if (i > 1 || i === 0) out.add(String(i));
    if (TENS[w]) out.add(TENS[w]);
  }
  return out;
}

/** Problems with `text` when only `source` is known to be true. A summary draws on everything, so one "helped" says nothing about the rest of it. */
export function unsupported(text: string, source: string, summary = false): string[] {
  const evidence = withAliases(source);
  const out: string[] = [],
    known = numbersIn(evidence);
  for (const n of numbersIn(text)) if (!known.has(n)) out.push(`the figure ${n} is not in the source`);
  const have = new Set(tokens(evidence).flatMap((t) => [t.toLowerCase(), ...t.toLowerCase().split(/[/-]/)]));
  const supported = (t: string) => {
    const l = t.toLowerCase();
    return (
      have.has(l) || have.has(l.replace(/s$/, '')) || have.has(`${l}s`) || l.split(/[/-]/).every((p) => have.has(p))
    );
  };
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    tokens(sentence).forEach((t, i) => {
      const lower = t.toLowerCase();
      const name = /\p{L}.*\p{Lu}|[+#]/u.test(t) || (i > 0 && /^\p{Lu}/u.test(t) && t.length > 1);
      const tech = TECH.has(lower) || lower.split('/').some((p) => TECH.has(p));
      if ((name || tech) && !supported(t)) out.push(`"${t}" is not in the source`);
    });
  }
  // Everything else must come from the source too, unless it is harmless. Listing the bad words instead would miss the next one.
  const roots = new Set([...have].map(root)),
    plain = (w: string) =>
      PLAIN.has(w) || roots.has(root(w)) || SAME.some((g) => g.has(w) && [...g].some((x) => have.has(x)));
  for (const t of tokens(text)) {
    const l = t.toLowerCase();
    if (/\d/.test(l) || supported(t) || plain(l) || l.split(/[/-]/).every((p) => !p || plain(p) || have.has(p)))
      continue;
    if (numbersIn(l).size || out.some((x) => x.startsWith(`"${t}"`))) continue;
    out.push(`"${t}" is not in the source`);
  }
  if (
    !summary &&
    /\b(help(ed|ing)?|assist(ed|ing)?|contribut(ed|ing))\b/i.test(source) &&
    !/\b(help|assist|contribut|support|team|with|collaborat)\w*/i.test(text)
  )
    out.push('leaves out that you helped rather than did it alone');
  for (const [claim, proof] of STRONG) {
    const m = claim.exec(text);
    if (m && !proof.test(evidence)) out.push(`"${m[0]}" overstates the source`);
  }
  return [...new Set(out)];
}

const entryText = (e: Entry) => [e.title, e.org, e.note].join(' . ');
export const profileText = (p: Profile): string =>
  [
    p.summary,
    ...p.education.flatMap((e) => [e.degree, e.school, e.dates, ...e.details]),
    ...p.skills.flatMap((g) => [g.group, ...g.items]),
    ...[...p.projects, ...p.experience].flatMap((e) => [entryText(e), e.dates, ...e.bullets.map((b) => b.text)]),
  ].join('\n');

export function validateDraft(d: Draft, p: Profile): Issue[] {
  const issues: Issue[] = [];
  const add = (where: string, problem: string) => issues.push({ where, problem });
  unsupported(d.summary, profileText(p), true).forEach((x) => add('summary', x));
  const skills = new Set(p.skills.flatMap((g) => g.items.map((i) => i.toLowerCase())));
  d.skills.forEach((g, i) =>
    g.items.forEach((x) => {
      if (!skills.has(x.toLowerCase())) add(`skills.${i}`, `"${x}" is not one of your skills`);
    }),
  );
  for (const section of ['projects', 'experience'] as const) {
    const seen = new Set<string>();
    for (const t of d[section]) {
      const src = p[section].find((e) => e.id === t.id);
      if (!src || seen.has(t.id)) {
        add(`${section}.${t.id}`, src ? 'listed twice' : 'unknown entry');
        continue;
      }
      seen.add(t.id);
      t.bullets.forEach((b, i) => {
        const where = `${t.id}.${i}`,
          cited = src.bullets.filter((f) => b.sources.includes(f.id));
        if (!cited.length || cited.length !== new Set(b.sources).size)
          return add(where, 'cites a fact that does not belong to this entry');
        unsupported(b.text, `${entryText(src)}\n${cited.map((f) => f.text).join('\n')}`).forEach((x) => add(where, x));
      });
    }
    // Projects may be left out. A job may not: a gap in work history misleads the employer.
    if (section === 'experience')
      for (const e of p.experience)
        if (!d.experience.some((t) => t.id === e.id && t.bullets.length) && e.bullets.length)
          add(`experience.${e.id}`, 'this job is missing, and every job must stay on the resume');
  }
  return issues;
}

/** Replace only what failed with the user's own wording. The result always validates. */
export function repair(d: Draft, p: Profile): Draft {
  const bad = new Set(validateDraft(d, p).map((i) => i.where));
  const own = new Map(
    p.skills.flatMap((g) => g.items.map((i) => [i.toLowerCase(), { group: g.group, item: i }] as const)),
  );
  const wanted = d.skills
    .flatMap((g) => g.items)
    .map((i) => own.get(i.toLowerCase()))
    .filter((x) => !!x);
  const groups = new Map<string, string[]>();
  for (const w of wanted) {
    const g = groups.get(w.group) ?? [];
    if (!g.includes(w.item)) g.push(w.item);
    groups.set(w.group, g);
  }
  const fix = (section: 'projects' | 'experience'): TailoredEntry[] =>
    p[section].flatMap((src) => {
      const t = d[section].find((e) => e.id === src.id);
      const original = () =>
        section === 'experience'
          ? [{ id: src.id, bullets: src.bullets.map((f) => ({ text: f.text, sources: [f.id] })) }]
          : [];
      if (!t) return original();
      const used = new Set<string>();
      const bullets = t.bullets.flatMap((b, i) => {
        if (!bad.has(`${src.id}.${i}`)) {
          b.sources.forEach((x) => used.add(x));
          return [b];
        }
        return src.bullets
          .filter((f) => b.sources.includes(f.id) && !used.has(f.id))
          .map((f) => {
            used.add(f.id);
            return { text: f.text, sources: [f.id] };
          });
      });
      return bullets.length ? [{ id: src.id, bullets }] : original();
    });
  return {
    summary: bad.has('summary') ? p.summary : d.summary,
    projects: fix('projects'),
    experience: fix('experience'),
    skills: groups.size ? [...groups].map(([group, items]) => ({ group, items })) : p.skills,
  };
}
