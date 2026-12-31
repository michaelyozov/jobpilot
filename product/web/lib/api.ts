import { hc, type InferResponseType } from 'hono/client';
import type { App } from '../../server/app.ts';

/** Types come straight from the engine, so the two can't disagree. */
export const connect = (base: string, headers?: Record<string, string>) => hc<App>(base, { headers });
export const api = connect('/api');
type Api = typeof api;
export type JobList = InferResponseType<Api['jobs']['$get'], 200>;
export type JobCard = JobList['jobs'][number];
export type Job = InferResponseType<Api['jobs'][':id']['$get'], 200>;
export type SavedProfile = InferResponseType<Api['profile']['$get'], 200>;
export type Profile = NonNullable<SavedProfile>['profile'];
export type Reading = InferResponseType<Api['profile']['reading']['$get'], 200>;
export type MyResume = InferResponseType<Api['jobs'][':id']['resume']['$get'], 200>;
export type MyLetter = InferResponseType<Api['jobs'][':id']['letter']['$get'], 200>;
export type Tracked = InferResponseType<Api['applications']['$get'], 200>;
export type Application = Tracked['all'][number];
export type Setup = InferResponseType<Api['setup']['$get'], 200>['setup'];
export type Me = InferResponseType<Api['me']['$get'], 200>;

/** What to say when something fails, in the engine's own words when it has any. */
export class Trouble extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
interface Answer {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
type Good<R extends Answer> = Exclude<Awaited<ReturnType<R['json']>>, { problem: string }>;
export async function take<R extends Answer>(asked: Promise<R>): Promise<Good<R>> {
  let r: R;
  try {
    r = await asked;
  } catch {
    throw new Trouble('Can’t reach Workterm. Check your connection and try again.', 0);
  }
  if (r.ok) return (await r.json()) as Good<R>;
  const said = (await r.json().catch(() => null)) as { problem?: string } | null;
  throw new Trouble(said?.problem ?? 'Workterm can’t do that right now. Try again in a minute.', r.status);
}
