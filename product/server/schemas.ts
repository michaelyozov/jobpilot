import { z } from '@hono/zod-openapi';

export const Problem = z.object({ problem: z.string() }).openapi('Problem');
export const Fact = z.object({ value: z.string(), quote: z.string() }).openapi('Fact');
export const Tally = z.object({ met: z.number().int(), of: z.number().int() });
export const STAGES = ['saved', 'applied', 'test', 'interview', 'offer', 'closed'] as const;
export const Stage = z.enum(STAGES);
export const Card = z.object({
  id: z.number().int(), title: z.string(), company: z.string(), logo: z.string().nullable(), hue: z.number().int().nullable(), locations: z.array(z.string()),
  postedAt: z.string(), deadline: z.string().nullable(), closed: z.boolean(), term: z.string().nullable(), months: z.array(z.number()), work: z.string().nullable(), pay: z.string().nullable(),
  /** Filters this job passed only because its post doesn't say. */
  unsure: z.array(z.string()), match: Tally.nullable(), stage: Stage.nullable(),
}).openapi('JobCard');
export const Block = z.union([z.object({ kind: z.enum(['heading', 'text']), text: z.string() }), z.object({ kind: z.literal('list'), items: z.array(z.string()) })]);
export const Job = Card.extend({
  url: z.string(), post: z.array(Block), detail: z.enum(['waiting', 'read', 'blocked', 'failed']), firstSeen: z.string(), checkedAt: z.string().nullable(), closedAt: z.string().nullable(),
  facts: z.object({ pay: Fact.nullable(), term: Fact.nullable(), length: Fact.nullable(), work: Fact.nullable(), deadline: Fact.nullable(), study: Fact.nullable(), documents: z.array(Fact) }),
  asks: z.number().int(), sources: z.array(z.object({ name: z.string(), credit: z.string().nullable() })), changes: z.array(z.object({ at: z.string(), what: z.string(), was: z.string().nullable(), now: z.string().nullable() })),
  guess: z.object({ level: z.enum(['lower', 'typical', 'higher']), reasons: z.array(z.object({ text: z.string(), more: z.boolean() })) }),
}).openapi('Job');
export const JobQuery = z.object({
  q: z.string().max(200).optional(), sort: z.enum(['new', 'closing', 'match']).default('new'), place: z.string().max(40).optional(), term: z.string().max(20).optional(), months: z.coerce.number().int().min(1).max(24).optional(),
  work: z.enum(['Remote', 'Hybrid', 'In person']).optional(), pay: z.enum(['yes']).optional(), from: z.coerce.number().int().min(0).default(0), count: z.coerce.number().int().min(1).max(100).default(50),
});
export const Me = z.object({ email: z.string(), hasProfile: z.boolean() }).openapi('Me');
