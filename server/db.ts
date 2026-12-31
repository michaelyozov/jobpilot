import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite, types, type Transaction } from '@electric-sql/pglite';
import { MIGRATIONS } from './migrations.ts';

export type Row = Record<string, unknown>;
export interface Q {
  <T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}
/** Everything the engine needs from a database. A hosted Postgres version has to offer the same four things. */
export interface Db {
  q: Q;
  /** All or nothing, as the engine itself. */
  tx<T>(run: (q: Q) => Promise<T>): Promise<T>;
  /** All or nothing, as one person. Postgres itself hides every row that isn't theirs. */
  as<T>(person: string, run: (q: Q) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
const wrap =
  (t: Pick<Transaction, 'query'>): Q =>
  async <T>(sql: string, params: unknown[] = []) =>
    (await t.query<T>(sql, params)).rows;

/** PGlite can't be opened twice. A second copy would damage the files, so it is refused. */
async function lock(dir: string, patience = 8000): Promise<() => void> {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'running.pid');
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  // A copy that is just closing gets a few seconds to finish.
  for (const until = Date.now() + patience; existsSync(file);) {
    const pid = Number(readFileSync(file, 'utf8'));
    if (!pid || pid === process.pid || !alive(pid)) {
      rmSync(file, { force: true });
      break;
    }
    if (Date.now() > until) throw new Error('Workterm is already running. Close the other window first.');
    await new Promise((r) => setTimeout(r, 200));
  }
  const fd = openSync(file, 'wx', 0o600);
  writeSync(fd, String(process.pid));
  closeSync(fd);
  return () => rmSync(file, { force: true });
}
export async function openDb(dir?: string): Promise<Db> {
  const unlock = dir ? await lock(dir) : () => {};
  const pg = await PGlite.create({
    ...(dir && { dataDir: join(dir, 'postgres') }),
    parsers: {
      [types.INT8]: Number,
      [types.DATE]: (v: string) => v,
      [types.TIMESTAMPTZ]: (v: string) => new Date(v).toISOString(),
    },
  });
  await pg.exec('CREATE TABLE IF NOT EXISTS migrations (id int PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await pg.query<{ id: number }>('SELECT id FROM migrations')).rows.map((r) => r.id));
  for (const [i, sql] of MIGRATIONS.entries())
    if (!done.has(i + 1))
      await pg.transaction(async (t) => {
        await t.exec(sql);
        await t.query('INSERT INTO migrations (id) VALUES ($1)', [i + 1]);
      });
  return {
    q: wrap(pg),
    tx: (run) => pg.transaction((t) => run(wrap(t))) as ReturnType<typeof run>,
    as: (person, run) =>
      pg.transaction(async (t) => {
        await t.query("SELECT set_config('app.person', $1, true)", [person]);
        await t.exec('SET LOCAL ROLE person');
        return run(wrap(t));
      }) as ReturnType<typeof run>,
    close: async () => {
      await pg.close();
      unlock();
    },
  };
}
