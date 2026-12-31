import { DatabaseSync } from 'node:sqlite';
import type { Job, JobStatus, Listing } from './types.ts';
import { existsSync } from 'node:fs';
import { closesIn } from './closes.ts';
import { lengthsIn } from './lengths.ts';
import { jobKey } from './matching.ts';
import { workIn, type Work } from './work.ts';

const MIGRATIONS = [
  `
  CREATE TABLE jobs (
    id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, source TEXT NOT NULL, company TEXT NOT NULL, title TEXT NOT NULL,
    url TEXT NOT NULL, locations TEXT NOT NULL, kind TEXT NOT NULL, terms TEXT NOT NULL, degrees TEXT NOT NULL,
    category TEXT, posted_at INTEGER, description TEXT, status TEXT NOT NULL, status_reason TEXT,
    score INTEGER, assessment TEXT, resume TEXT, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, applied_at INTEGER
  ) STRICT;
  CREATE INDEX jobs_status ON jobs(status, score DESC);
  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, lane TEXT NOT NULL, job_id INTEGER REFERENCES jobs(id),
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','running','done','failed')),
    attempts INTEGER NOT NULL DEFAULT 0, run_at INTEGER NOT NULL, error TEXT
  ) STRICT;
  CREATE INDEX tasks_due ON tasks(state, lane, run_at);
  CREATE TABLE events (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), status TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
`,
  `
  CREATE TABLE applications (job_id INTEGER PRIMARY KEY REFERENCES jobs(id), stage TEXT NOT NULL, applied_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, notes TEXT NOT NULL) STRICT;
  CREATE TABLE stage_events (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), stage TEXT NOT NULL, at INTEGER NOT NULL, source TEXT NOT NULL) STRICT;
  CREATE TABLE reminders (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), text TEXT NOT NULL, due_at INTEGER NOT NULL, auto INTEGER NOT NULL, notified_at INTEGER, done_at INTEGER) STRICT;
  CREATE TABLE suggestions (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), stage TEXT NOT NULL, summary TEXT NOT NULL, sender TEXT NOT NULL, subject TEXT NOT NULL, at INTEGER NOT NULL, sure INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new') STRICT;
  CREATE TABLE emails (id TEXT PRIMARY KEY, seen_at INTEGER NOT NULL) STRICT;
  INSERT INTO applications SELECT id, 'applied', coalesce(applied_at, last_seen), coalesce(applied_at, last_seen), '' FROM jobs WHERE status='applied';
`,
  `
  ALTER TABLE jobs ADD COLUMN estimate INTEGER;
`,
  `
  ALTER TABLE jobs ADD COLUMN lengths TEXT NOT NULL DEFAULT '[]';
`,
  `
  ALTER TABLE jobs ADD COLUMN kept INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE jobs ADD COLUMN checked_at INTEGER;
  ALTER TABLE jobs ADD COLUMN closes_at INTEGER;
  CREATE TABLE logos (domain TEXT PRIMARY KEY, found INTEGER NOT NULL, checked_at INTEGER NOT NULL) STRICT;
`,
  `
  CREATE TABLE sightings (job_id INTEGER NOT NULL REFERENCES jobs(id), scope TEXT NOT NULL, misses INTEGER NOT NULL DEFAULT 0, missed_at INTEGER, PRIMARY KEY (job_id, scope)) STRICT, WITHOUT ROWID;
  INSERT INTO sightings (job_id, scope) SELECT id, CASE source WHEN 'simplify' THEN 'simplify:' || kind WHEN 'coawp' THEN 'coawp' ELSE source || ':' || company END
    FROM jobs WHERE source IN ('simplify','coawp','greenhouse','lever','ashby');
`,
  `
  ALTER TABLE jobs ADD COLUMN work TEXT;
  CREATE VIRTUAL TABLE job_text USING fts5(company, title, places, description, tokenize="unicode61 remove_diacritics 2 tokenchars '+#'");
  INSERT INTO job_text (rowid, company, title, places, description) SELECT id, company, title, locations, coalesce(description,'') FROM jobs;
  CREATE TRIGGER job_text_new AFTER INSERT ON jobs BEGIN INSERT INTO job_text (rowid, company, title, places, description) VALUES (new.id, new.company, new.title, new.locations, coalesce(new.description,'')); END;
  CREATE TRIGGER job_text_gone AFTER DELETE ON jobs BEGIN DELETE FROM job_text WHERE rowid=old.id; END;
  CREATE TRIGGER job_text_changed AFTER UPDATE OF company, title, locations, description ON jobs
    WHEN old.company IS NOT new.company OR old.title IS NOT new.title OR old.locations IS NOT new.locations OR old.description IS NOT new.description
    BEGIN UPDATE job_text SET company=new.company, title=new.title, places=new.locations, description=coalesce(new.description,'') WHERE rowid=new.id; END;
`,
  `
  ALTER TABLE jobs ADD COLUMN rated_for INTEGER NOT NULL DEFAULT 0;
`,
];
/** Shown on jobs Workterm closed because their lists dropped them. A job closed for another reason has other words. */
export const UNLISTED = 'No longer listed. It was missing the last two times Workterm looked.';
const MISSES = 2,
  APART = 30 * 60_000,
  OPEN = `('discovered','described','scored','tailored','ready','needs_description','failed')`;
