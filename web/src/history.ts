import type { Tracked } from './api.ts';
import { STAGES, type Stage } from '../../src/core/stages.ts';

export type App = Tracked['applications'][number];
export const ORDERS = { changed: 'Last change', newest: 'Newest first', oldest: 'Oldest first', company: 'Company, A to Z', stage: 'Stage' } as const;
export const SINCE = { '': 'Any time', '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;
export interface Sift { shape: 'board' | 'list'; order: keyof typeof ORDERS; stage: '' | Stage; since: keyof typeof SINCE; find: string }
export const EVERYTHING: Sift = { shape: 'board', order: 'changed', stage: '', since: '', find: '' };
export function readSift(saved: string | null): Sift {
  try { const v = JSON.parse(saved ?? '{}'); return { shape: v?.shape === 'list' ? 'list' : 'board', order: Object.hasOwn(ORDERS, v?.order) ? v.order : 'changed', stage: STAGES.includes(v?.stage) ? v.stage : '', since: Object.hasOwn(SINCE, v?.since) ? v.since : '', find: '' }; } catch { return { ...EVERYTHING }; }
}
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const ORDER: Record<Sift['order'], (a: App, b: App) => number> = {
  changed: (a, b) => b.updatedAt - a.updatedAt, newest: (a, b) => b.appliedAt - a.appliedAt, oldest: (a, b) => a.appliedAt - b.appliedAt,
  company: (a, b) => a.company.localeCompare(b.company, undefined, { sensitivity: 'base' }), stage: (a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage),
};
export function sift(apps: App[], s: Sift, now: number): App[] {
  const words = plain(s.find).split(/\s+/).filter(Boolean);
  return apps.filter((a) => (!s.stage || a.stage === s.stage) && (!s.since || a.appliedAt >= now - Number(s.since) * 86_400_000) && words.every((w) => plain(`${a.company} ${a.title}`).includes(w)))
    .sort((a, b) => ORDER[s.order](a, b) || b.appliedAt - a.appliedAt || a.jobId - b.jobId);
}
/** How many applications went out in each week, this week first. Weeks start on Monday, on his clock. */
export function weeks(apps: App[], now: number, many = 8): { from: number; count: number }[] {
  const d = new Date(now), monday = (back: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7 - 7 * back).getTime();
  return Array.from({ length: many }, (_, i) => ({ from: monday(i), count: apps.filter((a) => a.appliedAt >= monday(i) && a.appliedAt < monday(i - 1)).length }));
}
