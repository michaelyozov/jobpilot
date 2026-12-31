/** Apart from the tracker, so the pages can use the names without its code. */
export const STAGES = ['applied', 'assessment', 'interview', 'offer', 'rejected', 'withdrawn'] as const;
export type Stage = typeof STAGES[number];
