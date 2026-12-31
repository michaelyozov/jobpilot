import type { TestContext } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Listing } from '../../src/core/types.ts';
import { makeApp } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import { Desk } from '../server/desk.ts';
import { FakeModel } from './people.ts';
import { takeScan } from '../server/store.ts';

export const ORIGIN = 'http://localhost:4400',
  LIST = { id: 'coawp', name: 'coawp.com' };
export const listing = (n: number, more: Partial<Listing> = {}): Listing => ({
  source: 'coawp',
  company: `Company ${n}`,
  title: `Developer Intern ${n}`,
  url: `https://jobs.example.com/job/${n}`,
  locations: ['Toronto, ON'],
  kind: 'internship',
  terms: ['Summer 2027'],
  degrees: [],
  lengths: [],
  category: null,
  postedAt: Date.UTC(2026, 11, 1 + (n % 25)),
  ...more,
});
export type Send = (
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<{ status: number; data: any; headers: Headers }>;
export async function engine(t: TestContext, extra: Record<string, unknown> = {}, limit?: number) {
  const db = await openDb(),
    logos = mkdtempSync(join(tmpdir(), 'workterm-'));
  let clock = new Date('2026-12-30T15:00:00Z');
  t.after(async () => {
    await db.close();
    rmSync(logos, { recursive: true });
  });
  const model = new FakeModel(),
    desk = new Desk({ db, model, now: () => clock, ...(limit !== undefined && { limit }), log: () => {} });
  const app = makeApp({ db, logos, desk, now: () => clock, webOrigins: [ORIGIN], ...extra } as Parameters<
    typeof makeApp
  >[0]);
  /** One browser, with its own cookies. */
  const browser = (): Send => {
    let cookie = '';
    return async (method, path, body, headers = {}) => {
      const form = body instanceof FormData,
        r = await app.request(path, {
          method,
          headers: {
            ...(cookie ? { cookie } : {}),
            ...(method !== 'GET' ? { origin: ORIGIN } : {}),
            ...(body && !form ? { 'content-type': 'application/json' } : {}),
            ...headers,
          },
          ...(body !== undefined && { body: form ? body : JSON.stringify(body) }),
        });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0]!;
      const type = r.headers.get('content-type') ?? '';
      return {
        status: r.status,
        data: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()),
        headers: r.headers,
      };
    };
  };
  const person = async (name: string) => {
    const send = browser(),
      r = await send('POST', '/account', { email: `${name}@example.com`, password: 'correct horse battery' });
    if (r.status !== 200) throw new Error(JSON.stringify(r.data));
    return send;
  };
  const scan = (list: Listing[], source = LIST) => {
    clock = new Date(clock.getTime() + 3_600_000);
    return takeScan(db, source, list, clock);
  };
  return {
    db,
    app,
    logos,
    model,
    desk,
    browser,
    person,
    scan,
    now: () => clock,
    pass: (ms: number) => {
      clock = new Date(clock.getTime() + ms);
    },
  };
}
