import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BlockedAddress, HttpError, HumanOnly, PoliteHttp, providerFor, RetryLater } from '../src/core/http.ts';
import type { BoardRef, HttpClient, Listing, SearchConfig } from '../src/core/types.ts';
import { painter as openPainter, type Painter } from '../src/logos/image.ts';
import { fileFor, type LogoHttp } from '../src/logos/logos.ts';
import { detailAdapterFor } from '../src/sources/index.ts';
import { coawp } from '../src/sources/listings/coawp.ts';
import { boards } from '../src/sources/listings/boards.ts';
import { inCanada } from './areas.ts';
import { EMPLOYERS } from './config.ts';
import { boardFrom, boardId, DIRECTORY } from './employers.ts';
import type { Db } from './db.ts';
import { findLogo } from './logos.ts';
import { closeGone, closePast, failScan, MISSES, plan, takeDetail, takeScan, WEEK } from './store.ts';

const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
const SEARCH: SearchConfig = {
  kinds: ['internship'],
  terms: [],
  places: [],
  remoteCountry: null,
  lengths: [],
  categories: [],
  degrees: [],
  titleKeywords: [],
  excludeCompanies: [],
  excludeTitleWords: [],
  boards: [],
};
export interface Source {
  id: string;
  name: string;
  lane: string;
  /** How long to wait between two checks. An hour unless it says otherwise. */
  every?: number;
  /** From the directory, where a page may be long gone. That is no news to anyone. */
  quiet?: boolean;
  /** The student jobs, or those and how many jobs of any kind the page had. */
  list(http: HttpClient): Promise<Listing[] | { jobs: Listing[]; read: number }>;
}
const all = async (list: AsyncIterable<Listing>) => {
  const out: Listing[] = [];
  for await (const l of list) out.push(l);
  return out;
};
/** One employer's own job page. */
function pageOf(b: BoardRef): Source {
  return {
    id: boardId(b),
    name: b.company!,
    lane: b.provider,
    list: async (http) => {
      // The first error says more: whether the page is gone, or asked us to slow down.
      const found = await all(boards.list(http, { ...SEARCH, boards: [b] })).catch((e: unknown) => {
        throw e instanceof Error && e.cause ? e.cause : e;
      });
      return {
        read: found.length,
        jobs: found
          .filter((l) => l.kind === 'internship' && inCanada(l.locations))
          .map((l) => ({ ...l, source: boardId(b) })),
      };
    },
  };
}
export const SOURCES: Source[] = [
  { id: 'coawp', name: 'coawp.com', lane: 'raw.githubusercontent.com', list: (http) => all(coawp.list(http, SEARCH)) },
  ...EMPLOYERS.map((b) => pageOf(b)),
  ...DIRECTORY.filter((d) => !EMPLOYERS.some((e) => boardId(e) === boardId(d))).map((b) => ({
    ...pageOf(b),
    every: 6 * HOUR,
    quiet: true,
  })),
];
/** Says honestly what we are, with no personal details. */
export const politeHttp = () =>
  new PoliteHttp({
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        headers: {
          ...(init?.headers as Record<string, string>),
          'user-agent': 'Workterm/0.1 (student job search, reads public job posts)',
        },
      }),
  });

interface Task {
  id: number;
  kind: string;
  ref: string;
  lane: string;
  tries: number;
}
export interface WorkerOptions {
  db: Db;
  http?: HttpClient & LogoHttp;
  sources?: Source[];
  logos: string;
  painter?: () => Promise<Painter>;
  now?: () => Date;
  log?: (s: string) => void;
}

/** Takes one task at a time per website, so nobody gets hammered. A task that dies halfway comes back by itself. */
export class Worker {
  #o;
  #http;
  #sources;
  #now;
  #log;
  #busy = new Set<string>();
  #running = new Set<Promise<void>>();
  #timer: NodeJS.Timeout | undefined;
  #stopped = false;
  #paint: Promise<Painter> | null = null;
  #painting = 0;
  #taking = false;
  #again = false;
  constructor(o: WorkerOptions) {
    this.#o = o;
    this.#http = o.http ?? politeHttp();
    this.#sources = o.sources ?? SOURCES;
    this.#now = o.now ?? (() => new Date());
    this.#log = o.log ?? (() => {});
  }

