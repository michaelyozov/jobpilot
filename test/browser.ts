// Runs the real server and the real pages with invented data and a pretend model. Nothing leaves this computer.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Browser, BrowserContextOptions, Page } from 'playwright';
import { launch } from '../src/resume/render.ts';
import { App, DEFAULTS } from '../src/core/app.ts';
import { createApi } from '../src/server.ts';
import { normalizeProfile } from '../src/resume/profile.ts';
import type { FillInput, FillResult } from '../src/fill/filler.ts';
import type { HttpClient, Listing } from '../src/core/types.ts';

export const RESUME = `Sam Lee\nsam@example.com\n555-0100\nToronto ON\nComputer science student who builds software.\nExample University, BSc Computer Science, Expected Apr 2029\nFlashcards, 2026, Built with Java\nBuilt a flashcard app in Java with CSV import.\nAdded tests for the import code.\nCrew Chief, Paving Co, Summer 2026\nLed a small crew and completed 40 jobs.\nJava, Python (pandas, NumPy), Git`;
const imported = { contact: { name: 'Sam Lee', email: 'sam@example.com', phone: '555-0100', location: 'Toronto ON', links: [] }, summary: 'Computer science student who builds software.',
  education: [{ degree: 'BSc Computer Science', school: 'Example University', dates: 'Expected Apr 2029', details: [] }], skills: [{ group: 'Languages', items: ['Java', 'Python (pandas, NumPy)', 'Git'] }],
  projects: [{ title: 'Flashcards', org: '', dates: '2026', note: 'Built with Java', bullets: ['Built a flashcard app in Java with CSV import.', 'Added tests for the import code.'] }],
  experience: [{ title: 'Crew Chief', org: 'Paving Co', dates: 'Summer 2026', note: '', bullets: ['Led a small crew and completed 40 jobs.'] }] };
export const PROFILE = normalizeProfile(imported);
export const DRAFT = { summary: PROFILE.summary, skills: PROFILE.skills, projects: [{ id: 'p1', bullets: [{ text: 'Built a Java flashcard app with CSV import.', sources: ['f1'] }] }], experience: [{ id: 'e1', bullets: [{ text: 'Led a small crew and completed 40 jobs.', sources: ['f3'] }] }] };
export const RATING = { score: 82, reasons: ['Uses Java every day'], gaps: ['Asks for Rust'], keywords: [{ term: 'Java', required: true }, { term: 'Rust', required: false }] };
export const FILLED: FillResult = { url: 'https://jobs.lever.co/x/1/apply', filled: [{ label: 'Name', value: 'Sam Lee' }], left: [{ label: 'Why us?', why: 'No saved answer', required: true, savable: true }, { label: 'Gender', why: 'Personal or legal question', required: false, savable: false }] };

export const listing = (n: number, o: Partial<Listing> = {}): Listing => ({ source: 't', company: `Company ${n}`, title: `Software Intern ${n}`, url: `https://jobs.lever.co/x/${n}`, locations: ['Toronto, ON, Canada'], kind: 'internship', terms: ['Summer 2027'], degrees: [], category: 'Software', postedAt: Date.UTC(2026, 10, 1) + n, ...o });
export const about = (n: number) => `Company ${n} is hiring. Software Intern ${n}: build Java tools with our team in Toronto this summer.`;

let shared: Promise<Browser> | null = null;
export const closeBrowser = async () => { await (await shared)?.close(); };

export interface Screen { app: App; page: Page; url: string; server: ReturnType<typeof createApi>['server']; opened: string[]; asked: string[]; rated: (n: number, score?: number, o?: Partial<Listing>) => number; unread: (n: number, o?: Partial<Listing>) => number }
export async function start(t: TestContext, o: { fresh?: boolean; seed?: (s: Pick<Screen, 'app' | 'rated' | 'unread'>) => void; context?: BrowserContextOptions; clipboard?: boolean; allowErrors?: RegExp; slowModel?: number; listings?: Listing[] } = {}): Promise<Screen> {
  const asked: string[] = [], opened: string[] = [];
  const model = { generate: async <T,>(r: { schema: any }) => {
    const p = r.schema.properties, kind = 'score' in p ? 'rate' : 'contact' in p ? 'import' : 'jobs' in p ? 'guess' : 'resume'; asked.push(kind); if (o.slowModel) await new Promise((x) => setTimeout(x, o.slowModel));
    return structuredClone(kind === 'rate' ? RATING : kind === 'import' ? { ...imported, summary: 'A keen student.' } : kind === 'guess' ? { jobs: [] } : DRAFT) as T; } };
  const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [{ id: 'fake', async *list() { yield* o.listings ?? []; } }], model, forms: { fill: async (_: number, i: FillInput) => { opened.push(`form ${i.url}`); return FILLED; } } });
  const rated: Screen['rated'] = (n, score = 82, x = {}) => { const { id } = app.store.upsertJob({ ...listing(n, x), description: about(n) }); app.store.db.prepare('UPDATE jobs SET score=?, assessment=? WHERE id=?').run(score, JSON.stringify({ ...RATING, score }), id); app.store.setStatus(id, 'scored'); return id; };
  const unread: Screen['unread'] = (n, x = {}) => { const { id } = app.store.upsertJob(listing(n, { url: `https://acme.wd3.myworkdayjobs.com/en-US/x/job/${n}`, ...x })); app.store.setStatus(id, 'needs_description', 'Only a person can open this page'); app.store.db.prepare('UPDATE jobs SET estimate=60 WHERE id=?').run(id); return id; };
  if (!o.fresh) { app.store.set('profile', PROFILE); app.store.set('lastScan', { at: Date.now(), matched: 0, added: 0, errors: [] }); app.store.set('settings', { ...DEFAULTS, dailyTailorLimit: 0 }); }
  o.seed?.({ app, rated, unread });
  const { server } = createApi(app); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); const stop = new AbortController(); void app.worker.run(stop.signal).catch(() => {});
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, browser = await (shared ??= launch());
  const context = await browser.newContext({ viewport: { width: 1440, height: 780 }, ...o.context }), problems: string[] = [];
  if (o.clipboard !== false) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
  // No page outside this computer is ever loaded.
  await context.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => { opened.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<title>Job page</title>' }); });
  const page = await context.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !o.allowErrors?.test(m.text())) problems.push(m.text()); });
  t.after(async () => { await context.close(); stop.abort(); server.closeAllConnections(); server.close(); assert.deepEqual(problems, [], 'the browser reported no errors'); });
  await page.goto(url);
  // SLOW=6 npm test runs the pages as if the computer were six times slower, which brings out tests that depend on timing.
  if (process.env.SLOW) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
  return { app, page, url, server, opened, asked, rated, unread };
}
export const until = async (ok: () => boolean | Promise<boolean>, what: string) => { for (let i = 0; i < 300; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 50)); } assert.fail(`Timed out waiting until ${what}`); };
