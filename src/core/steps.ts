import type { JobStatus } from './types.ts';

/** What the one main button on a job does next. */
export type Step = 'add' | 'reading' | 'make' | 'making' | 'check' | 'open' | 'applied';
export interface Progress { status: JobStatus; described: boolean; resumeAt: number | null; checkedAt: number | null; working: 'describe' | 'score' | 'tailor' | null; filled: boolean }

export function nextStep(p: Progress): Step | null {
  if (['applied', 'skipped', 'closed', 'filtered'].includes(p.status)) return null;
  if (p.working === 'tailor') return 'making';
  // Tied to one version of the resume, so making it again means reading it again.
  if (p.resumeAt !== null) return p.checkedAt !== p.resumeAt ? 'check' : p.filled ? 'applied' : 'open';
  if (p.described) return 'make';
  return p.working === 'describe' ? 'reading' : 'add';
}