/** What the list needs, without descriptions or whole resumes. */
export interface Row {
  id: number;
  company: string;
  title: string;
  url: string;
  source: string;
  locations: string[];
  kind: Job['kind'];
  lengths: number[];
  postedAt: number | null;
  status: JobStatus;
  statusReason: string | null;
  score: number | null;
  estimate: number | null;
  appliedAt: number | null;
  kept: boolean;
  checkedAt: number | null;
  closesAt: number | null;
  work: Work | null;
  described: boolean;
  resumeAt: number | null;
  working: 'describe' | 'score' | 'tailor' | null;
}

export interface Task {
  id: number;
  kind: string;
  lane: string;
  jobId: number | null;
  attempts: number;
}
type Raw = Record<string, any>;

export class Store {
  db: DatabaseSync;
  now: () => number;
  constructor(path: string, now: () => number = Date.now) {
    this.now = now;
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    const v = (this.db.prepare('PRAGMA user_version').get() as Raw).user_version as number;
    // A copy from before the upgrade, in case anything about it goes wrong.
    const copy = `${path}.before-v${MIGRATIONS.length}`;
    if (v > 0 && v < MIGRATIONS.length && path !== ':memory:' && !existsSync(copy))
      this.db.prepare('VACUUM INTO ?').run(copy);
    for (let i = v; i < MIGRATIONS.length; i++)
      this.tx(() => {
        this.db.exec(MIGRATIONS[i]!);
        this.db.exec(`PRAGMA user_version = ${i + 1}`);
      });
    if (v < 5) for (const j of this.jobs()) if (j.description) this.setDescription(j.id, j.description);
    if (v < 7)
      this.tx(() => {
        for (const { id } of this.db.prepare('SELECT id FROM jobs').all() as Raw[]) this.#work(id);
      });
    // One name per Greenhouse job, whichever link it was saved from. If both links were saved, each keeps its own row and history.
    const rename = this.db.prepare('UPDATE OR IGNORE jobs SET key=? WHERE id=?');
    for (const r of this.db.prepare(`SELECT id, key, url FROM jobs WHERE key LIKE '%.greenhouse.io/%'`).all() as Raw[])
      if (URL.canParse(r.url)) rename.run(jobKey(r.url), r.id);
  }

  tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /**
   * Record one complete look at one list. Returns the jobs that have now been missing from every list they were on
   * for two looks in a row. Looks within half an hour count as one, because the site may send the same copy twice.
   */
  sighted(scope: string, ids: Iterable<number>): { gone: number[]; back: number[] } {
    const t = this.now(),
      here = JSON.stringify([...ids]);
    const back = this.db
      .prepare(
        `SELECT id FROM jobs WHERE status='closed' AND status_reason=? AND id IN (SELECT value FROM json_each(?))`,
      )
      .all(UNLISTED, here) as Raw[];
    this.db
      .prepare(
        `INSERT INTO sightings (job_id, scope) SELECT value, ? FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET misses=0, missed_at=NULL WHERE misses>0`,
      )
      .run(scope, here);
    const missed = this.db
      .prepare(
        `UPDATE sightings SET misses=misses+1, missed_at=? WHERE scope=? AND (missed_at IS NULL OR missed_at<=?) AND job_id NOT IN (SELECT value FROM json_each(?)) RETURNING job_id, misses`,
      )
      .all(t, scope, t - APART, here) as Raw[];
    // Only the look that reaches two closes a job, so one he brings back himself stays open.
    return {
      back: back.map((r) => r.id),
      gone: missed
        .filter(
          (m) =>
            m.misses === MISSES &&
            this.unlisted(m.job_id) &&
            this.db.prepare(`SELECT 1 FROM jobs WHERE id=? AND status IN ${OPEN}`).get(m.job_id),
        )
        .map((m) => m.job_id),
    };
  }
  /** Every list this job was on has dropped it. */
  unlisted(id: number): boolean {
    return !!(this.db.prepare('SELECT min(misses)>=? AS gone FROM sightings WHERE job_id=?').get(MISSES, id) as Raw)
      .gone;
  }

