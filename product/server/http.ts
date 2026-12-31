import { OpenAPIHono, type z } from '@hono/zod-openapi';
import type { Db } from './db.ts';
import { Problem } from './schemas.ts';
import type { Desk } from './desk.ts';

export interface Person {
  id: string;
  email: string;
}
export type Env = { Variables: { person: Person | null } };
export interface Parts {
  db: Db;
  logos: string;
  now: () => Date;
  webOrigins: string[];
  desk: Desk;
}

export const json = <T extends z.ZodType>(schema: T, description = 'OK') => ({
  content: { 'application/json': { schema } },
  description,
});
export const body = <T extends z.ZodType>(schema: T) => ({
  content: { 'application/json': { schema } },
  required: true,
});
export const problem = (description: string) => json(Problem, description);
export const router = () =>
  new OpenAPIHono<Env>({
    defaultHook: (r, c) =>
      r.success
        ? undefined
        : c.json(
            {
              problem: `${r.error.issues[0]?.path.join('.') || 'Request'}: ${r.error.issues[0]?.message ?? 'not valid'}`,
            },
            400,
          ),
  });
export const SIGN_IN = { problem: 'Sign in first.' } as const;
export const LOGO = /^[a-z0-9._-]+\.png$/i;
