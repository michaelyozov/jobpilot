import type { TestContext } from 'node:test';
import type { HttpClient, Listing } from '../src/core/types.ts';
import { PoliteHttp } from '../src/core/http.ts';
import type { Painter } from '../src/logos/image.ts';
import type { LogoHttp } from '../src/logos/logos.ts';
import { Worker, type Source } from '../server/worker.ts';
import { engine } from './engine.ts';

/** Draws nothing, for tests that aren't about logos. */
export const NO_PAINTER = async (): Promise<Painter> => ({ paint: async () => null, close: async () => {} });
/** A job page any career site could have. */
export const page = (words = 'We build useful tools for people. '.repeat(5)): string =>
  `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', description: `<p>${words}</p>` })}</script>`;
export const source = (list: () => Listing[] | Promise<Listing[]>, id = 'coawp', name = 'coawp.com'): Source => ({
  id,
  name,
  lane: `list:${id}`,
  list: async () => list(),
});
type Engine = Awaited<ReturnType<typeof engine>>;

/** The real worker on the engine's clock. `settle` waits until nothing that is due is left. */
export async function reader(
  t: TestContext,
  o: { http: HttpClient & LogoHttp; sources: Source[]; painter?: () => Promise<Painter> },
  e?: Engine,
) {
  const on = e ?? (await engine(t)),
    w = new Worker({ db: on.db, logos: on.logos, now: on.now, painter: NO_PAINTER, ...o });
  const settle = async () => {
    // One quiet look can fall between two tasks, so it takes two in a row.
    for (let quiet = 0; quiet < 2;) {
      await w.drain();
      const due = await on.db.q("SELECT 1 FROM tasks WHERE run_at <= $1 AND kind <> 'pause'", [on.now()]);
      quiet = due.length ? 0 : quiet + 1;
    }
  };
  t.after(() => w.stop());
  await w.start();
  await settle();
  const job = async (id: number) => (await on.browser()('GET', `/jobs/${id}`)).data;
  return { ...on, w, settle, job };
}
/** The real polite client on the engine's clock, with a pretend network. `calls` is everything that got out. */
export function network(e: Engine, answer: (url: string) => Response) {
  const calls: string[] = [];
  const http = new PoliteHttp({
    now: () => e.now().getTime(),
    sleep: async (ms) => {
      e.pass(ms);
    },
    random: () => 0,
    checkAddress: async () => {},
    fetch: (async (u: URL) => {
      calls.push(String(u));
      return answer(String(u));
    }) as unknown as typeof fetch,
  });
  return { http, calls };
}
