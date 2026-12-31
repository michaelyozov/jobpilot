import { createRoute, z } from '@hono/zod-openapi';
import { body, json, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { later, today } from '../days.ts';
import { Block, Stage } from '../schemas.ts';
import { blocks } from '../../src/core/blocks.ts';
import type { Q } from '../db.ts';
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
    /** The last real interview, not a first screening call. */
    interviewOn: real,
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
    interviewOn: z.string().nullable(),
    /** 45 days after the last interview, for jobs in Ontario only. Many employers there have to answer by then. */
    replyBy: z.string().nullable(),
    hasResume: z.boolean(),
    hasLetter: z.boolean(),
    /** The post was kept on the day they applied. */
    hasPost: z.boolean(),
    timeline: z.array(z.object({ at: z.string(), what: z.string(), detail: z.string() })),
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
  interview_on: string | null;
  areas: string[];
  r: boolean;
  l: boolean;
  k: boolean;
  timeline: { at: string; what: string; detail: string }[] | null;
  created_at: string;
}
/** Really delete what was taken off the list more than an hour ago. */
const clear = (q: Q, now: Date, job: number | null = null) =>
  q('DELETE FROM applications WHERE removed_at < $1 AND ($2::int IS NULL OR job_id = $2)', [
    new Date(now.getTime() - 3_600_000),
    job,
  ]);
/** O. Reg. 476/24, section 5. */
const REPLY_DAYS = 45;
const WENT = ['applied', 'test', 'interview', 'offer'];
/** Write down one thing that happened. Pressing undo soon after takes it back, so the timeline shows what is true. */
async function happened(q: Q, person: string, job: number, at: Date, was: string | null, stage: string): Promise<void> {
  const [last] = await q<{ id: number; what: string; detail: string; at: string }>(
    'SELECT id, what, detail, at FROM events WHERE job_id = $1 ORDER BY at DESC, id DESC LIMIT 1',
    [job],
  );
  if (was && last?.what === was && last.detail === stage && at.getTime() - Date.parse(last.at) < 60_000) {
    await q('DELETE FROM events WHERE id = $1', [last.id]);
    return;
  }
  await q('INSERT INTO events (user_id, job_id, at, what, detail) VALUES ($1, $2, $3, $4, $5)', [
    person,
    job,
    at,
    stage,
    was ?? '',
  ]);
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
        const rows = await db.as(p.id, async (q) => {
          await clear(q, now());
          return q<Line>(
            `SELECT a.*, j.title, j.company, c.logo, c.hue, j.areas, j.locations, j.deadline, j.closed_at, EXISTS (SELECT FROM resumes r WHERE r.job_id = a.job_id) AS r, EXISTS (SELECT FROM letters l WHERE l.job_id = a.job_id) AS l, EXISTS (SELECT FROM kept_posts k WHERE k.job_id = a.job_id) AS k, (SELECT json_agg(json_build_object('at', e.at, 'what', e.what, 'detail', e.detail) ORDER BY e.at, e.id) FROM events e WHERE e.job_id = a.job_id) AS timeline FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id WHERE a.removed_at IS NULL ORDER BY a.created_at DESC, a.job_id`,
          );
        });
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
              interviewOn: a.interview_on,
              replyBy: a.interview_on && a.areas.includes('Ontario') ? later(a.interview_on, REPLY_DAYS) : null,
              hasResume: a.r,
              hasLetter: a.l,
              hasPost: a.k,
              timeline: a.timeline ?? [],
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
          await clear(q, now(), id);
          await q('UPDATE applications SET removed_at = NULL WHERE job_id = $1', [id]);
          const was = (await q<{ stage: string }>('SELECT stage FROM applications WHERE job_id = $1', [id]))[0]?.stage;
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
            interview_on: x.interviewOn,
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
          const stage = x.stage ?? was ?? 'saved';
          if (stage !== was) await happened(q, p.id, id, now(), was ?? null, stage);
          // Keep the post on the way out of "saved". It often disappears before the interview. The first copy stays for
          // good: it's the one they applied to, whatever the post says later.
          if (WENT.includes(stage) && !WENT.includes(was ?? 'saved'))
            await q(
              `INSERT INTO kept_posts (user_id, job_id, title, company, description, facts, kept_at)
              SELECT $1, id, title, company, description, facts, $3 FROM jobs WHERE id = $2 AND description <> ''
              ON CONFLICT DO NOTHING`,
              [p.id, id, now()],
            );
        });
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/applications/{id}/post',
        summary: 'The post as it was when I applied',
        request: { params: Id },
        responses: {
          200: json(z.object({ title: z.string(), company: z.string(), post: z.array(Block), keptAt: z.string() })),
          401: problem('Signed out'),
          404: problem('Nothing kept'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const [k] = await db.as(p.id, (q) =>
          q<{ title: string; company: string; description: string; kept_at: string }>(
            'SELECT k.title, k.company, k.description, k.kept_at FROM kept_posts k JOIN applications a USING (user_id, job_id) WHERE k.job_id = $1 AND a.removed_at IS NULL',
            [c.req.valid('param').id],
          ),
        );
        return k
          ? c.json({ title: k.title, company: k.company, post: blocks(k.description), keptAt: k.kept_at }, 200)
          : c.json({ problem: 'There’s no saved copy of this post.' }, 404);
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/applications/{id}',
        summary: 'Take a job off my list',
        description: 'It is really deleted after an hour. Until then, saving it again brings everything back.',
        request: { params: Id },
        responses: { 200: json(z.object({ ok: z.literal(true) })), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        await db.as(p.id, async (q) => {
          await clear(q, now());
          await q('UPDATE applications SET removed_at = $2 WHERE job_id = $1', [c.req.valid('param').id, now()]);
        });
        return c.json({ ok: true as const }, 200);
      },
    );
