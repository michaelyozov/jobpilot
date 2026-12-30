import type { Store } from './db.ts';
import type { Listing } from './types.ts';
import { randomUUID } from 'node:crypto';

export const STAGES = ['applied', 'assessment', 'interview', 'offer', 'rejected', 'withdrawn'] as const;
export type Stage = typeof STAGES[number];
export const isStage = (v: unknown): v is Stage => STAGES.includes(v as Stage);
export const FOLLOW_UP_DAYS = 10;
const DAY = 86_400_000;

export interface Application { jobId: number; company: string; title: string; url: string; stage: Stage; appliedAt: number; updatedAt: number; notes: string; history: { stage: Stage; at: number; source: string }[] }
export interface Reminder { id: number; jobId: number; company: string; title: string; text: string; dueAt: number }
export interface Suggestion { id: number; jobId: number; company: string; title: string; stage: Stage; summary: string; sender: string; subject: string; at: number; sureOfJob: boolean }

export class Tracker {
  #s: Store;
  constructor(store: Store) { this.#s = store; }

  apply(jobId: number): void {
    const t = this.#s.now();
    this.#s.tx(() => {
      this.#s.setStatus(jobId, 'applied');
      const r = this.#s.db.prepare(`INSERT INTO applications (job_id,stage,applied_at,updated_at,notes) VALUES (?,'applied',?,?,'') ON CONFLICT DO NOTHING`).run(jobId, t, t);
      if (!r.changes) return;
      this.#log(jobId, 'applied', 'you');
      this.#s.db.prepare('INSERT INTO reminders (job_id,text,due_at,auto) VALUES (?,?,?,1)').run(jobId, 'No reply yet? Send a short follow-up.', t + FOLLOW_UP_DAYS * DAY);
    });
  }
  /** Undo "I applied". */
  remove(jobId: number): void {
    for (const table of ['suggestions', 'reminders', 'stage_events', 'applications']) this.#s.db.prepare(`DELETE FROM ${table} WHERE job_id=?`).run(jobId);
  }
  /** Record an application made outside JobPilot. */
  add(company: string, title: string, url: string): number {
    const l: Listing = { source: 'manual', company, title, url, locations: [], kind: 'unknown', terms: [], degrees: [], category: null, postedAt: null };
    const { id } = this.#s.upsertJob(l, url ? undefined : `manual:${randomUUID()}`);
    this.apply(id); return id;
  }
  setStage(jobId: number, stage: Stage, source = 'you'): void {
    const old = this.#s.db.prepare('SELECT stage FROM applications WHERE job_id=?').get(jobId) as { stage: Stage } | undefined;
    if (!old) throw new Error('Application not found');
    if (old.stage === stage) return;
    const t = this.#s.now();
    this.#s.db.prepare('UPDATE applications SET stage=?, updated_at=? WHERE job_id=?').run(stage, t, jobId);
    this.#log(jobId, stage, source);
    // They have replied, so the automatic follow-up no longer makes sense.
    this.#s.db.prepare('UPDATE reminders SET done_at=? WHERE job_id=? AND done_at IS NULL AND (auto=1 OR ?)').run(t, jobId, stage === 'rejected' || stage === 'withdrawn' ? 1 : 0);
  }
  setNotes(jobId: number, notes: string): void { this.#s.db.prepare('UPDATE applications SET notes=? WHERE job_id=?').run(notes.slice(0, 10_000), jobId); }
  remind(jobId: number, text: string, dueAt: number): void {
    if (!this.#s.db.prepare('SELECT 1 FROM applications WHERE job_id=?').get(jobId)) throw new Error('Application not found');
    this.#s.db.prepare('INSERT INTO reminders (job_id,text,due_at,auto) VALUES (?,?,?,0)').run(jobId, text.slice(0, 300), dueAt);
  }
  finishReminder(id: number): void { this.#s.db.prepare('UPDATE reminders SET done_at=? WHERE id=?').run(this.#s.now(), id); }

  applications(): Application[] {
    const events = this.#s.db.prepare('SELECT job_id, stage, at, source FROM stage_events ORDER BY id').all() as any[];
    return (this.#s.db.prepare('SELECT a.*, j.company, j.title, j.url FROM applications a JOIN jobs j ON j.id=a.job_id ORDER BY a.updated_at DESC').all() as any[]).map((r) => ({
      jobId: r.job_id, company: r.company, title: r.title, url: r.url, stage: r.stage, appliedAt: r.applied_at, updatedAt: r.updated_at, notes: r.notes,
      history: events.filter((e) => e.job_id === r.job_id).map((e) => ({ stage: e.stage, at: e.at, source: e.source })) }));
  }
  reminders(): Reminder[] {
    return this.#s.db.prepare(`SELECT r.id, r.job_id AS jobId, j.company, j.title, r.text, r.due_at AS dueAt FROM reminders r JOIN jobs j ON j.id=r.job_id WHERE r.done_at IS NULL ORDER BY r.due_at`).all() as any;
  }
  /** Due reminders that haven't been announced. Each is returned once. */
  takeDue(): Reminder[] {
    const due = this.reminders().filter((r) => r.dueAt <= this.#s.now()), fresh = this.#s.db.prepare('UPDATE reminders SET notified_at=? WHERE id=? AND notified_at IS NULL');
    return due.filter((r) => fresh.run(this.#s.now(), r.id).changes);
  }
  suggest(x: Omit<Suggestion, 'id' | 'company' | 'title'>): void {
    this.#s.db.prepare('INSERT INTO suggestions (job_id,stage,summary,sender,subject,at,sure) VALUES (?,?,?,?,?,?,?)').run(x.jobId, x.stage, x.summary, x.sender, x.subject, x.at, x.sureOfJob ? 1 : 0);
  }
  suggestions(): Suggestion[] {
    return (this.#s.db.prepare(`SELECT s.*, j.company, j.title FROM suggestions s JOIN jobs j ON j.id=s.job_id WHERE s.state='new' ORDER BY s.at DESC`).all() as any[])
      .map((r) => ({ id: r.id, jobId: r.job_id, company: r.company, title: r.title, stage: r.stage, summary: r.summary, sender: r.sender, subject: r.subject, at: r.at, sureOfJob: !!r.sure }));
  }
  resolve(id: number, accept: boolean): void {
    const x = this.suggestions().find((s) => s.id === id); if (!x) throw new Error('Suggestion not found');
    if (accept) this.setStage(x.jobId, x.stage, 'email');
    this.#s.db.prepare('UPDATE suggestions SET state=? WHERE id=?').run(accept ? 'accepted' : 'dismissed', id);
  }
  #log(jobId: number, stage: Stage, source: string): void { this.#s.db.prepare('INSERT INTO stage_events (job_id,stage,at,source) VALUES (?,?,?,?)').run(jobId, stage, this.#s.now(), source); }
}
