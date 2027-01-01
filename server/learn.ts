/**
 * What should I learn next? MICHAEL WRITES THIS ONE. It is empty on purpose, and the app says "Coming soon".
 *
 * Section 3, feature 4 of prompts/workterm-plan.md describes it, and names a method. Skip that part to find it yourself. `npm run learn` runs its tests, which fail until it's
 * written. When they pass, set READY to true and the screen shows real numbers.
 */
export const READY = false;
export interface OpenJob {
  id: number;
  /** Skills this job needs that the student hasn't shown. Never empty. */
  missing: string[];
}
export interface Step {
  skill: string;
  /** The jobs that learning this one completes, once the steps before it are learned too. */
  jobs: number[];
}
export function learnNext(_jobs: OpenJob[], _most = 5): Step[] {
  throw new Error('Not written yet');
}
