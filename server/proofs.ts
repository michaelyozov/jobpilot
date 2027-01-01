import type { Draft, Profile } from '../src/resume/profile.ts';

export const KINDS = ['code', 'demo', 'photo', 'certificate', 'course', 'person'] as const;
export type Kind = (typeof KINDS)[number];
export interface Proof {
  id: number;
  /** The id of the resume line it backs up. */
  fact: string;
  /** What that line said when the proof was attached. Ids start again with a new resume, so the words are what count. */
  said: string;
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
const STREET =
  'Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Boulevard|Blvd|Crescent|Cres|Lane|Ln|Court|Ct|Way|Place|Pl|Terrace|Trail|Circle|Parkway|Pkwy';
const PRIVATE = [
  /[\w.+-]+(?:@|%40|\s?\(at\)\s?|\s?\[at\]\s?)[\w-]+(?:\.[\w-]+)+/gi,
  // Any number that starts with a country code.
  /\+\d[\d\s().-]{6,}\d/g,
  new RegExp(String.raw`\b\d{1,5}[A-Za-z]?\s+(?:[A-Z][\w'’.-]*\s+){1,3}(?:${STREET})\b\.?`, 'g'),
  /\b\d{1,5}\s+[a-z]+\s+(?:street|avenue|boulevard|crescent)\b/gi,
  /(?<![\p{L}\d])(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\p{L}\d])/gu,
  /\b[ABCEGHJ-NPRSTVXY]\d[A-Z][ -]?\d[A-Z]\d\b/gi,
];
/** Takes emails, phone numbers and postal codes out of anything a stranger could see. */
export const hide = (t: string): string => PRIVATE.reduce((s, r) => s.replace(r, '(hidden)'), t);
export interface Shown {
  text: string;
  where: string;
  proofs: { kind: Kind; label: string; url: string | null }[];
}
/** Whether a link gives away an email or a phone number, like mailto pages and chat links do. */
export const telling = (url: string): boolean => {
  let plain = url;
  try {
    plain = decodeURIComponent(url);
  } catch {
    // A stray % is fine. The address is checked as it is.
  }
  return hide(plain) !== plain;
};
/** What a line of a resume says, by its id. */
export function saidBy(profile: Profile, fact: string): string | null {
  const entries = [...profile.projects, ...profile.experience];
  return entries.flatMap((e) => e.bullets).find((b) => b.id === fact)?.text ?? null;
}
/** Where a proof belongs on this resume: the line with the same words, whatever its id is now. Null when no line says that any more. */
export function belongs(profile: Profile, p: Pick<Proof, 'fact' | 'said'>): string | null {
  if (!p.said) return null;
  if (saidBy(profile, p.fact) === p.said) return p.fact;
  const entries = [...profile.projects, ...profile.experience];
  return entries.flatMap((e) => e.bullets).find((b) => b.text === p.said)?.id ?? null;
}
/** The lines of a resume that have proof the student chose to show, in the order of the resume. */
export function shown(draft: Draft, profile: Profile, chosen: Proof[]): Shown[] {
  const placed = chosen.flatMap((p) => {
      const fact = belongs(profile, p);
      return fact && !(p.url && telling(p.url)) ? [{ ...p, fact }] : [];
    }),
    of = (sources: string[]) => placed.filter((p) => sources.includes(p.fact)),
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
