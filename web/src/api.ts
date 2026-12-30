import type { Job } from '../../src/core/types.ts';
import type { Row } from '../../src/core/db.ts';
import type { Step } from '../../src/core/steps.ts';
import type { Application, Reminder, Suggestion } from '../../src/core/tracker.ts';
import type { Answers } from '../../src/fill/plan.ts';
import type { FillResult } from '../../src/fill/filler.ts';
import type { Decision, EmailStatus, SavedResume, Settings } from '../../src/core/app.ts';
import type { Assessment, Profile } from '../../src/resume/profile.ts';

export type { Answers, Decision, Profile, Settings, Step, SavedResume, FillResult };
export type JobRow = Row & { placeUnclear: boolean; step: Step | null; logo: string | null };
export type JobFull = Job & { score: number | null; estimate: number | null; appliedAt: number | null; assessment: Assessment | null; resume: SavedResume | null; tailoring: boolean; fill: FillResult | null; logo: string | null };
export interface Draft { profile: Profile; unverified: string[] }
export interface State { profile: Profile | null; draft: Draft | null; settings: Settings; version: number; scanning: boolean; email: EmailStatus | null; checkingEmail: boolean; answers: Answers; autostart: boolean | null;
  lastScan: { at: number; matched: number; added: number; errors: string[] } | null; pending: { kind: string; count: number; nextAt: number }[] }
export type Tracked = { applications: (Application & { logo: string | null })[]; reminders: Reminder[]; suggestions: Suggestion[] };
export type { Application };

const token = document.querySelector<HTMLMetaElement>('meta[name=token]')!.content;
export class Offline extends Error {}
async function call(method: string, path: string, body?: BodyInit, keepalive = false): Promise<Response> {
  const r = await fetch(`/api${path}`, { method, body, keepalive, headers: { 'x-token': token } }).catch(() => { throw new Offline('JobPilot isn’t running. Start it again, then reload this page.'); });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'Something went wrong. Try again.');
  return r;
}
export const get = async <T,>(path: string): Promise<T> => (await call('GET', path)).json();
export const send = async <T,>(method: string, path: string, data: unknown = {}, keepalive = false): Promise<T> => (await call(method, path, data instanceof Blob ? data : JSON.stringify(data), keepalive)).json();
export const pdf = async (id: number): Promise<Blob> => (await call('GET', `/jobs/${id}/resume.pdf`)).blob();
