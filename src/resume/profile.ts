export interface Fact {
  id: string;
  text: string;
}
export interface Entry {
  id: string;
  title: string;
  org: string;
  dates: string;
  note: string;
  bullets: Fact[];
}
export interface Profile {
  contact: { name: string; email: string; phone: string; location: string; links: string[] };
  summary: string;
  education: { id: string; degree: string; school: string; dates: string; details: string[] }[];
  skills: { group: string; items: string[] }[];
  projects: Entry[];
  experience: Entry[];
}
export interface TailoredBullet {
  text: string;
  sources: string[];
}
export interface TailoredEntry {
  id: string;
  bullets: TailoredBullet[];
}
/** What the model may write. Names, titles, employers, dates and education are absent on purpose: code copies them. */
export interface Draft {
  summary: string;
  skills: { group: string; items: string[] }[];
  projects: TailoredEntry[];
  experience: TailoredEntry[];
}

const str = { type: 'string' },
  strs = { type: 'array', items: str };
export const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
export const list = (items: unknown) => ({ type: 'array', items });
const skills = list(obj({ group: str, items: strs }));
const importedEntry = obj({ title: str, org: str, dates: str, note: str, bullets: strs });

export const importSchema = obj({
  contact: obj({ name: str, email: str, phone: str, location: str, links: strs }),
  summary: str,
  education: list(obj({ degree: str, school: str, dates: str, details: strs })),
  skills,
  projects: list(importedEntry),
  experience: list(importedEntry),
});
const tailoredEntry = obj({ id: str, bullets: list(obj({ text: str, sources: strs })) });
export const draftSchema = obj({
  summary: str,
  skills,
  projects: list(tailoredEntry),
  experience: list(tailoredEntry),
});
export const assessmentSchema = obj({
  score: { type: 'integer', minimum: 0, maximum: 100 },
  reasons: strs,
  gaps: strs,
  keywords: list(obj({ term: str, required: { type: 'boolean' } })),
});

const score = { type: 'integer', minimum: 0, maximum: 100 };
export const estimateSchema = obj({ jobs: list(obj({ id: { type: 'integer' }, score })) });

export interface Assessment {
  score: number;
  reasons: string[];
  gaps: string[];
  keywords: { term: string; required: boolean }[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const s = (v: unknown, max = 2000) => {
  if (typeof v !== 'string' || v.length > max) throw new Error('Invalid profile text');
  return v.trim();
};
const arr = (v: unknown) => {
  if (!Array.isArray(v) || v.length > 100) throw new Error('Invalid profile list');
  return v as unknown[];
};
const o = (v: unknown) => {
  if (!isObj(v)) throw new Error('Invalid profile');
  return v;
};
const lines = (v: unknown) =>
  arr(v)
    .map((x) => s(x))
    .filter(Boolean);

/** Check untrusted input and assign any missing fact IDs. Existing IDs are kept, so saved resumes still trace back. */
export function normalizeProfile(input: unknown): Profile {
  const p = o(input),
    c = o(p.contact),
    used = new Set<string>();
  const id = (prefix: string, given?: unknown): string => {
    if (typeof given === 'string' && /^[a-z]+\d+$/.test(given) && !used.has(given)) {
      used.add(given);
      return given;
    }
    let n = 1;
    while (used.has(prefix + n) || reserved.has(prefix + n)) n++;
    used.add(prefix + n);
    return prefix + n;
  };
  const reserved = new Set(
    JSON.stringify(p)
      .match(/"id":"[a-z]+\d+"/g)
      ?.map((m) => m.slice(6, -1)),
  );
  const entries = (v: unknown, prefix: string): Entry[] =>
    arr(v).map((raw) => {
      const e = o(raw);
      return {
        id: id(prefix, e.id),
        title: s(e.title),
        org: s(e.org),
        dates: s(e.dates),
        note: s(e.note),
        bullets: arr(e.bullets)
          .map((b) =>
            typeof b === 'string' ? { id: id('f'), text: s(b) } : { id: id('f', o(b).id), text: s(o(b).text) },
          )
          .filter((b) => b.text),
      };
    });
  const profile: Profile = {
    contact: { name: s(c.name), email: s(c.email), phone: s(c.phone), location: s(c.location), links: lines(c.links) },
    summary: s(p.summary),
    education: arr(p.education).map((raw) => {
      const e = o(raw);
      return {
        id: id('d', e.id),
        degree: s(e.degree),
        school: s(e.school),
        dates: s(e.dates),
        details: lines(e.details),
      };
    }),
    skills: arr(p.skills).map((raw) => ({ group: s(o(raw).group), items: lines(o(raw).items) })),
    projects: entries(p.projects, 'p'),
    experience: entries(p.experience, 'e'),
  };
  if (!profile.contact.name) throw new Error('Your name is required');
  return profile;
}
