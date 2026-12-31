import type { Profile } from '../../src/resume/profile.ts';
import type { Requirement } from './facts.ts';
import { answers, linesOf, read, type Line, type Proof } from './parts.ts';
import { NOTHING_SAID, type Setup } from './setup.ts';
import { SKILLS } from './skills.ts';

export { linesOf, type Line, type Proof };
/** 'check' means nothing fails, but the resume and the setup can't answer all of it. */
export type State = 'have' | 'partly' | 'check' | 'none' | 'judge';
export interface Row extends Requirement {
  state: State;
  proof: Proof[];
  /** What clearly isn't there. */
  missing: string[];
  /** What nobody can know yet, in a few plain words each. */
  check: string[];
}
/** Compare each requirement with the resume. Every "have it" points at a real line, and nothing is inferred. */
export const match = (
  requirements: Requirement[],
  p: Profile,
  setup: Setup = NOTHING_SAID,
  now: Date = new Date(),
): Row[] => matcher(p, setup, now)(requirements);
/** The same for many jobs: the resume is read only once. */
export function matcher(
  p: Profile,
  setup: Setup = NOTHING_SAID,
  now: Date = new Date(),
): (requirements: Requirement[]) => Row[] {
  const me = read(p, setup, now);
  return (requirements) =>
    requirements.map((r) => {
      const parts = answers(r, me),
        yes = parts.filter((x) => x.answer === 'yes'),
        no = parts.filter((x) => x.answer === 'no'),
        ask = parts.filter((x) => x.answer === 'ask');
      const state: State = !parts.length
        ? 'judge'
        : no.length
          ? yes.length
            ? 'partly'
            : 'none'
          : ask.length
            ? 'check'
            : 'have';
      const proof: Proof[] = [];
      for (const x of yes.flatMap((y) => y.proof)) {
        const same = proof.find((y) => y.text === x.text && y.where === x.where);
        if (!same) proof.push({ ...x, for: [...x.for] });
        else same.for.push(...x.for.filter((s) => !same.for.includes(s)));
      }
      return {
        ...r,
        state,
        proof,
        missing: [...new Set(no.flatMap((x) => x.missing ?? [x.name]))],
        check: [...new Set(ask.map((x) => x.name))],
      };
    });
}
/** Citizenship and permits must never change the order of jobs, so ordering uses the setup without them. */
export const forOrder = (setup: Setup): Setup => ({ ...setup, status: null });
export const tally = (rows: Pick<Row, 'state'>[]): { met: number; of: number } => ({
  met: rows.filter((r) => r.state === 'have').length,
  of: rows.filter((r) => r.state !== 'judge').length,
});
export const knownSkill = (s: string): boolean => SKILLS.some((x) => x.name === s);
