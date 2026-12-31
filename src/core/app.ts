import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HttpClient, ListingSource, SearchConfig } from './types.ts';
import { Store, UNLISTED } from './db.ts';
import { Permanent, Worker } from './worker.ts';
import { describeHandler, scan, type ScanResult } from './discovery.ts';
import { WORK_LENGTHS } from './lengths.ts';
import { matchListing } from './matching.ts';
import { providerFor } from './http.ts';
import type { Model } from './model.ts';
import { FormBrowser, sameQuestion, type FillInput, type FillResult } from '../fill/filler.ts';
import { formName, isPrivate, NO_ANSWERS, type Answers } from '../fill/plan.ts';
import { assess, estimate, tailor } from '../resume/tailor.ts';
import { Tracker } from './tracker.ts';
import { Logos, type LogoHttp } from '../logos/logos.ts';
import { ALERT_QUERY, alertSite, readAlert } from '../email/alerts.ts';
import { classify, matchApplication, nextStage, replyQueries } from '../email/replies.ts';
import { checkLogin, type OpenMailbox, type Secrets } from '../email/mailbox.ts';
import { htmlToText } from './text.ts';
import { plain } from './plain.ts';
import { renderPdf } from '../resume/render.ts';
import { fileText } from '../resume/extract.ts';
import { readsBack, screen, type Screening } from '../resume/screening.ts';
import type { Assessment, Draft, Profile } from '../resume/profile.ts';
import { profileText, type Issue } from '../resume/validate.ts';

export interface Settings { search: SearchConfig; scoreModel: string; tailorModel: string; autoTailorScore: number; dailyTailorLimit: number }
export const DEFAULTS: Settings = {
  search: { kinds: ['internship'], terms: [], places: [], remoteCountry: null, lengths: [], categories: [], degrees: [], titleKeywords: [], excludeCompanies: [], excludeTitleWords: [], boards: [] },
  scoreModel: 'haiku', tailorModel: 'opus', autoTailorScore: 70, dailyTailorLimit: 15,
};
/** The profile is saved with the resume so later profile edits don't change what was sent. */
export interface SavedResume { draft: Draft; profile: Profile; reverted: Issue[]; trimmed: number; screening: Screening; at: number; /** Claude's wording for lines where the user chose their own, so it can come back. */ mine?: Record<string, string> }
export type Decision = 'skip' | 'keep' | 'unkeep' | 'applied' | 'restore' | 'checked';
/** The user's own state for one job, saved before an action so it can be undone. */
interface Before { undo: number; jobId: number; job: Record<string, any>; rows: Record<string, Record<string, any>[]> }
const TRACKED = ['applications', 'stage_events', 'reminders', 'suggestions'];

export function checkSettings(v: any): Settings {
  const strings = (x: unknown, name: string) => { if (!Array.isArray(x) || x.length > 200 || x.some((y) => typeof y !== 'string' || y.length > 100)) throw new Error(`Invalid ${name}`); return [...new Set(x.map((y: string) => y.trim()).filter(Boolean))]; };
  const int = (x: unknown, max: number, name: string) => { if (!Number.isInteger(x) || (x as number) < 0 || (x as number) > max) throw new Error(`${name} must be from 0 to ${max}`); return x as number; };
  const model = (x: unknown) => { if (typeof x !== 'string' || !/^[a-z][\w.-]{0,60}$/i.test(x)) throw new Error('Invalid model name'); return x; };
  const q = v?.search ?? {};
  const boards = Array.isArray(q.boards) ? q.boards.map((b: any) => {
    if (!['greenhouse', 'lever', 'ashby'].includes(b?.provider) || typeof b.board !== 'string' || !/^[\w. -]{1,80}$/.test(b.board)) throw new Error('Invalid company board');
    return { provider: b.provider, board: b.board };
  }) : [];
  return {
    search: { kinds: strings(q.kinds, 'job types').filter((k) => k === 'internship' || k === 'full_time') as SearchConfig['kinds'], terms: strings(q.terms, 'terms'), places: strings(q.places, 'places'),
      remoteCountry: typeof q.remoteCountry === 'string' && q.remoteCountry.trim() ? q.remoteCountry.trim().slice(0, 60) : null, lengths: Array.isArray(q.lengths) ? WORK_LENGTHS.filter((n) => q.lengths.includes(n)) : [], categories: strings(q.categories, 'fields'), degrees: strings(q.degrees, 'degrees'),
      titleKeywords: strings(q.titleKeywords, 'keywords'), excludeCompanies: strings(q.excludeCompanies, 'companies'), excludeTitleWords: strings(q.excludeTitleWords, 'title words'), boards },
    scoreModel: model(v.scoreModel), tailorModel: model(v.tailorModel), autoTailorScore: int(v.autoTailorScore, 100, 'The match level'), dailyTailorLimit: int(v.dailyTailorLimit, 200, 'Daily limit'),
  };
}

