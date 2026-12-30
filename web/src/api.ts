import type { Job } from '../../src/core/types.ts';
import type { Application, Reminder, Suggestion } from '../../src/core/tracker.ts';
import type { Answers } from '../../src/fill/plan.ts';
import type { FillResult } from '../../src/fill/filler.ts';
import type { EmailStatus, SavedResume, Settings } from '../../src/core/app.ts';
import type { Assessment, Profile } from '../../src/resume/profile.ts';

export type { Answers, Profile, Settings };
export type JobRow = Omit<Job, 'description'> & { placeUnclear: boolean; score: number | null; estimate: number | null; appliedAt: number | null };
export type JobFull = Job & { score: number | null; estimate: number | null; appliedAt: number | null; assessment: Assessment | null; resume: SavedResume | null; tailoring: boolean; fill: FillResult | null };
export interface State { profile: Profile | null; settings: Settings; scanning: boolean; email: EmailStatus | null; checkingEmail: boolean; answers: Answers; autostart: boolean | null; lastScan: { at: number; matched: number; added: number; errors: string[] } | null; pending: { kind: string; count: number; nextAt: number }[] }

export interface Tracked { applications: Application[]; reminders: Reminder[]; suggestions: Suggestion[] }
export type { Application };

const token = document.querySelector<HTMLMetaElement>('meta[name=token]')!.content;
async function call(method: string, path: string, body?: BodyInit): Promise<Response> {
  const r = await fetch(`/api${path}`, { method, body, headers: { 'x-token': token } }).catch(() => { throw new Error('JobPilot is not running. Start it again, then reload this page.'); });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'Something went wrong');
  return r;
}
export const get = async <T,>(path: string): Promise<T> => (await call('GET', path)).json();
export const send = async <T,>(method: string, path: string, data: unknown = {}): Promise<T> => (await call(method, path, data instanceof Blob ? data : JSON.stringify(data))).json();
export const pdf = async (id: number): Promise<Blob> => (await call('GET', `/jobs/${id}/resume.pdf`)).blob();
