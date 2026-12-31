import Anthropic from '@anthropic-ai/sdk';
import { ClaudeCli, type Model, type ModelRequest } from '../../src/core/model.ts';
import type { config } from './config.ts';
import type { Db } from './db.ts';
import { today } from './days.ts';

export type { Model } from '../../src/core/model.ts';
/** The AI is off, or today's limit is used up. Everything else keeps working. */
export class Resting extends Error {
  constructor() {
    super('Resume writing is resting. Your facts and match table still work.');
  }
}

/** The way a public site must do it: Anthropic's own API, paid with a key. It has no tools, so a job post can't make it act. */
export class ClaudeApi implements Model {
  private client: Pick<Anthropic, 'beta'>;
  constructor(client?: Pick<Anthropic, 'beta'>) {
    this.client = client ?? new Anthropic();
  }
  async generate<T>(r: ModelRequest): Promise<T> {
    const said = await this.client.beta.messages.create({
      model: r.model,
      max_tokens: 16_000,
      system: r.system,
      messages: [{ role: 'user', content: r.prompt }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: r.schema as Record<string, unknown> } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    // Anything but a normal ending means the answer is missing, cut off or the wrong shape.
    if (said.stop_reason !== 'end_turn') throw new Error(`Claude stopped early: ${said.stop_reason}`);
    const text = said.content.findLast((b) => b.type === 'text');
    if (!text) throw new Error('Claude returned no answer');
    return JSON.parse(text.text) as T;
  }
}
/** Which AI to use is one setting: WORKTERM_AI. */
export const chooseModel = (ai: (typeof config)['ai']): Model | null =>
  ai === 'api' ? new ClaudeApi() : ai === 'claude-code' ? new ClaudeCli() : null;

/** Counts every request before it is made, and stops at the daily limit for everyone together. */
export const metered = (model: Model, db: Db, limit: number, now: () => Date): Model => ({
  async generate<T>(r: ModelRequest): Promise<T> {
    const day = today(now());
    const [ok] = await db.q(
      'INSERT INTO spend (day, n) SELECT $1, 1 WHERE $2 > 0 ON CONFLICT (day) DO UPDATE SET n = spend.n + 1 WHERE spend.n < $2 RETURNING n',
      [day, limit],
    );
    if (!ok) throw new Resting();
    return model.generate<T>(r);
  },
});