/** Names a resume line by the facts behind it, so it survives reordering. */
export const lineKey = (sources: string[]): string => sources.join('+');
export interface EmailStatus { address: string; at: number | null; jobs: number; updates: number; error: string | null }
const HOUR = 3_600_000, QUIET = 2 * 60_000;
/** Rated, still in play, and rated with an older resume than the current one. */
const STALE = `score IS NOT NULL AND description IS NOT NULL AND rated_for<? AND status IN ('described','scored','tailored','ready','failed')`;
const sameJob = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export class App {
  tracker: Tracker; store: Store; logos: Logos; fills = new Map<number, FillResult>(); #forms: { fill(id: number, i: FillInput): Promise<FillResult> }; worker: Worker; model: Model;
  #http; #sources; #dir; #scanning: Promise<ScanResult> | null = null; #mail; #secrets; #checking: Promise<EmailStatus> | null = null; #notify;

  constructor(o: { dir: string; http: HttpClient; sources: ListingSource[]; model: Model; dbPath?: string; mail?: OpenMailbox; secrets?: Secrets; notify?: (text: string) => void; forms?: { fill(id: number, i: FillInput): Promise<FillResult> } }) {
    mkdirSync(join(o.dir, 'resumes'), { recursive: true, mode: 0o700 });
    this.#dir = o.dir; this.#http = o.http; this.#sources = o.sources; this.model = o.model;
    this.store = new Store(o.dbPath ?? join(o.dir, 'jobpilot.db'));
    this.tracker = new Tracker(this.store); this.#mail = o.mail; this.#secrets = o.secrets; this.#notify = o.notify ?? (() => {});
    this.logos = new Logos(this.store, o.http as HttpClient & LogoHttp, join(o.dir, 'logos'));
    this.#forms = o.forms ?? new FormBrowser(join(o.dir, 'browser'));
    this.worker = new Worker(this.store, { logos: () => this.#allLogos(), estimate: () => this.#estimate(), rerate: () => this.#rerate(), describe: describeHandler(this.store, o.http), score: (t) => this.#score(t.jobId!), tailor: (t) => this.#tailor(t.jobId!) },
      (t, error) => { if (t.kind === 'rerate') this.#rerateAfter = this.store.now() + HOUR; if (t.jobId) this.#failed(t.jobId, t.kind, plain(error)); });
  }

  get settings(): Settings { const s = this.store.get<Settings>('settings'); return s ? { ...DEFAULTS, ...s, search: { ...DEFAULTS.search, ...s.search } } : DEFAULTS; }
  get profile(): Profile | undefined { return this.store.get<Profile>('profile'); }
  /** Which resume ratings are made for. It goes up once he has stopped changing his resume. */
  get #version(): number { return this.store.get<number>('resumeVersion') ?? 0; }
  #rerateAfter = 0;
  saveProfile(p: Profile): void {
    // Contact details are never part of a rating, so a new phone number changes nothing.
    const facts = (x: Profile) => JSON.stringify({ ...x, contact: null }), old = this.profile;
    this.store.set('profile', p);
    if (old && facts(old) !== facts(p)) this.store.set('resumeChanged', this.store.now());
  }
  /** How many jobs still have a rating made for an older resume. */
  toRate(): number { return (this.store.db.prepare(`SELECT count(*) AS n FROM jobs WHERE ${STALE}`).get(this.#version) as { n: number }).n; }
  get scanning(): boolean { return this.#scanning !== null; }

  scan(): Promise<ScanResult> {
    if (!this.profile) throw new Error('Add your resume before scanning');
    return this.#scanning ??= scan(this.store, this.#http, this.#sources, this.settings.search, (id) => this.restart(id)).finally(() => { this.#scanning = null; this.tick(); });
  }

  /** Save settings and re-sort existing jobs under the new rules, leaving anything the user acted on alone. */
  saveSettings(input: unknown): void {
    const s = checkSettings(input);
    this.store.set('settings', s);
    for (const j of this.store.jobs()) {
      const v = matchListing(j, s.search);
      if (!v.ok && ['discovered', 'described', 'scored', 'needs_description', 'failed'].includes(j.status)) this.store.setStatus(j.id, 'filtered', v.reason);
      else if (v.ok && j.status === 'filtered') { if (this.store.unlisted(j.id)) this.store.setStatus(j.id, 'closed', UNLISTED); else this.restart(j.id); }
    }
  }

  get email(): EmailStatus | null { return this.store.get<EmailStatus | null>('email') ?? null; }
  get checkingEmail(): boolean { return this.#checking !== null; }
  async connectEmail(address: unknown, password: unknown): Promise<void> {
    if (!this.#mail || !this.#secrets) throw new Error('Email is not available here');
    const login = checkLogin(address, password);
    await (await this.#mail(login)).close();
    await this.#secrets.save(login);
    this.store.set('email', { address: login.address, at: null, jobs: 0, updates: 0, error: null } satisfies EmailStatus);
  }
  async disconnectEmail(): Promise<void> { if (this.email) await this.#secrets?.remove(this.email.address); this.store.set('email', null); }

  checkEmail(): Promise<EmailStatus> {
    const e = this.email; if (!e) throw new Error('Connect Gmail first');
    return this.#checking ??= this.#readMail(e.address).then((r) => ({ address: e.address, at: this.store.now(), ...r, error: null }), (x) => ({ ...e, at: this.store.now(), error: x instanceof Error ? x.message : String(x) }))
      .then((s) => { if (this.email?.address === s.address) this.store.set('email', s); return s; }).finally(() => { this.#checking = null; });
  }
  async #readMail(address: string): Promise<{ jobs: number; updates: number }> {
    const password = await this.#secrets!.load(address); if (!password) throw new Error('The app password is missing from Keychain. Connect Gmail again.');
    const box = await this.#mail!({ address, password }), name = this.settings.scoreModel, out = { jobs: 0, updates: 0 };
    const isNew = (id: string) => !this.store.db.prepare('SELECT 1 FROM emails WHERE id=?').get(id);
    // Recorded only after success, so a failed message is tried again next time.
    const seen = (id: string) => this.store.db.prepare('INSERT OR IGNORE INTO emails VALUES (?,?)').run(id, this.store.now());
    try {
      for (const h of await box.find(ALERT_QUERY)) {
        const site = alertSite(h.from); if (!site || !isNew(h.id)) continue;
        for (const a of await readAlert(this.model, name, site, (await box.read(h.uid)).html, h.at)) {
          if (!matchListing(a.listing, this.settings.search).ok) continue;
          const known = this.store.jobs().some((j) => sameJob(j.company) === sameJob(a.listing.company) && sameJob(j.title) === sameJob(a.listing.title));
          if (known) continue;
          const { id, isNew: added } = this.store.upsertJob(a.listing, a.key);
          if (added) { out.jobs++; this.store.setStatus(id, 'needs_description', `From your ${site} alert`); }
        }
        seen(h.id);
      }
      const apps = this.tracker.applications().filter((a) => !['rejected', 'withdrawn'].includes(a.stage));
      for (const q of replyQueries(apps)) for (const h of await box.find(q)) {
        if (!isNew(h.id) || !matchApplication(h, '', apps)) continue;
        const m = await box.read(h.uid), body = m.text || htmlToText(m.html), hit = matchApplication(h, body, apps)!;
        const r = await classify(this.model, name, hit.app, h, body), stage = nextStage(hit.app.stage, r.kind);
        if (stage) { this.tracker.suggest({ jobId: hit.app.jobId, stage, summary: r.summary.slice(0, 300), sender: h.from, subject: h.subject, at: h.at, sureOfJob: hit.sure }); out.updates++; this.#notify(`${hit.app.company}: ${r.summary.slice(0, 150)}`); }
        seen(h.id);
      }
      return out;
    } finally { await box.close(); }
  }

  get answers(): Answers { return { ...NO_ANSWERS, ...this.store.get<Answers>('answers') }; }
  saveAnswers(v: any): void {
    const s = (x: unknown) => typeof x === 'string' ? x.trim().slice(0, 3000) : '';
    this.store.set('answers', { country: s(v?.country), workCountries: Array.isArray(v?.workCountries) ? v.workCountries.map(s).filter(Boolean).slice(0, 20) : [], degreeLevel: s(v?.degreeLevel), startDate: s(v?.startDate), salary: s(v?.salary),
      relocate: v?.relocate === 'Yes' || v?.relocate === 'No' ? v.relocate : '', saved: (Array.isArray(v?.saved) ? v.saved : []).map((x: any) => ({ question: s(x?.question), answer: s(x?.answer) })).filter((x: { question: string; answer: string }) => x.question && x.answer).slice(0, 300) } satisfies Answers);
  }
  remember(question: string, answer: string): void {
    if (isPrivate(question)) throw new Error('Personal and legal answers are not saved');
    const a = this.answers; this.saveAnswers({ ...a, saved: [...a.saved.filter((x) => !sameQuestion(x.question, question)), { question, answer }] });
  }
  /** Fill the form for a job in a visible browser window. The user checks it and submits. */
  async fill(id: number): Promise<FillResult> {
    const j = this.store.job(id)!, { resume } = this.record(id), pdf = this.pdf(id);
    if (!resume || !pdf || !this.profile) throw new Error('Make a resume for this job first');
    if (!/^https:/.test(j.url)) throw new Error('This job has no application link');
    const r = await this.#forms.fill(id, { url: j.url, profile: this.profile, answers: this.answers, locations: j.locations, resume: { name: `${formName(this.profile.contact.name).replace(/[^\p{L}\p{N}]+/gu, '_')}_Resume.pdf`, buffer: pdf } });
    this.fills.set(id, r); return r;
  }

  /** Small batches, one after another, so the list fills in as it goes. Stops if a batch gets nowhere. */
  async #allLogos(): Promise<void> { for (let left = Infinity, n; (n = this.logos.due().length) && n < left; left = n) await this.logos.collect(); }
  async #estimate(): Promise<void> {
    const p = this.profile, version = this.#version; if (!p) return;
    const rows = this.store.db.prepare(`SELECT id FROM jobs WHERE status='needs_description' AND (estimate IS NULL OR rated_for<?) ORDER BY id LIMIT 60`).all(version) as { id: number }[];
    if (!rows.length) return;
    const got = await estimate(this.model, this.settings.scoreModel, rows.map((r) => this.store.job(r.id)!), p), save = this.store.db.prepare('UPDATE jobs SET estimate=?, rated_for=? WHERE id=?');
    // A job the model left out gets a middling value, so it isn't asked about forever.
    for (const r of rows) save.run(got.get(r.id) ?? 40, version, r.id);
    return this.#estimate();
  }

  /** Regular work while the app is open: reminders, email every 30 minutes, new jobs every hour. */
  tick(): void {
    const now = this.store.now(), e = this.email, last = this.store.get<{ at: number }>('lastScan');
    const changed = this.store.get<number | null>('resumeChanged');
    if (changed && now - changed >= QUIET) this.store.tx(() => { this.store.set('resumeVersion', this.#version + 1); this.store.set('resumeChanged', null); });
    if (this.profile && now >= this.#rerateAfter && this.toRate()) this.store.enqueue('rerate', 'rerate', null, true);
    if (this.profile && this.store.db.prepare(`SELECT 1 FROM jobs WHERE status='needs_description' AND (estimate IS NULL OR rated_for<?) LIMIT 1`).get(this.#version)) this.store.enqueue('estimate', 'guess', null, true);
    if (this.logos.due().length) this.store.enqueue('logos', 'logos', null, true);
    if (this.profile) this.pickForTailoring();
    for (const r of this.tracker.takeDue()) this.#notify(`${r.company}: ${r.text}`);
    if (e && !this.checkingEmail && now - (e.at ?? 0) > 30 * 60_000) void this.checkEmail();
    if (last && this.profile && !this.scanning && now - last.at > HOUR) this.scan().catch(() => {});
  }

  /** Put a job back at the furthest step its saved data supports. */
  restart(id: number): void {
    const r = this.record(id), j = this.store.job(id)!;
    if (r.resume) this.store.setStatus(id, 'tailored');
    else if (r.assessment) this.store.setStatus(id, 'scored');
    else if (j.description) { this.store.setStatus(id, 'described'); this.store.enqueue('score', 'model', id, true); }
    else { this.store.setStatus(id, 'discovered'); this.store.enqueue('describe', `web:${providerFor(j.url)}`, id, true); }
  }

  record(id: number): { score: number | null; estimate: number | null; assessment: Assessment | null; resume: SavedResume | null; appliedAt: number | null } {
    const r = this.store.db.prepare('SELECT score, estimate, assessment, resume, applied_at FROM jobs WHERE id=?').get(id) as any;
    return { score: r.score, estimate: r.estimate, assessment: r.assessment && JSON.parse(r.assessment), resume: r.resume && JSON.parse(r.resume), appliedAt: r.applied_at };
  }
  pdfPath(id: number): string { return join(this.#dir, 'resumes', `${id}.pdf`); }
  pdf(id: number): Buffer | null { return existsSync(this.pdfPath(id)) ? readFileSync(this.pdfPath(id)) : null; }

  #failed(id: number, kind: string, why: string): void {
    // Late news never overrides what the user decided.
    if (['skipped', 'applied', 'filtered', 'closed'].includes(this.store.job(id)!.status)) return;
    const r = this.record(id);
    if (kind === 'describe') this.store.setStatus(id, 'needs_description', why);
    else if (kind === 'tailor' && (r.resume || r.assessment)) this.store.setStatus(id, r.resume ? 'tailored' : 'scored', `The resume wasn’t made. ${why}`);
    else this.store.setStatus(id, 'failed', why);
  }

  #before: Before[] = []; #undos = 0;
  /** Do something the user can take back. If it fails, nothing changes. Returns the number to undo it with. */
  act(jobId: number, fn: () => void, columns = 'status,status_reason,applied_at,kept,checked_at'): number {
    const db = this.store.db, job = db.prepare(`SELECT ${columns} FROM jobs WHERE id=?`).get(jobId) as Record<string, any>;
    const rows = Object.fromEntries(TRACKED.map((t) => [t, db.prepare(`SELECT * FROM ${t} WHERE job_id=?`).all(jobId) as Record<string, any>[]]));
    fn();
    this.#before.push({ undo: ++this.#undos, jobId, job, rows }); if (this.#before.length > 20) this.#before.shift();
    return this.#undos;
  }
  undo(n: number): void {
    const i = this.#before.findIndex((b) => b.undo === n); if (i < 0) throw new Error('This can’t be undone any more');
    const [b] = this.#before.splice(i, 1) as [Before], { db } = this.store;
    this.store.tx(() => {
      db.prepare(`UPDATE jobs SET ${Object.keys(b.job).map((k) => `${k}=?`).join(',')} WHERE id=?`).run(...Object.values(b.job), b.jobId);
      for (const t of TRACKED) {
        db.prepare(`DELETE FROM ${t} WHERE job_id=?`).run(b.jobId);
        for (const r of b.rows[t]!) db.prepare(`INSERT INTO ${t} (${Object.keys(r).join(',')}) VALUES (${Object.keys(r).map(() => '?').join(',')})`).run(...Object.values(r));
      }
    });
    this.#resume(b.jobId);
  }
  /** Background work skips jobs the user has put aside, so a job that comes back may need its work queued again. */
  #resume(id: number): void {
    const j = this.store.job(id)!, r = this.record(id);
    if (['described', 'scored'].includes(j.status) && r.resume) this.store.setStatus(id, 'tailored');
    else if (j.status === 'described' && r.assessment) this.store.setStatus(id, 'scored');
    else if (j.status === 'described') this.store.enqueue('score', 'model', id, true);
    else if (j.status === 'discovered') this.restart(id);
  }
  decide(id: number, d: Decision): number {
    const set = (column: 'kept' | 'checked_at', v: number | null) => { this.store.db.prepare(`UPDATE jobs SET ${column}=? WHERE id=?`).run(v, id); }, status = this.store.job(id)!.status;
    return this.act(id, () => {
      if (d === 'skip') { if (status === 'applied') throw new Error('You already applied to this job'); this.store.setStatus(id, 'skipped'); }
      else if (d === 'applied') this.tracker.apply(id);
      else if (d === 'restore') { this.tracker.remove(id); this.restart(id); }
      else if (d === 'checked') { const at = this.record(id).resume?.at; if (!at) throw new Error('This job has no resume yet'); set('checked_at', at); }
      else set('kept', d === 'keep' ? 1 : 0);
    });
  }
  /** Save a description the user copied, then rate the job. */
  describe(id: number, text: string): number {
    return this.act(id, () => {
      this.store.setDescription(id, text); this.store.setStatus(id, 'described'); this.store.enqueue('score', 'model', id, true);
    }, 'status,status_reason,applied_at,kept,checked_at,description,closes_at,score,assessment');
  }

  /** Switch one resume line between Claude's wording and the user's own. Both were checked, so either is safe. */
  async useOwn(id: number, line: string, own: boolean): Promise<void> {
    const r = this.record(id).resume; if (!r) throw new Error('This job has no resume yet');
    const mine = { ...r.mine }, facts = new Map([...r.profile.projects, ...r.profile.experience].flatMap((e) => e.bullets.map((b) => [b.id, b.text] as const)));
    const swap = (now: string, original: string) => { if (own) { if (now !== original) mine[line] = now; return original; } const back = mine[line] ?? now; delete mine[line]; return back; };
    const bullet = [...r.draft.projects, ...r.draft.experience].flatMap((e) => e.bullets).find((b) => lineKey(b.sources) === line);
    if (line === 'summary') r.draft.summary = swap(r.draft.summary, r.profile.summary);
    else if (bullet) bullet.text = swap(bullet.text, bullet.sources.map((s) => facts.get(s) ?? '').join(' ').trim());
    else throw new Error('That line is no longer on the resume');
    await this.#save(id, r.draft, r.profile, r.reverted, r.trimmed, mine);
  }

  /** Skip results for jobs the user has since skipped, applied to or filtered. */
  #active(id: number, from: string[]): boolean { return from.includes(this.store.job(id)!.status); }

  async #score(id: number): Promise<void> {
    const p = this.profile, j = this.store.job(id)!;
    if (!p) throw new Permanent('Add your resume first');
    if (!this.#active(id, ['described', 'scored', 'failed'])) return;
    const version = this.#version, a = await assess(this.model, this.settings.scoreModel, j, p);
    this.store.db.prepare('UPDATE jobs SET score=?, assessment=?, rated_for=? WHERE id=?').run(a.score, JSON.stringify(a), version, id);
    if (!this.#active(id, ['described', 'scored', 'failed'])) return;
    this.store.setStatus(id, 'scored');
    this.pickForTailoring(id);
  }

  /** Rate jobs again after the resume changed, best first. Each result is saved at once, so stopping loses nothing. */
  async #rerate(): Promise<void> {
    const p = this.profile, version = this.#version, tried = new Set<number>(), failed: number[] = []; let rated = 0;
    const done = this.store.db.prepare('UPDATE jobs SET rated_for=? WHERE id=?'); if (!p) return;
    for (;;) {
      const next = (this.store.db.prepare(`SELECT id FROM jobs WHERE ${STALE} ORDER BY score DESC, posted_at DESC, id`).all(version) as { id: number }[]).find((r) => !tried.has(r.id)); if (!next) break;
      tried.add(next.id);
      try {
        const a = await assess(this.model, this.settings.scoreModel, this.store.job(next.id)!, p);
        this.store.db.prepare('UPDATE jobs SET score=?, assessment=?, rated_for=? WHERE id=?').run(a.score, JSON.stringify(a), version, next.id); rated++;
        // Claude answers for others, so a job it couldn't rate keeps its old rating.
        for (const id of failed.splice(0)) done.run(version, id);
      } catch (e) {
        failed.push(next.id);
        // Two in a row means Claude is unavailable, not that the job is odd. Stop, and try again later.
        if (failed.length > 1 || !rated && tried.size > 1) throw e;
      }
    }
    if (failed.length && !rated) throw new Error('Claude returned no rating');
    for (const id of failed) done.run(version, id);
  }

  /**
   * Give today's tailoring allowance to the best jobs. It waits until nothing else is about to be scored,
   * because choosing earlier would spend the allowance on whichever job happened to be scored first.
   */
  pickForTailoring(justScored = 0): void {
    const s = this.settings, now = this.store.now(), db = this.store.db;
    const soon = db.prepare(`SELECT 1 FROM tasks WHERE state IN ('pending','running') AND job_id IS NOT ? AND kind IN ('score','describe','rerate') AND run_at<=? LIMIT 1`).get(justScored, now + 10 * 60_000);
    if (soon) return;
    const midnight = new Date(now).setHours(0, 0, 0, 0);
    const { n } = db.prepare(`SELECT (SELECT count(DISTINCT job_id) FROM events WHERE status='tailored' AND at>=?) + (SELECT count(*) FROM tasks WHERE kind='tailor' AND state IN ('pending','running')) AS n`).get(midnight) as { n: number };
    const best = db.prepare(`SELECT id FROM jobs WHERE status='scored' AND resume IS NULL AND score>=? AND id NOT IN (SELECT job_id FROM tasks WHERE kind='tailor') ORDER BY score DESC, posted_at DESC LIMIT ?`).all(s.autoTailorScore, Math.max(0, s.dailyTailorLimit - n)) as { id: number }[];
    for (const b of best) this.store.enqueue('tailor', 'tailor', b.id);
  }

  async #tailor(id: number): Promise<void> {
    const p = this.profile, j = this.store.job(id)!;
    if (!p) throw new Permanent('Add your resume first');
    if (!j.description) throw new Permanent('This job needs a description first');
    if (['skipped', 'applied', 'filtered', 'closed'].includes(j.status)) return;
    const keywords = this.record(id).assessment?.keywords ?? [];
    const { draft, reverted } = await tailor(this.model, this.settings.tailorModel, j, p, keywords);
    await this.#save(id, draft, p, reverted);
    if (!['skipped', 'applied', 'filtered', 'closed'].includes(this.store.job(id)!.status)) this.store.setStatus(id, 'tailored');
  }
  async #save(id: number, draft: Draft, p: Profile, reverted: Issue[], already = 0, mine: Record<string, string> = {}): Promise<void> {
    const { pdf, trimmed } = await renderPdf(draft, p), keywords = this.record(id).assessment?.keywords ?? [];
    const screening: Screening = { ...screen(keywords, draft, p, profileText(p)), readable: readsBack(await fileText(new Uint8Array(pdf)), draft, p) };
    writeFileSync(this.pdfPath(id), pdf, { mode: 0o600 });
    this.store.db.prepare('UPDATE jobs SET resume=? WHERE id=?').run(JSON.stringify({ draft, profile: p, reverted, trimmed: already + trimmed, screening, at: this.store.now(), mine } satisfies SavedResume), id);
  }
}
