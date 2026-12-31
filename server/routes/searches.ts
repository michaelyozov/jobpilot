import { createRoute, z } from '@hono/zod-openapi';
import { body, json, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { countFresh } from '../jobs.ts';
import { Filters, Search } from '../schemas.ts';
import { Id } from './jobs.ts';

const KEYS = Object.keys(Filters.shape),
  MOST = 20;
/** The filters in a fixed order, so the same search is never kept twice. Null when one isn't valid. */
function tidy(query: string): { query: string; filters: z.infer<typeof Filters> } | null {
  const given = new URLSearchParams(query),
    kept = KEYS.flatMap((k) => (given.get(k)?.trim() ? [[k, given.get(k)!.trim()]] : [])),
    r = Filters.safeParse(Object.fromEntries(kept));
  return r.success && kept.length ? { query: new URLSearchParams(kept).toString(), filters: r.data } : null;
}
export const searchRoutes = ({ db, now }: Parts) =>
  router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/searches',
        summary: 'Searches I kept, with how many new jobs each has',
        responses: { 200: json(z.array(Search)), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const all = await db.as(p.id, (q) =>
          q<{ id: number; name: string; query: string; seen_at: Date }>(
            'SELECT id, name, query, seen_at FROM searches ORDER BY id',
          ),
        );
        const out: z.infer<typeof Search>[] = [];
        for (const s of all) {
          const t = tidy(s.query);
          out.push({
            id: s.id,
            name: s.name,
            query: s.query,
            fresh: t ? await countFresh(db, p.id, t.filters, s.seen_at, now()) : 0,
          });
        }
        return c.json(out, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/searches',
        summary: 'Keep a search',
        request: { body: body(z.object({ name: z.string().trim().min(1).max(60), query: z.string().max(1500) })) },
        responses: { 200: json(Search), 400: problem('Not valid'), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { name, query } = c.req.valid('json'),
          t = tidy(query);
        if (!t) return c.json({ problem: 'Pick at least one filter first.' }, 400);
        return db.as(p.id, async (q) => {
          const [n] = await q<{ n: number }>('SELECT count(*)::int AS n FROM searches WHERE query <> $1', [t.query]);
          if (n!.n >= MOST) return c.json({ problem: `You can keep ${MOST} searches. Remove one first.` }, 400);
          const [s] = await q<{ id: number }>(
            'INSERT INTO searches (user_id, name, query, seen_at) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, query) DO UPDATE SET name = $2 RETURNING id',
            [p.id, name, t.query, now()],
          );
          return c.json({ id: s!.id, name, query: t.query, fresh: 0 }, 200);
        });
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/searches/{id}/seen',
        summary: 'I opened this search, so its new jobs aren’t new any more',
        request: { params: Id },
        responses: { 204: { description: 'Done' }, 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        await db.as(p.id, (q) => q('UPDATE searches SET seen_at = $2 WHERE id = $1', [c.req.valid('param').id, now()]));
        return c.body(null, 204);
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/searches/{id}',
        summary: 'Forget a search',
        request: { params: Id },
        responses: { 204: { description: 'Done' }, 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        await db.as(p.id, (q) => q('DELETE FROM searches WHERE id = $1', [c.req.valid('param').id]));
        return c.body(null, 204);
      },
    );
