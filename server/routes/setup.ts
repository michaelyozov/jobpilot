import { createRoute, z } from '@hono/zod-openapi';
import { body, json, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { NOTHING_SAID, Setup } from '../setup.ts';

const Saved = z.object({ setup: Setup });
export const setupRoutes = ({ db, now }: Parts) =>
  router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/setup',
        summary: 'What I said about myself',
        responses: { 200: json(Saved), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const [s] = await db.as(p.id, (q) => q<{ setup: Setup }>('SELECT setup FROM setups'));
        return c.json({ setup: s?.setup ?? NOTHING_SAID }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/setup',
        summary: 'Change what I said about myself',
        description: 'Every answer is optional. Citizenship stays on the account and is never sent to the AI.',
        request: { body: body(Setup) },
        responses: { 200: json(Saved), 400: problem('Not valid'), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const setup = c.req.valid('json');
        await db.as(p.id, (q) =>
          q(
            'INSERT INTO setups (user_id, setup, updated_at) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET setup = $2, updated_at = $3',
            [p.id, JSON.stringify(setup), now()],
          ),
        );
        return c.json({ setup }, 200);
      },
    );
