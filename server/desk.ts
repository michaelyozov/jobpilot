import type { Model } from '../src/core/model.ts';
import { config } from './config.ts';
import { today } from './days.ts';
import type { Db } from './db.ts';
import { metered, Resting } from './model.ts';

export type Kind = 'upload' | 'resume' | 'letter' | 'starter';
/** Something the person can fix, said in words meant for them. */
export class Say extends Error {}
const SOFT = 'Claude didn’t answer this time. Nothing was lost, so try again in a minute.',
  STOPPED = 'Workterm closed before this finished. Try again.';
interface Parts {
  db: Db;
  model: Model | null;
  now: () => Date;
  limit?: number;
  log?: (s: string) => void;
}

/** Runs what takes the AI a while: one of each kind per person and job, counted against the day's limits, finished even if the page is closed. */
export class Desk {
  private running = new Set<Promise<void>>();
  private model: Model | null;
  private p: Parts;
  constructor(p: Parts) {
    this.p = p;
    this.model = p.model && metered(p.model, p.db, p.limit ?? config.dailyRequests, p.now);
  }
  /** After a restart nothing is really running any more. */
  async recover(): Promise<void> {
    await this.p.db.q("UPDATE work SET state = 'failed', problem = $1 WHERE state = 'running'", [STOPPED]);
  }
  /** Null when it started, or why it didn't. */
  async start(
    person: string,
    kind: Kind,
    ref: number,
    run: (model: Model) => Promise<unknown>,
  ): Promise<{ problem: string; status: 409 | 429 | 503 } | null> {
    const { db, now } = this.p,
      model = this.model,
      day = today(now()),
      most = config.perPerson[kind];
    if (!model) return { problem: new Resting().message, status: 503 };
    const no = await db.as(person, async (q) => {
      const [free] = await q(
        "INSERT INTO work (user_id, kind, ref, state, started_at) VALUES ($1, $2, $3, 'running', $4) ON CONFLICT (user_id, kind, ref) DO UPDATE SET state = 'running', result = NULL, problem = NULL, started_at = $4 WHERE work.state <> 'running' RETURNING kind",
        [person, kind, ref, now()],
      );
      if (!free) return { problem: 'That’s already being worked on.', status: 409 as const };
      const [left] = await q(
        'INSERT INTO usage (user_id, day, kind, n) VALUES ($1, $2, $3, 1) ON CONFLICT (user_id, day, kind) DO UPDATE SET n = usage.n + 1 WHERE usage.n < $4 RETURNING n',
        [person, day, kind, most],
      );
      if (left) return null;
      const problem = `That’s ${most} today, the most for one day. It starts again tomorrow.`;
      await q("UPDATE work SET state = 'failed', problem = $3 WHERE kind = $1 AND ref = $2", [kind, ref, problem]);
      return { problem, status: 429 as const };
    });
    if (no) return no;
    const job = run(model)
      .then(
        (result) =>
          db.as(person, (q) =>
            q("UPDATE work SET state = 'done', result = $3 WHERE kind = $1 AND ref = $2", [
              kind,
              ref,
              JSON.stringify(result ?? null),
            ]),
          ),
        async (e: unknown) => {
          if (!(e instanceof Say || e instanceof Resting))
            (this.p.log ?? console.error)(`${kind} failed: ${e instanceof Error ? e.message : e}`);
          // A try that gave the person nothing doesn't count against them.
          await db.as(person, async (q) => {
            await q("UPDATE work SET state = 'failed', problem = $3 WHERE kind = $1 AND ref = $2", [
              kind,
              ref,
              e instanceof Say || e instanceof Resting ? e.message : SOFT,
            ]);
            await q('UPDATE usage SET n = n - 1 WHERE day = $1 AND kind = $2 AND n > 0', [day, kind]);
          });
        },
      )
      .then(
        () => {},
        (e) => (this.p.log ?? console.error)(`Could not save ${kind}: ${e}`),
      )
      .finally(() => this.running.delete(job));
    this.running.add(job);
    return null;
  }
  /** Waits until everything started so far has ended. */
  async idle(): Promise<void> {
    await Promise.all(this.running);
  }
}