  async start(): Promise<void> {
    for (const s of this.#sources)
      await this.#o.db.q(
        'INSERT INTO tasks (kind, ref, lane, run_at) VALUES ($1, $2, $3, $4) ON CONFLICT (kind, ref) DO NOTHING',
        ['scan', s.id, s.lane, this.#now()],
      );
    await plan(this.#o.db.q, 'close', 'past', 'close', this.#now());
    await plan(this.#o.db.q, 'links', 'proofs', 'links', this.#now());
    // Posts with no words in them were once saved as read. They are looked at again.
    for (const j of await this.#o.db.q<{ id: number; url: string }>(
      "UPDATE jobs SET detail = 'waiting' WHERE detail = 'read' AND description !~ '\\S' RETURNING id, url",
    ))
      await plan(this.#o.db.q, 'detail', String(j.id), providerFor(j.url), this.#now());
    await this.#tick();
    this.#timer = setInterval(() => void this.#tick(), 5000);
  }
  async stop(): Promise<void> {
    this.#stopped = true;
    clearInterval(this.#timer);
    await Promise.race([Promise.all(this.#running), new Promise((r) => setTimeout(r, 3000))]);
    await (await this.#paint)?.close();
    this.#paint = null;
  }
  /** Do everything that is due now, and what that leads to. Used by tests. */
  async drain(): Promise<void> {
    for (;;) {
      await this.#tick();
      if (!this.#running.size) return;
      await Promise.all(this.#running);
    }
  }

  async #tick(): Promise<void> {
    if (this.#taking) {
      this.#again = true;
      return;
    }
    this.#taking = true;
    try {
      do {
        this.#again = false;
        while (!this.#stopped && this.#running.size < 8) {
          const now = this.#now();
          const [t] = await this.#o.db.q<Task>(
            `UPDATE tasks SET run_at = $2, tries = tries + 1 WHERE id = (SELECT id FROM tasks WHERE run_at <= $1 AND kind <> 'pause' AND lane <> ALL ($3) ORDER BY CASE kind WHEN 'scan' THEN 0 WHEN 'close' THEN 1 ELSE 2 END, run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, kind, ref, lane, tries`,
            [now, new Date(now.getTime() + 15 * MIN), [...this.#busy]],
          );
          if (!t) break;
          this.#busy.add(t.lane);
          const run: Promise<void> = this.#do(t)
            .catch((e: unknown) => this.#log(`${t.kind} ${t.ref}: ${String(e)}`))
            .finally(() => {
              this.#busy.delete(t.lane);
              this.#running.delete(run);
              if (!this.#stopped) void this.#tick();
            });
          this.#running.add(run);
        }
      } while (this.#again);
    } catch (e) {
      if (!this.#stopped) this.#log(String(e));
    } finally {
      this.#taking = false;
    }
  }
  #later(t: Task, ms: number, problem: string | null = null, tries = 0) {
    return this.#o.db.q('UPDATE tasks SET run_at = $2, problem = $3, tries = $4 WHERE id = $1', [
      t.id,
      new Date(this.#now().getTime() + ms),
      problem,
      tries,
    ]);
  }
  /** When a platform that asked for a human may be asked again, or null when nothing is holding it back. */
  async #paused(lane: string): Promise<number | null> {
    const [p] = await this.#o.db.q<{ run_at: string }>(
      "SELECT run_at FROM tasks WHERE kind = 'pause' AND ref = $1 AND run_at > $2",
      [lane, this.#now()],
    );
    return p ? new Date(p.run_at).getTime() : null;
  }
  /** One refusal speaks for the whole platform. This is kept in the database, so a restart doesn't forget it. */
  #pause(lane: string) {
    return this.#o.db.q(
      "INSERT INTO tasks (kind, ref, lane, run_at) VALUES ('pause', $1, $1, $2) ON CONFLICT (kind, ref) DO UPDATE SET run_at = excluded.run_at",
      [lane, new Date(this.#now().getTime() + WEEK)],
    );
  }
  #done(t: Task) {
    return this.#o.db.q('DELETE FROM tasks WHERE id = $1', [t.id]);
  }

  async #do(t: Task): Promise<void> {
    if (t.kind === 'scan') return this.#scan(t);
    if (t.kind === 'detail') return this.#detail(t);
    if (t.kind === 'logo') return this.#logo(t);
    if (t.kind === 'links') return this.#links(t);
    if (t.kind === 'close') {
      await closePast(this.#o.db, this.#now());
      await this.#later(t, HOUR);
      return;
    }
    await this.#done(t);
  }
  /** Looks at each proof link once a week. Only a clear "not here" twice counts as broken, never a site that keeps apps out. */
  async #links(t: Task): Promise<void> {
    const due = await this.#o.db.q<{ id: number; url: string }>(
      'SELECT id, url FROM proofs WHERE url IS NOT NULL AND (checked_at IS NULL OR checked_at < $1) ORDER BY checked_at NULLS FIRST, id LIMIT 20',
      [new Date(this.#now().getTime() - 7 * DAY)],
    );
    for (const p of due) {
      let gone = false,
        known = true;
      try {
        await this.#http.text(p.url, { accept: '*/*' });
      } catch (e) {
        gone = e instanceof HttpError && [404, 410].includes(e.status);
        known = gone;
      }
      // A first miss is looked at again the next day.
      await this.#o.db.q(
        'UPDATE proofs SET checked_at = $2, misses = CASE WHEN $3 THEN misses + 1 WHEN $4 THEN 0 ELSE misses END WHERE id = $1',
        [p.id, new Date(this.#now().getTime() - (gone ? 6 * DAY : 0)), gone, known],
      );
    }
    await this.#later(t, due.length === 20 ? 10 * MIN : 6 * HOUR);
  }
  /** A source from the code, or an employer's page that was found or added later. */
  async #source(id: string): Promise<Source | undefined> {
    const known = this.#sources.find((x) => x.id === id);
    if (known) return known;
    const [b] = await this.#o.db.q<BoardRef & { added: boolean }>(
      "SELECT provider, board, company, added FROM boards WHERE provider || ':' || board = $1",
      [id],
    );
    return b && { ...pageOf(b), every: 6 * HOUR, quiet: !b.added };
  }
  /** One job link gives away the employer's whole job page, which may have more student jobs nobody has listed. */
  async #discover(jobs: Listing[]): Promise<void> {
    for (const l of jobs) {
      const b = boardFrom(l.url);
      if (!b || l.source === boardId(b) || this.#sources.some((s) => s.id === boardId(b))) continue;
      const [fresh] = await this.#o.db.q(
        'INSERT INTO boards (provider, board, company, added, at) VALUES ($1, $2, $3, false, $4) ON CONFLICT DO NOTHING RETURNING board',
        [b.provider, b.board, l.company, this.#now()],
      );
      if (fresh) await plan(this.#o.db.q, 'scan', boardId(b), b.provider, this.#now());
    }
  }
  async #scan(t: Task): Promise<void> {
    const s = await this.#source(t.ref);
    if (!s) {
      await this.#done(t);
      return;
    }
    const paused = await this.#paused(t.lane);
    if (paused) {
      await this.#later(t, paused - this.#now().getTime(), 'Waiting, because this site asked for a human');
      return;
    }
    try {
      const found = await s.list(this.#http),
        { jobs, read } = Array.isArray(found) ? { jobs: found, read: found.length } : found,
        r = await takeScan(this.#o.db, s, jobs, this.#now(), read);
      await this.#discover(jobs);
      if (r.added || r.closed || r.problem)
        this.#log(`${s.name}: ${r.added} new, ${r.closed} closed${r.problem ? `. ${r.problem}` : ''}`);
      await this.#later(t, s.every ?? HOUR);
    } catch (e) {
      const human = e instanceof HumanOnly,
        until =
          e instanceof RetryLater ? e.until - this.#now().getTime() : human ? WEEK : Math.min(HOUR, 5 * MIN * t.tries);
      if (human) await this.#pause(t.lane);
      const gone = e instanceof HttpError && [404, 410].includes(e.status);
      if (gone && s.quiet) {
        await this.#later(t, WEEK, String(e));
        return;
      }
      await failScan(this.#o.db, s, e instanceof Error ? e.message : String(e), this.#now());
      await this.#later(t, until, String(e), t.tries);
    }
  }
  async #detail(t: Task): Promise<void> {
    const id = Number(t.ref),
      { db } = this.#o,
      [j] = await db.q<{ url: string; detail: string; closed_at: string | null; listed: boolean }>(
        'SELECT url, detail, closed_at, EXISTS (SELECT FROM postings WHERE job_id = jobs.id AND misses < $2) AS listed FROM jobs WHERE id = $1',
        [id, MISSES],
      );
    // A closed job is still looked at while a list has it: its page may be back, or its deadline later.
    if (!j || (j.closed_at && !j.listed)) {
      await this.#done(t);
      return;
    }
    const giveUp = async (state: string, wait: number, e: unknown) => {
      await db.q(
        "UPDATE jobs SET detail = CASE WHEN detail = 'read' THEN detail ELSE $2 END, detail_at = $3 WHERE id = $1",
        [id, state, this.#now()],
      );
      await this.#later(t, wait, String(e));
    };
    const paused = await this.#paused(t.lane);
    if (paused) {
      await giveUp('blocked', paused - this.#now().getTime(), 'Waiting, because this site asked for a human');
      return;
    }
    try {
      const url = new URL(j.url),
        d = await detailAdapterFor(url).fetch(url, this.#http);
      await takeDetail(db, id, d.description, this.#now());
      await this.#later(t, WEEK);
    } catch (e) {
      if (e instanceof RetryLater) {
        await this.#later(t, Math.max(0, e.until - this.#now().getTime()), String(e), t.tries - 1);
        return;
      }
      if (e instanceof HttpError && [404, 410].includes(e.status) && j.detail === 'read') {
        if (t.tries < 2 && !j.closed_at) await this.#later(t, HOUR, String(e), t.tries);
        else {
          await closeGone(db, id, this.#now());
          await this.#later(t, WEEK, String(e));
        }
        return;
      }
      if (
        e instanceof HumanOnly ||
        e instanceof BlockedAddress ||
        (e instanceof HttpError && [401, 403].includes(e.status))
      ) {
        if (e instanceof HumanOnly) await this.#pause(t.lane);
        await giveUp('blocked', 30 * DAY, e);
        return;
      }
      if (t.tries < 3) await this.#later(t, 10 * MIN * t.tries, String(e), t.tries);
      else await giveUp('failed', 3 * DAY, e);
    }
  }
  async #logo(t: Task): Promise<void> {
    const { db, logos } = this.#o;
    this.#painting++;
    try {
      const found = await findLogo(t.ref, this.#http, await (this.#paint ??= (this.#o.painter ?? openPainter)()));
      if (found) {
        mkdirSync(logos, { recursive: true, mode: 0o700 });
        const file = join(logos, fileFor(t.ref));
        writeFileSync(`${file}.new`, found.png);
        renameSync(`${file}.new`, file);
      }
      await db.q(
        'UPDATE companies SET logo = coalesce($2, logo), hue = CASE WHEN $2::text IS NULL THEN hue ELSE $3 END, logo_checked = $4 WHERE site = $1',
        [t.ref, found ? fileFor(t.ref) : null, found?.hue ?? null, this.#now()],
      );
      await this.#later(t, 30 * DAY);
    } catch (e) {
      await this.#later(t, DAY, String(e));
    } finally {
      if (!--this.#painting) {
        const [left] = await db.q("SELECT 1 FROM tasks WHERE kind = 'logo' AND run_at <= $1 LIMIT 1", [this.#now()]);
        if (!left && !this.#painting && this.#paint) {
          const p = this.#paint;
          this.#paint = null;
          await (await p).close();
        }
      }
    }
  }
}
