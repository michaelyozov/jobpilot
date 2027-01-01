import { createRoute, z } from '@hono/zod-openapi';
import type { Draft, Profile } from '../../src/resume/profile.ts';
import { questionsFor } from '../backup.ts';
import { config } from '../config.ts';
import type { Q } from '../db.ts';
import type { Facts } from '../facts.ts';
import { body, json, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { KINDS, linesFrom, sendable, sentencesOf, shorten, STARTERS, trimmed, within } from '../starters.ts';
import { Id } from './jobs.ts';

const Question = z
  .object({
    key: z.string(),
    line: z.string(),
    entry: z.string(),
    at: z.number().int(),
    where: z.string(),
    original: z.array(z.string()),
    why: z.array(z.object({ rule: z.enum(['number', 'reworded', 'skill']), text: z.string() })),
    question: z.string(),
    /** Put these in place of the line to go back to their own words. Null when it is already in their words. */
    back: z.array(z.object({ text: z.string(), sources: z.array(z.string()) })).nullable(),
    answer: z.string().nullable(),
    skipped: z.boolean(),
  })
  .openapi('Question');
const Note = z
  .object({ id: z.number().int(), line: z.string(), question: z.string(), answer: z.string(), at: z.string() })
  .openapi('InterviewNote');
const Ok = z.object({ ok: z.literal(true) });
const Starter = z
  .object({
    kind: z.enum(KINDS),
    name: z.string(),
    section: z.enum(['projects', 'experience']),
    questions: z.array(z.object({ id: z.string(), ask: z.string() })),
  })
  .openapi('Starter');
const Lines = z
  .object({
    lines: z.array(z.object({ text: z.string(), from: z.array(z.string()), by: z.enum(['ai', 'you']) })),
    section: z.enum(['projects', 'experience']),
    /** The name of the job, exactly as they typed it. */
    title: z.string().nullable(),
    /** Why these are their own sentences, or why there are none. */
    problem: z.string().nullable(),
    left: z.array(z.object({ text: z.string(), why: z.string() })),
  })
  .openapi('StarterLines');
/** The website stops waiting for the engine after 30 seconds. */
const PATIENCE = 20_000;
interface Saved {
  id: number;
  key: string;
  line: string;
  question: string;
  answer: string | null;
  at: string;
}

export const practiceRoutes = ({ db, desk, now }: Parts) => {
  const questions = async (q: Q, id: number) => {
    const [r] = await q<{ draft: { draft: Draft }; profile: Profile; facts: Facts }>(
        'SELECT r.draft, r.profile, j.facts FROM resumes r JOIN jobs j ON j.id = r.job_id WHERE r.job_id = $1',
        [id],
      ),
      saved = await q<Saved>('SELECT id, key, line, question, answer, at FROM notes WHERE job_id = $1 ORDER BY id', [
        id,
      ]);
    const asks = r?.facts.requirements ?? [],
      must = asks.filter((x) => x.must),
      main = (must.length ? must : asks).flatMap((x) => x.skills);
    return {
      saved,
      questions: (r ? questionsFor(r.draft.draft, r.profile, main) : []).map((x) => {
        const s = saved.find((y) => y.key === x.key);
        return { ...x, answer: s?.answer ?? null, skipped: !!s && s.answer === null };
      }),
    };
  };
  return router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/jobs/{id}/questions',
        summary: 'Up to three lines of my resume to be ready to explain, and my notes',
        request: { params: Id },
        responses: {
          200: json(z.object({ questions: z.array(Question), notes: z.array(Note) })),
          401: problem('Signed out'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          { questions: asked, saved } = await db.as(p.id, (q) => questions(q, id));
        return c.json(
          {
            questions: asked,
            notes: saved.flatMap(({ key: _, answer, ...s }) => (answer === null ? [] : [{ ...s, answer }])),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/jobs/{id}/questions',
        summary: 'Answer one in my own words, or skip it',
        description: 'An answer of null is a skip. Answers are notes for the interview, and never change my facts.',
        request: {
          params: Id,
          body: body(
            z.object({
              key: z.string().max(40),
              answer: z.string().trim().min(1, 'Write a few words, or skip it').max(1000).nullable(),
            }),
          ),
        },
        responses: {
          200: json(Question),
          400: problem('Not valid'),
          401: problem('Signed out'),
          404: problem('That line is gone'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          { key, answer } = c.req.valid('json');
        const done = await db.as(p.id, async (q) => {
          const x = (await questions(q, id)).questions.find((y) => y.key === key);
          if (!x) return null;
          await q(
            'INSERT INTO notes (user_id, job_id, key, line, question, answer, at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (user_id, job_id, key) DO UPDATE SET question = $5, answer = $6, at = $7',
            [p.id, id, key, x.line, x.question, answer, now()],
          );
          return { ...x, answer, skipped: answer === null };
        });
        return done
          ? c.json(done, 200)
          : c.json({ problem: 'That line has changed since. Reload to see the new questions.' }, 404);
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/jobs/{id}/questions/{note}',
        summary: 'Delete one of my notes',
        request: {
          params: Id.extend({
            note: z.coerce
              .number()
              .int()
              .positive()
              .max(2_147_483_647)
              .openapi({ param: { name: 'note', in: 'path' } }),
          }),
        },
        responses: { 200: json(Ok), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id, note } = c.req.valid('param');
        await db.as(p.id, (q) => q('DELETE FROM notes WHERE id = $1 AND job_id = $2', [note, id]));
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/starters',
        summary: 'Real things to start from, each with a few short questions',
        responses: { 200: json(z.array(Starter)) },
      }),
      (c) =>
        c.json(
          STARTERS.map(({ questions: asks, ...s }) => ({ ...s, questions: asks.map(({ id, ask }) => ({ id, ask })) })),
          200,
        ),
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/starters',
        summary: 'Turn my answers into up to three short true lines',
        description: 'Nothing is saved. A line joins my facts only when I send it to /profile or /profile/lines.',
        request: {
          body: body(z.object({ kind: z.enum(KINDS), answers: z.record(z.string().max(20), z.string().max(1000)) })),
        },
        responses: { 200: json(Lines), 400: problem('Not valid'), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { kind, answers } = c.req.valid('json'),
          at = KINDS.indexOf(kind),
          starter = STARTERS[at]!;
        if (Object.keys(answers).some((id) => !starter.questions.some((x) => x.id === id)))
          return c.json({ problem: 'One of those answers isn’t for a question here. Reload the page.' }, 400);
        if (!Object.values(answers).some((a) => a.trim()))
          return c.json({ problem: 'Answer at least one question first.' }, 400);
        const { title, use, left } = sentencesOf(kind, answers);
        type Said = Awaited<ReturnType<typeof shorten>> | null;
        let ai: Said = null,
          asked = false;
        if (sendable(use).length) {
          asked = true;
          let say: (lines: Said) => void = () => {};
          const said = new Promise<Said>((ok) => (say = ok));
          const no = await desk.start(p.id, 'starter', at, async (model) => {
            try {
              say(await shorten(model, config.writer, use));
            } catch (e) {
              // The person gets their own sentences now, and the desk still gives the try back.
              say(null);
              throw e;
            }
          });
          if (!no) ai = await within(said, PATIENCE);
        }
        const lines = linesFrom(use, ai ?? []),
          used = new Set(lines.flatMap((l) => l.from)),
          // Nothing they typed disappears without a word about it.
          rest = [...new Map(use.filter((s) => !used.has(s.said)).map((s) => [s.said, s])).values()].map((s) => ({
            text: s.said,
            why:
              lines.length === 3 && s.alone && trimmed(s.text)
                ? 'There’s room for three lines at a time. Use “Add another” for this one.'
                : 'This doesn’t say what you did yet. Start it with “I made” or “I fixed”.',
          }));
        return c.json(
          {
            lines,
            section: starter.section,
            title,
            problem: !lines.length
              ? 'There isn’t a line in there yet. Say what you did, like “I fixed” or “I made”.'
              : asked && !ai
                ? 'The AI is resting, so these are your own words, just shorter.'
                : null,
            left: [...left, ...rest],
          },
          200,
        );
      },
    );
};
