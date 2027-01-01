import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRoute, z } from '@hono/zod-openapi';
import { learnNext, READY } from '../learn.ts';
import { boardFrom, boardId } from '../employers.ts';
import { SOURCES } from '../worker.ts';
import { plan } from '../store.ts';
import { almost, countJobs, getJob, listJobs, nobody, viewer } from '../jobs.ts';
import { body, json, LOGO, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { Card, Counts, Filters, Job, JobQuery } from '../schemas.ts';

export const Id = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .max(2_147_483_647)
    .openapi({ param: { name: 'id', in: 'path' } }),
});
const MOST_REPORTS = 300,
  MOST_COMPANIES = 50;
const Learn = z.object({
  ready: z.boolean(),
  /** Jobs the student could take, with something still missing. */
  open: z.number().int(),
  steps: z.array(z.object({ skill: z.string(), jobs: z.array(z.number().int()) })),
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
          200: json(
            z.object({
              jobs: z.array(Card),
              total: z.number().int(),
              stated: z.number().int(),
              checkedAt: z.string().nullable(),
            }),
          ),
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
        method: 'post',
        path: '/jobs/{id}/report',
        summary: 'Say that a post looks wrong',
        description: 'Open to everyone. Who sent it is not recorded.',
        request: {
          params: Id,
          body: body(
            z.object({ why: z.enum(['scam', 'closed', 'wrong', 'other']), note: z.string().trim().max(1000) }),
          ),
        },
        responses: {
          200: json(z.object({ ok: z.literal(true) })),
          400: problem('Not valid'),
          404: problem('No such job'),
          429: problem('Too many today'),
        },
      }),
      async (c) => {
        const { why, note } = c.req.valid('json');
        const [n] = await db.q<{ n: number }>('SELECT count(*)::int AS n FROM reports WHERE at > $1', [
          new Date(now().getTime() - 86_400_000),
        ]);
        if (n!.n >= MOST_REPORTS)
          return c.json({ problem: 'Too many reports came in today. Try again tomorrow.' }, 429);
        const kept = await db.q(
          'INSERT INTO reports (job_id, title, company, url, why, note, at) SELECT id, title, company, url, $2, $3, $4 FROM jobs WHERE id = $1 RETURNING id',
          [c.req.valid('param').id, why, note, now()],
        );
        return kept.length ? c.json({ ok: true as const }, 200) : c.json({ problem: 'That job isn’t here.' }, 404);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/learn',
        summary: 'Which skill would complete the most jobs I can take',
        description: 'Not ready until learnNext() in server/learn.ts is written.',
        responses: { 200: json(Learn), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        if (!READY) return c.json({ ready: false, open: 0, steps: [] }, 200);
        const open = await almost(db, await viewer(db, p.id, now()));
        return c.json({ ready: true, open: open.length, steps: learnNext(open) }, 200);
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
    .openapi(
      createRoute({
        method: 'post',
        path: '/sources',
        summary: 'Add an employer by a link to its job page',
        description: 'Everyone gets its student jobs in Canada. Who added it is not recorded.',
        request: {
          body: body(z.object({ url: z.string().trim().max(500), company: z.string().trim().min(2).max(60) })),
        },
        responses: {
          200: json(z.object({ already: z.boolean() })),
          400: problem('Not a page Workterm can read'),
          401: problem('Signed out'),
          429: problem('Too many today'),
        },
      }),
      async (c) => {
        if (!c.var.person) return c.json(SIGN_IN, 401);
        const { url, company } = c.req.valid('json'),
          b = boardFrom(/^https?:/i.test(url) ? url : `https://${url}`);
        if (!b)
          return c.json(
            {
              problem:
                'Workterm can’t read that page yet. It reads links that start with job-boards.greenhouse.io, jobs.lever.co or jobs.ashbyhq.com, or that have bamboohr.com in them.',
            },
            400,
          );
        if (SOURCES.some((s) => s.id === boardId(b))) return c.json({ already: true }, 200);
        const [n] = await db.q<{ n: number }>('SELECT count(*)::int AS n FROM boards WHERE added AND at > $1', [
          new Date(now().getTime() - 86_400_000),
        ]);
        if (n!.n >= MOST_COMPANIES)
          return c.json({ problem: 'Enough companies were added today. Try again tomorrow.' }, 429);
        const fresh = await db.q(
          'INSERT INTO boards (provider, board, company, added, at) VALUES ($1, $2, $3, true, $4) ON CONFLICT DO NOTHING RETURNING board',
          [b.provider, b.board, company, now()],
        );
        if (fresh.length) await plan(db.q, 'scan', boardId(b), b.provider, now());
        return c.json({ already: !fresh.length }, 200);
      },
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
