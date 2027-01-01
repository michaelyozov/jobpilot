import type { InferResponseType } from 'hono/client';
import type { api, Profile } from './api.ts';

export type Starter = InferResponseType<(typeof api)['starters']['$get'], 200>[number];
export type StarterLines = InferResponseType<(typeof api)['starters']['$post'], 200>;
/** A line on its way to their resume. Nothing here is saved until they say so. */
export interface Draft {
  /** As it came. They can go back to it. */
  was: string;
  text: string;
  /** What they typed that it came from. */
  from: string[];
  keep: boolean;
}
/** A shorter line can replace an earlier one, but never one they changed by hand, if its words are still theirs. */
export function merged(old: Draft[], fresh: StarterLines['lines'], answers: string[]): Draft[] {
  const said = answers.join('\n'),
    mine = old.filter((l) => l.keep && l.text !== l.was && l.from.every((f) => said.includes(f))),
    taken = new Set(mine.flatMap((l) => l.from));
  return [
    ...mine,
    ...fresh
      .filter((l) => !l.from.some((f) => taken.has(f)))
      .map((l) => ({ was: l.text, text: l.text, from: l.from, keep: true })),
  ].slice(0, 3);
}
type Entry = Omit<Profile['projects'][number], 'id' | 'bullets'> & {
  id?: string;
  bullets: { id?: string; text: string }[];
};
type Mine = Omit<Profile, 'projects' | 'experience'> & { projects: Entry[]; experience: Entry[] };
const NEW: Mine = {
  contact: { name: '', email: '', phone: '', location: '', links: [] },
  summary: '',
  education: [],
  skills: [],
  projects: [],
  experience: [],
};
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/**
 * Their profile with these lines in it. Everything else stays as it is. Lines for the same thing join it, and a line
 * that is already there isn't added again, so pressing save twice after a lost answer does no harm.
 */
export function joined(
  have: Profile | null,
  { name, section, title, lines }: { name: string; section: Starter['section']; title: string; lines: string[] },
): Mine {
  const p: Mine = have ?? NEW,
    old = p[section].find((e) => same(e.title, title)),
    fresh = lines.filter((l, i) => lines.indexOf(l) === i && !old?.bullets.some((b) => same(b.text, l))),
    bullets = fresh.map((text) => ({ text }));
  return {
    ...p,
    contact: { ...p.contact, name: p.contact.name || name },
    [section]: old
      ? p[section].map((e) => (e === old ? { ...e, bullets: [...e.bullets, ...bullets] } : e))
      : [...p[section], { title, org: '', dates: '', note: '', bullets }],
  };
}
export const howMany = (p: Pick<Mine, 'projects' | 'experience'>) =>
  [...p.projects, ...p.experience].reduce((n, e) => n + e.bullets.length, 0);
