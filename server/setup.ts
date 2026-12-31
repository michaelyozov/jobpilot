import { z } from '@hono/zod-openapi';

/**
 * What a person told us about themselves, once. Everything can be left out, and nothing is ever guessed.
 * `status` stays on their account: it is never sent to the AI and never changes the order of jobs.
 */
export const Setup = z
  .object({
    /** Year of study right now. */
    year: z.number().int().min(1).max(6).nullable(),
    /** Month they expect to finish, like "2029-04". */
    graduates: z
      .string()
      .regex(/^20\d\d-(0[1-9]|1[0-2])$/)
      .nullable(),
    /** In a formal co-op program at their school. */
    coop: z.boolean().nullable(),
    /** Terms they are free, like "Summer 2027". Empty means they haven't said. */
    terms: z.array(z.string().regex(/^(Winter|Summer|Fall) 20\d\d$/)).max(12),
    /** Lengths they can work, in months. Empty means they haven't said. */
    months: z.array(z.number().int().min(1).max(24)).max(12),
    /** Areas they can work in, by the names in areas.ts. "Remote" is one of them. Empty means they haven't said. */
    places: z.array(z.string().max(40)).max(20),
    status: z.enum(['citizen', 'resident', 'permit', 'other']).nullable(),
    /** Languages they can work in, like "English". Empty means they haven't said. */
    languages: z.array(z.string().max(40)).max(20),
    /** A driver's licence that lets them drive alone. */
    licence: z.boolean().nullable(),
  })
  .openapi('Setup');
export type Setup = z.infer<typeof Setup>;
export const NOTHING_SAID: Setup = {
  year: null,
  graduates: null,
  coop: null,
  terms: [],
  months: [],
  places: [],
  status: null,
  languages: [],
  licence: null,
};

/** The parts one requirement can have. Each is checked by itself. */
export const PARTS = [
  'skill',
  'subject', // the field of study
  'years', // years of experience
  'level', // bachelor's, master's, "expert"
  'year', // year of study
  'program', // a co-op program, full time enrolment
  'grades',
  'status', // citizenship or permit
  'clearance',
  'licence',
  'language',
  'dates', // graduation or availability
  'length',
  'place',
] as const;
export type PartKind = (typeof PARTS)[number];
/** 'yes' and 'no' need something the person really said. Everything else is 'ask'. */
export interface Part {
  kind: PartKind;
  /** The part in a few plain words, like "3 years of Python" or "third or fourth year". */
  name: string;
  answer: 'yes' | 'no' | 'ask';
}

/** One reason a job may not be possible, with the exact sentence it came from. */
export const Reason = z
  .object({
    kind: z.enum(PARTS),
    /** Finishes "it needs …" or "check …", like "third or fourth year". */
    name: z.string(),
    answer: z.enum(['no', 'ask']),
    quote: z.string(),
  })
  .openapi('Reason');
export type Reason = z.infer<typeof Reason>;
/** 'can': nothing found against it. 'check': something is unknown. 'cannot': at least one firm requirement clearly fails. */
export const Verdict = z
  .object({ answer: z.enum(['can', 'check', 'cannot']), reasons: z.array(Reason) })
  .openapi('Verdict');
export type Verdict = z.infer<typeof Verdict>;
