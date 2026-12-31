import type { Draft, Profile } from '../src/resume/profile.ts';

export const KINDS = ['code', 'demo', 'photo', 'certificate', 'course', 'person'] as const;
export type Kind = (typeof KINDS)[number];
export interface Proof {
  id: number;
  /** The id of the resume line it backs up. */
  fact: string;
  kind: Kind;
  label: string;
  url: string | null;
}
const HOME = /^(?:localhost|.*\.(?:local|internal|localhost|test)|\[.*\]|\d+(?:\.\d+){3})$/i;
/** A public web address, or null. Names and passwords inside an address are never let through. */
export function publicUrl(text: string): string | null {
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z\d+.-]*:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || HOME.test(u.hostname) || !u.hostname.includes('.'))
    return null;
  return u.href;
}
const PRIVATE = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
  /\b[ABCEGHJ-NPRSTVXY]\d[A-Z][ -]?\d[A-Z]\d\b/gi,
];
/** Takes emails, phone numbers and postal codes out of anything a stranger could see. */
export const hide = (t: string): string => PRIVATE.reduce((s, r) => s.replace(r, '(hidden)'), t);
export interface Shown {
  text: string;
  where: string;
  proofs: { kind: Kind; label: string; url: string | null }[];
}
/** The lines of a resume that have proof the student chose to show, in the order of the resume. */
export function shown(draft: Draft, profile: Profile, chosen: Proof[]): Shown[] {
  const of = (sources: string[]) => chosen.filter((p) => sources.includes(p.fact)),
    entries = [...profile.projects, ...profile.experience];
  return [...draft.projects, ...draft.experience].flatMap((d) => {
    const e = entries.find((x) => x.id === d.id);
    if (!e) return [];
    return d.bullets.flatMap((b) => {
      const proofs = of(b.sources);
      return proofs.length
        ? [
            {
              text: hide(b.text),
              where: hide([e.title, e.org].filter(Boolean).join(', ')),
              proofs: proofs.map(({ kind, label, url }) => ({ kind, label: hide(label), url })),
            },
          ]
        : [];
    });
  });
}
