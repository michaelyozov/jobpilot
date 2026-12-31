import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRoute, z } from '@hono/zod-openapi';
import { countJobs, getJob, listJobs, nobody, viewer } from '../jobs.ts';
import { json, LOGO, problem, router, type Parts } from '../http.ts';
import { Card, Counts, Filters, Job, JobQuery } from '../schemas.ts';

export const Id = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .max(2_147_483_647)
    .openapi({ param: { name: 'id', in: 'path' } }),
});
export const jobRoutes = ({ db, logos, now }: Parts) =>
  router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/jobs',
        summary: 'Open jobs, filtered and sorted',
        request: { query: JobQuery },
        responses: {
          200: json(z.object({ jobs: z.array(Card), total: z.number().int(), checkedAt: z.string().nullable() })),
          400: problem('A filter is not valid'),
        },
      }),
      async (c) =>
        c.json(
          await listJobs(db, c.req.valid('query'), c.var.person ? await viewer(db, c.var.person.id, now()) : nobody),
          200,
        ),
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/counts',
        summary: 'How many open jobs say each thing, for the filters',
        request: { query: Filters },
        responses: { 200: json(Counts), 400: problem('A filter is not valid') },
      }),
      async (c) =>
        c.json(
          await countJobs(db, c.req.valid('query'), c.var.person ? await viewer(db, c.var.person.id, now()) : nobody),
          200,
        ),
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/jobs/{id}',
        summary: 'Everything about one job',
        request: { params: Id },
        responses: { 200: json(Job), 404: problem('No such job') },
      }),
      async (c) => {
        const j = await getJob(
          db,
          c.req.valid('param').id,
          c.var.person ? await viewer(db, c.var.person.id, now()) : nobody,
          now(),
        );
        return j ? c.json(j, 200) : c.json({ problem: 'That job isn’t here.' }, 404);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/sources',
        summary: 'Where jobs come from, and when each was last checked',
        responses: {
          200: json(
            z.array(
              z.object({
                name: z.string(),
                checkedAt: z.string().nullable(),
                problem: z.boolean(),
                found: z.number().int(),
              }),
            ),
          ),
        },
      }),
      async (c) =>
        c.json(
          (
            await db.q<{ name: string; checked_at: string | null; problem: string | null; found: number }>(
              'SELECT name, checked_at, problem, found FROM sources ORDER BY found DESC, name',
            )
          ).map((s) => ({ name: s.name, checkedAt: s.checked_at, problem: !!s.problem, found: s.found })),
          200,
        ),
    )
    .get('/logos/:file', (c) => {
      const f = c.req.param('file'),
        path = join(logos, f);
      if (!LOGO.test(f) || f.startsWith('.') || !existsSync(path)) return c.body(null, 404);
      return c.body(new Uint8Array(readFileSync(path)), 200, {
        'content-type': 'image/png',
        'cache-control': 'public, max-age=86400',
      });
    });