  /** Insert a posting, or refresh one already seen. Never resets progress on it. */
  upsertJob(l: Listing, key = jobKey(l.url)): { id: number; isNew: boolean } {
    const t = this.now(),
      lengths = l.lengths?.length ? l.lengths : lengthsIn(l.title);
    // Another source may know less about the same job, so an empty list never replaces a known one.
    const keep = (fresh: unknown[], saved: string) => (fresh.length ? JSON.stringify(fresh) : saved);
    const old = this.db.prepare('SELECT id, locations, terms, degrees, lengths FROM jobs WHERE key = ?').get(key) as
      Raw | undefined;
    if (old) {
      this.db
        .prepare(
          `UPDATE jobs SET title=?, locations=?, terms=?, degrees=?, lengths=?, category=coalesce(category,?), last_seen=?,
        description=coalesce(description,?) WHERE id=?`,
        )
        .run(
          l.title,
          keep(l.locations, old.locations),
          keep(l.terms, old.terms),
          keep(l.degrees, old.degrees),
          keep(lengths, old.lengths),
          l.category,
          t,
          l.description ?? null,
          old.id,
        );
      this.#work(old.id);
      return { id: old.id, isNew: false };
    }
    const r = this.db
      .prepare(
        `INSERT INTO jobs (key,source,company,title,url,locations,kind,terms,degrees,lengths,category,posted_at,description,status,first_seen,last_seen)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'discovered',?,?)`,
      )
      .run(
        key,
        l.source,
        l.company,
        l.title,
        l.url,
        JSON.stringify(l.locations),
        l.kind,
        JSON.stringify(l.terms),
        JSON.stringify(l.degrees),
        JSON.stringify(lengths),
        l.category,
        l.postedAt,
        l.description ?? null,
        t,
        t,
      );
    const id = Number(r.lastInsertRowid);
    if (l.description) this.setDescription(id, l.description);
    else this.#work(id);
    return { id, isNew: true };
  }

