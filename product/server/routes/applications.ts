import { createRoute, z } from '@hono/zod-openapi';
import { body, json, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { today } from '../days.ts';
import { Stage } from '../schemas.ts';
import { Id } from './jobs.ts';

const real = z.iso.date('Use a real date').nullable();
const Change = z
  .object({
    stage: Stage,
    appliedOn: real,
    nextStep: z.string().max(200),
    nextOn: real,
    notes: z.string().max(5000),
    seenCount: z.number().int().min(0).max(1_000_000).nullable(),
  })
  .partial();
const Application = z
  .object({
    jobId: z.number().int(),
    title: z.string(),
    company: z.string(),
    logo: z.string().nullable(),
    hue: z.number().int().nullable(),
    locations: z.array(z.string()),
    deadline: z.string().nullable(),
    closed: z.boolean(),
    stage: Stage,
    appliedOn: z.string().nullable(),
    nextStep: z.string(),
    nextOn: z.string().nullable(),
    notes: z.string(),
    seenCount: z.number().int().nullable(),
    hasResume: z.boolean(),
    hasLetter: z.boolean(),
    savedAt: z.string(),
  })
  .openapi('Application');
interface Line {
  job_id: number;
  title: string;
  company: string;
  logo: string | null;
  hue: number | null;
  locations: string[];
  deadline: string | null;
  closed_at: string | null;
  stage: z.infer<typeof Stage>;
  applied_on: string | null;
  next_step: string;
  next_on: string | null;
  notes: string;
  seen_count: number | null;
  r: boolean;
  l: boolean;
  created_at: string;
}
export const applicationRoutes = ({ db, now }: Parts) =>
  router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/applications',
        summary: 'Jobs I saved or applied to',
        responses: {
          200: json(z.object({ today: z.string(), all: z.array(Application) })),
          401: problem('Signed out'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const rows = await db.as(p.id, (q) =>
          q<Line>(
            'SELECT a.*, j.title, j.company, c.logo, c.hue, j.locations, j.deadline, j.closed_at, EXISTS (SELECT FROM resumes r WHERE r.job_id = a.job_id) AS r, EXISTS (SELECT FROM letters l WHERE l.job_id = a.job_id) AS l FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id ORDER BY a.created_at DESC, a.job_id',
          ),
        );
        return c.json(
          {
            today: today(now()),
            all: rows.map((a) => ({
              jobId: a.job_id,
              title: a.title,
              company: a.company,
              logo: a.logo && `/api/logos/${a.logo}`,
              hue: a.hue,
              locations: a.locations,
              deadline: a.deadline,
              closed: !!a.closed_at,
              stage: a.stage,
              appliedOn: a.applied_on,
              nextStep: a.next_step,
              nextOn: a.next_on,
              notes: a.notes,
              seenCount: a.seen_count,
              hasResume: a.r,
              hasLetter: a.l,
              savedAt: a.created_at,
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/applications/{id}',
        summary: 'Save a job, or change where I am with it',
        description:
          'Only what is sent changes. Moving past "saved" fills in today as the day applied, unless there is one.',
        request: { params: Id, body: body(Change) },
        responses: {
          200: json(z.object({ ok: z.literal(true) })),
          400: problem('Not valid'),
          401: problem('Signed out'),
          404: problem('No such job'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          x = c.req.valid('json');
        if (!(await db.q('SELECT 1 FROM jobs WHERE id = $1', [id])).length)
          return c.json({ problem: 'That job isn’t here.' }, 404);
        await db.as(p.id, async (q) => {
          await q(
            "INSERT INTO applications (user_id, job_id, stage, created_at) VALUES ($1, $2, 'saved', $3) ON CONFLICT DO NOTHING",
            [p.id, id, now()],
          );
          const set = Object.entries({
            stage: x.stage,
            applied_on: x.appliedOn,
            next_step: x.nextStep,
            next_on: x.nextOn,
            notes: x.notes,
            seen_count: x.seenCount,
          }).filter(([, v]) => v !== undefined);
          await q(
            `UPDATE applications SET ${[...set.map(([k], i) => `${k} = $${i + 3}`), 'updated_at = $2'].join(', ')} WHERE job_id = $1`,
            [id, now(), ...set.map(([, v]) => v)],
          );
          if (x.stage && !['saved', 'closed'].includes(x.stage) && x.appliedOn === undefined)
            await q('UPDATE applications SET applied_on = $2 WHERE job_id = $1 AND applied_on IS NULL', [
              id,
              today(now()),
            ]);
        });
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/applications/{id}',
        summary: 'Take a job off my list',
        request: { params: Id },
        responses: { 200: json(z.object({ ok: z.literal(true) })), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        await db.as(p.id, (q) => q('DELETE FROM applications WHERE job_id = $1', [c.req.valid('param').id]));
        return c.json({ ok: true as const }, 200);
      },
    );
