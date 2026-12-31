import type { Store, Task } from './db.ts';
import { RetryLater } from './http.ts';

export type Handler = (task: Task) => Promise<void>;
/** Throw when retrying cannot help. */
export class Permanent extends Error {}
const MAX_ATTEMPTS = 3;

/** Runs stored tasks, one at a time per lane, so one slow site never blocks another. */
export class Worker {
  #store;
  #handlers;
  #onFail;
  #busy = new Map<string, Promise<void>>();
  constructor(store: Store, handlers: Record<string, Handler>, onFail: (t: Task, error: string) => void = () => {}) {
    this.#store = store;
    this.#handlers = handlers;
    this.#onFail = onFail;
  }

  /** Start everything that is due. Returns how many tasks started. */
  pump(): number {
    let started = 0;
    for (let t; (t = this.#store.claim([...this.#busy.keys()])); started++) {
      const task = t;
      this.#busy.set(
        task.lane,
        this.#run(task).finally(() => this.#busy.delete(task.lane)),
      );
    }
    return started;
  }
  async idle(): Promise<void> {
    await Promise.all(this.#busy.values());
  }

  async run(signal: AbortSignal): Promise<void> {
    this.#store.recover();
    while (!signal.aborted) {
      this.pump();
      await new Promise((r) => setTimeout(r, 250));
    }
    await this.idle();
  }

  async #run(t: Task): Promise<void> {
    try {
      const h = this.#handlers[t.kind];
      if (!h) throw new Permanent(`No handler for ${t.kind}`);
      await h(t);
      this.#store.finish(t.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (e instanceof RetryLater) this.#store.postpone(t, e.until);
      else if (e instanceof Permanent || t.attempts >= MAX_ATTEMPTS) {
        this.#store.fail(t.id, msg);
        this.#onFail(t, msg);
      } else this.#store.retry(t.id, this.#store.now() + 15_000 * 4 ** (t.attempts - 1), msg);
    }
  }
}