  idOf(key: string): number | undefined {
    return (this.db.prepare('SELECT id FROM jobs WHERE key=?').get(key) as Raw | undefined)?.id;
  }
  job(id: number): Job | undefined {
    const r = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as Raw | undefined;
    return r && toJob(r);
  }
  jobs(): Job[] {
    return (
      this.db
        .prepare('SELECT * FROM jobs ORDER BY coalesce(score, estimate) DESC NULLS LAST, posted_at DESC')
        .all() as Raw[]
    ).map(toJob);
  }
  setStatus(id: number, status: JobStatus, reason: string | null = null): void {
    const t = this.now();
    this.db
      .prepare(
        `UPDATE jobs SET status=?, status_reason=?, applied_at=CASE WHEN ?='applied' THEN ? ELSE applied_at END WHERE id=?`,
      )
      .run(status, reason, status, t, id);
    this.db.prepare('INSERT INTO events (job_id,status,at) VALUES (?,?,?)').run(id, status, t);
  }
  setDescription(id: number, text: string): void {
    this.db.prepare('UPDATE jobs SET description=?, closes_at=? WHERE id=?').run(text, closesIn(text), id);
    this.#work(id);
  }
  /** Remote, hybrid or on site, worked out again whenever the text it comes from changes. */
  #work(id: number): void {
    const j = this.job(id)!,
      w = workIn(j.locations, j.title, j.description ?? '');
    this.db.prepare('UPDATE jobs SET work=? WHERE id=? AND work IS NOT ?').run(w, id, w);
  }
  /** Jobs with every one of these words somewhere in their company, title, place or description. */
  search(text: string): number[] {
    // Quoted, so nothing typed is read as a search command. Short words must match whole, or "c" would find everything.
    const words = text
      .replace(/\0/g, ' ')
      .split(/[\s"]+/)
      .filter((w) => /[\p{L}\p{N}]/u.test(w))
      .slice(0, 12);
    if (!words.length) return [];
    return (
      this.db
        .prepare('SELECT rowid AS id FROM job_text WHERE job_text MATCH ? ORDER BY rowid')
        .all(words.map((w) => `"${w}"${w.length > 2 ? '*' : ''}`).join(' ')) as Raw[]
    ).map((r) => r.id);
  }
  /** Goes up with every saved change, so the screen only asks for the list when something is different. */
  version(): number {
    return (this.db.prepare('SELECT total_changes() AS n').get() as Raw).n;
  }
  rows(): Row[] {
    const busy = new Map(
      (
        this.db
          .prepare(`SELECT job_id, kind FROM tasks WHERE state IN ('pending','running') AND job_id IS NOT NULL`)
          .all() as Raw[]
      ).map((t) => [t.job_id, t.kind]),
    );
    return (
      this.db
        .prepare(
          `SELECT id,company,title,url,source,locations,kind,lengths,posted_at,status,status_reason,score,estimate,applied_at,kept,checked_at,closes_at,work,description IS NOT NULL AS described,
      CASE WHEN resume IS NULL THEN NULL ELSE json_extract(resume,'$.at') END AS resume_at FROM jobs WHERE status<>'filtered' ORDER BY coalesce(score, estimate) DESC NULLS LAST, posted_at DESC, id`,
        )
        .all() as Raw[]
    ).map((r) => ({
      id: r.id,
      company: r.company,
      title: r.title,
      url: r.url,
      source: r.source,
      locations: JSON.parse(r.locations),
      kind: r.kind,
      lengths: JSON.parse(r.lengths),
      postedAt: r.posted_at,
      status: r.status,
      statusReason: r.status_reason,
      score: r.score,
      estimate: r.estimate,
      appliedAt: r.applied_at,
      kept: !!r.kept,
      checkedAt: r.checked_at,
      closesAt: r.closes_at,
      work: r.work,
      described: !!r.described,
      resumeAt: r.resume_at,
      working: busy.get(r.id) ?? null,
    }));
  }

  /** Queue work once per key. `again` re-queues finished or failed work. */
  enqueue(kind: string, lane: string, jobId: number | null, again = false): void {
    const key = `${kind}:${jobId ?? ''}`;
    this.db
      .prepare(
        `INSERT INTO tasks (key,kind,lane,job_id,run_at) VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE
      SET state='pending', lane=excluded.lane, attempts=0, run_at=excluded.run_at, error=NULL WHERE ? AND state IN ('done','failed')`,
      )
      .run(key, kind, lane, jobId, this.now(), again ? 1 : 0);
  }
  claim(busyLanes: string[]): Task | undefined {
    const r = this.db
      .prepare(
        `UPDATE tasks SET state='running', attempts=attempts+1 WHERE id = (
      SELECT id FROM tasks WHERE state='pending' AND run_at<=? AND lane NOT IN (SELECT value FROM json_each(?)) ORDER BY run_at, id LIMIT 1) RETURNING *`,
      )
      .get(this.now(), JSON.stringify(busyLanes)) as Raw | undefined;
    return r && { id: r.id, kind: r.kind, lane: r.lane, jobId: r.job_id, attempts: r.attempts };
  }
  finish(id: number): void {
    this.db.prepare(`UPDATE tasks SET state='done', error=NULL WHERE id=?`).run(id);
  }
  fail(id: number, error: string): void {
    this.db.prepare(`UPDATE tasks SET state='failed', error=? WHERE id=?`).run(error, id);
  }
  retry(id: number, at: number, error: string): void {
    this.db.prepare(`UPDATE tasks SET state='pending', run_at=?, error=? WHERE id=?`).run(Math.ceil(at), error, id);
  }
  /** A whole lane waits together. The attempt is refunded: a rate limit is not a failure. */
  postpone(t: Task, until: number): void {
    this.db.prepare(`UPDATE tasks SET state='pending', attempts=attempts-1 WHERE id=?`).run(t.id);
    this.db
      .prepare(`UPDATE tasks SET run_at=max(run_at,?) WHERE lane=? AND state='pending'`)
      .run(Math.ceil(until), t.lane);
  }
  /** Give up on everything still waiting in a lane, and return the jobs affected. */
  drainLane(lane: string): number[] {
    return (
      this.db
        .prepare(`UPDATE tasks SET state='done' WHERE lane=? AND state='pending' RETURNING job_id`)
        .all(lane) as Raw[]
    ).map((r) => r.job_id);
  }
  /** After a crash, work marked running was not finished. */
  recover(): void {
    this.db.exec(`UPDATE tasks SET state='pending' WHERE state='running'`);
  }
  pending(): { kind: string; count: number; nextAt: number }[] {
    return this.db
      .prepare(
        `SELECT kind, count(*) AS count, min(run_at) AS nextAt FROM tasks WHERE state IN ('pending','running') GROUP BY kind`,
      )
      .all() as any;
  }

  get<T>(key: string): T | undefined {
    const r = this.db.prepare('SELECT value FROM settings WHERE key=?').get(key) as Raw | undefined;
    return r && JSON.parse(r.value);
  }
  set(key: string, value: unknown): void {
    this.db
      .prepare('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .run(key, JSON.stringify(value));
  }
  close(): void {
    this.db.close();
  }
}

function toJob(r: Raw): Job {
  return {
    id: r.id,
    key: r.key,
    source: r.source,
    company: r.company,
    title: r.title,
    url: r.url,
    locations: JSON.parse(r.locations),
    kind: r.kind,
    terms: JSON.parse(r.terms),
    degrees: JSON.parse(r.degrees),
    lengths: JSON.parse(r.lengths),
    category: r.category,
    postedAt: r.posted_at,
    description: r.description ?? undefined,
    status: r.status,
    statusReason: r.status_reason,
  };
}
