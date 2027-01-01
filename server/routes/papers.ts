import { swapTest } from '../swap.ts';
import type { Context } from 'hono';
import { createRoute, z } from '@hono/zod-openapi';
import type { Job as CoreJob } from '../../src/core/types.ts';
import type { Draft, Profile as Resume } from '../../src/resume/profile.ts';
import { tailor } from '../../src/resume/tailor.ts';
import { validateDraft } from '../../src/resume/validate.ts';
import { config } from '../config.ts';
import type { Facts } from '../facts.ts';
import { body, json, problem, router, SIGN_IN, type Env, type Parts } from '../http.ts';
import { writeLetter, type Letter } from '../letter.ts';
import { letterHtml, letterPdf, onScreen, resumeHtml, resumePdf } from '../paper.ts';
import { Profile } from '../schemas.ts';
import { Id } from './jobs.ts';

const line = z.string().max(1000),
  lines = z
    .array(
      z.object({
        id: z.string().max(20),
        bullets: z.array(z.object({ text: line, sources: z.array(z.string().max(20)).max(20) })).max(20),
      }),
    )
    .max(40);
export const DraftShape = z
  .object({
    summary: line,
    skills: z.array(z.object({ group: z.string().max(100), items: z.array(z.string().max(200)).max(60) })).max(20),
    projects: lines,
    experience: lines,
  })
  .openapi('Draft');
const LetterEdit = z.object({
  greeting: z.string().max(300),
  paragraphs: z.array(z.string().max(3000)).min(1).max(10),
  closing: z.string().max(300),
});
const LetterShape = LetterEdit.extend({
  proof: z.array(z.object({ text: z.string(), from: z.array(z.string()) })),
}).openapi('Letter');
const Doing = z
    .object({ state: z.enum(['running', 'done', 'failed']), problem: z.string().nullable(), startedAt: z.string() })
    .nullable(),
  Warn = z.array(z.object({ where: z.string(), problem: z.string() }));
/** Send back the one you started from. A save on top of a newer one is refused, so nobody's words are lost. */
const Version = z.string().datetime();
const CHANGED = { problem: 'This was changed in another window.' };
const ResumeOut = z.object({
    work: Doing,
    resume: z
      .object({
        draft: DraftShape,
        profile: Profile,
        cut: z.number().int(),
        warnings: Warn,
        updatedAt: z.string(),
        version: Version,
      })
      .nullable(),
  }),
  Swap = z.object({
    text: z.string(),
    /** It would still work with another company's name in it. */
    anyone: z.boolean(),
    because: z.array(z.string()),
  }),
  LetterOut = z.object({
    work: Doing,
    letter: LetterShape.nullable(),
    version: Version.nullable(),
    swap: z.array(Swap),
  });
const Ok = z.object({ ok: z.literal(true) }),
  start = {
    202: json(Ok),
    401: problem('Signed out'),
    404: problem('No such job'),
    409: problem('Not possible yet'),
    429: problem('Daily limit'),
    503: problem('Resting'),
  };
type Stored = { draft: Draft; cut: number };
const long = (now: Date) => now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'long' });

export const paperRoutes = ({ db, desk, now }: Parts) => {
  /** The job and the facts to write from, or why it can't be done. */
  const ready = async (person: string, id: number) => {
    const [job] = await db.q<{
      id: number;
      company: string;
      title: string;
      locations: string[];
      description: string;
      facts: Facts;
    }>('SELECT id, company, title, locations, description, facts FROM jobs WHERE id = $1', [id]);
    if (!job) return { problem: 'That job isn’t here.', status: 404 as const };
    const [mine] = await db.as(person, (q) => q<{ profile: Resume }>('SELECT profile FROM profiles'));
    if (!mine) return { problem: 'Add your resume first.', status: 409 as const };
    if (job.description.length < 200)
      return {
        problem: 'Workterm hasn’t been able to read this post, so it can’t write for it.',
        status: 409 as const,
      };
    return { job, profile: mine.profile, problem: undefined };
  };
  const doing = async (person: string, kind: string, id: number) => {
    const [w] = await db.as(person, (q) =>
      q<{ state: 'running' | 'done' | 'failed'; problem: string | null; started_at: string }>(
        'SELECT state, problem, started_at FROM work WHERE kind = $1 AND ref = $2',
        [kind, id],
      ),
    );
    return w ? { state: w.state, problem: w.problem, startedAt: w.started_at } : null;
  };
  const resumeOf = async (person: string, id: number) =>
    (
      await db.as(person, (q) =>
        q<{ draft: Stored; profile: Resume; updated_at: string; company: string }>(
          'SELECT r.draft, r.profile, r.updated_at, j.company FROM resumes r JOIN jobs j ON j.id = r.job_id WHERE r.job_id = $1',
          [id],
        ),
      )
    )[0];
  const letterOf = async (person: string, id: number) =>
    (
      await db.as(person, (q) =>
        q<{ letter: Letter; profile: Resume; updated_at: string; company: string }>(
          'SELECT l.letter, l.profile, l.updated_at, j.company FROM letters l JOIN jobs j ON j.id = l.job_id WHERE l.job_id = $1',
          [id],
        ),
      )
    )[0];
  /** Each sentence of a letter, and whether it could go to any company. */
  const swap = async (id: number, letter: Letter) => {
    const [job] = await db.q<{ company: string; title: string; description: string }>(
      'SELECT company, title, description FROM jobs WHERE id = $1',
      [id],
    );
    const others = await db.q<{ description: string }>(
      "SELECT description FROM jobs WHERE company <> $1 AND description <> '' ORDER BY id DESC LIMIT 80",
      [job!.company],
    );
    return swapTest(
      letter.paragraphs.flatMap((p) => p.split(/(?<=[.!?])\s+/)).filter(Boolean),
      job!,
      others.map((o) => o.description),
    );
  };
  /** The time of a save is also its version, so two saves never share one. */
  const LATER = (table: string) => `greatest($5::timestamptz, ${table}.updated_at + interval '1 millisecond')`;
  /** Saves over the version someone started from. Null when there is a newer one. */
  const edit = async (
    person: string,
    id: number,
    table: 'resumes' | 'letters',
    column: 'draft' | 'letter',
    value: unknown,
    from: string,
  ) => {
    const [r] = await db.as(person, (q) =>
      q<{ updated_at: string }>(
        `UPDATE ${table} SET ${column} = $3, updated_at = ${LATER(table)} WHERE user_id = $1 AND job_id = $2 AND date_trunc('milliseconds', updated_at) = $4::timestamptz RETURNING updated_at`,
        [person, id, JSON.stringify(value), from, now()],
      ),
    );
    return r?.updated_at ?? null;
  };
  /** Writing something for a job also saves the job, so it can be found again. */
  const keep = (
    person: string,
    id: number,
    table: 'resumes' | 'letters',
    column: 'draft' | 'letter',
    value: unknown,
    profile: Resume,
  ) =>
    db.as(person, async (q) => {
      await q(
        `INSERT INTO ${table} (user_id, job_id, ${column}, profile, updated_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (user_id, job_id) DO UPDATE SET ${column} = $3, profile = $4, updated_at = ${LATER(table)}`,
        [person, id, JSON.stringify(value), JSON.stringify(profile), now()],
      );
      await q("INSERT INTO applications (user_id, job_id, stage) VALUES ($1, $2, 'saved') ON CONFLICT DO NOTHING", [
        person,
        id,
      ]);
    });
  const file = (c: Context<Env>, pdf: Buffer, name: string) => {
    const safe = name
      .replace(/[^\p{L}\p{N} .-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return c.body(new Uint8Array(pdf), 200, {
      'content-type': 'application/pdf',
      'cache-control': 'no-store',
      'content-disposition': `attachment; filename="${safe.normalize('NFKD').replace(/[^\x20-\x7e]/g, '')}"; filename*=UTF-8''${encodeURIComponent(safe)}`,
    });
  };
  const page = (c: Context<Env>, html: string) =>
    c.html(html, 200, {
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox",
    });
  return router()
    .openapi(
      createRoute({
        method: 'post',
        path: '/jobs/{id}/resume',
        summary: 'Write a resume for this job from my facts',
        request: { params: Id },
        responses: start,
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          r = await ready(p.id, id);
        if (r.problem !== undefined) return c.json({ problem: r.problem }, r.status);
        const no = await desk.start(p.id, 'resume', id, async (model) => {
          const words = r.job.facts.requirements.flatMap((x) => x.skills.map((term) => ({ term, required: x.must }))),
            { draft } = await tailor(model, config.writer, r.job as unknown as CoreJob, r.profile, [
              ...new Map(words.map((w) => [w.term, w])).values(),
            ]),
            { fitted } = await resumePdf(draft, r.profile);
          await keep(p.id, id, 'resumes', 'draft', { draft: fitted, cut: 0 }, r.profile);
        });
        return no ? c.json({ problem: no.problem }, no.status) : c.json({ ok: true as const }, 202);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/jobs/{id}/resume',
        summary: 'My resume for this job',
        request: { params: Id },
        responses: { 200: json(ResumeOut), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          r = await resumeOf(p.id, id);
        return c.json(
          {
            work: await doing(p.id, 'resume', id),
            resume: r
              ? {
                  draft: r.draft.draft,
                  cut: r.draft.cut,
                  profile: r.profile,
                  warnings: validateDraft(r.draft.draft, r.profile),
                  updatedAt: r.updated_at,
                  version: r.updated_at,
                }
              : null,
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/jobs/{id}/resume',
        summary: 'Save my edits',
        request: { params: Id, body: body(DraftShape.extend({ version: Version })) },
        responses: {
          200: json(z.object({ cut: z.number().int(), warnings: Warn, version: Version })),
          400: problem('Not valid'),
          401: problem('Signed out'),
          404: problem('Nothing to edit'),
          409: problem('Changed somewhere else'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          { version: from, ...draft } = c.req.valid('json'),
          r = await resumeOf(p.id, id);
        if (!r) return c.json({ problem: 'There’s no resume for this job yet.' }, 404);
        if (r.updated_at !== new Date(from).toISOString()) return c.json(CHANGED, 409);
        for (const k of ['projects', 'experience'] as const) {
          const ids = draft[k].map((e) => e.id);
          if (new Set(ids).size !== ids.length || ids.some((x) => !r.profile[k].some((e) => e.id === x)))
            return c.json({ problem: 'That resume has a part that isn’t yours.' }, 400);
        }
        let cut: number;
        try {
          ({ cut } = await resumePdf(draft, r.profile));
        } catch (e) {
          if (!/one page/.test(String(e))) throw e;
          return c.json({ problem: 'That’s too much for one page. Take something out, then it will save.' }, 400);
        }
        const version = await edit(p.id, id, 'resumes', 'draft', { draft, cut }, from);
        return version
          ? c.json({ cut, warnings: validateDraft(draft, r.profile), version }, 200)
          : c.json(CHANGED, 409);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/jobs/{id}/letter',
        summary: 'Write a cover letter for this job from my facts',
        request: { params: Id },
        responses: start,
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          r = await ready(p.id, id);
        if (r.problem !== undefined) return c.json({ problem: r.problem }, r.status);
        const no = await desk.start(p.id, 'letter', id, async (model) => {
          await keep(
            p.id,
            id,
            'letters',
            'letter',
            await writeLetter(model, config.writer, r.job, r.profile),
            r.profile,
          );
        });
        return no ? c.json({ problem: no.problem }, no.status) : c.json({ ok: true as const }, 202);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/jobs/{id}/letter',
        summary: 'My cover letter for this job',
        request: { params: Id },
        responses: { 200: json(LetterOut), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param');
        const r = await letterOf(p.id, id),
          letter = r?.letter ?? null;
        return c.json(
          {
            work: await doing(p.id, 'letter', id),
            letter,
            version: r?.updated_at ?? null,
            swap: letter ? await swap(id, letter) : [],
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/jobs/{id}/letter',
        summary: 'Save my edits to the letter',
        request: { params: Id, body: body(LetterEdit.extend({ version: Version })) },
        responses: {
          200: json(z.object({ version: Version })),
          400: problem('Not valid'),
          401: problem('Signed out'),
          404: problem('Nothing to edit'),
          409: problem('Changed somewhere else'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          { version: from, ...letter } = c.req.valid('json'),
          r = await letterOf(p.id, id);
        if (!r) return c.json({ problem: 'There’s no letter for this job yet.' }, 404);
        const version = await edit(p.id, id, 'letters', 'letter', { ...r.letter, ...letter }, from);
        return version ? c.json({ version }, 200) : c.json(CHANGED, 409);
      },
    )
    .get('/jobs/:id/resume/:as{pdf|preview}', async (c) => {
      const p = c.var.person,
        id = Number(c.req.param('id')),
        r = p && Number.isSafeInteger(id) ? await resumeOf(p.id, id) : null;
      if (!r) return c.body(null, 404);
      if (c.req.param('as') === 'preview')
        return page(c, onScreen(resumeHtml(r.draft.draft, r.profile), '0.55in 0.65in'));
      return file(
        c,
        (await resumePdf(r.draft.draft, r.profile)).pdf,
        `${r.profile.contact.name} - ${r.company} - Resume.pdf`,
      );
    })
    .get('/jobs/:id/letter/:as{pdf|preview}', async (c) => {
      const p = c.var.person,
        id = Number(c.req.param('id')),
        r = p && Number.isSafeInteger(id) ? await letterOf(p.id, id) : null;
      if (!r) return c.body(null, 404);
      if (c.req.param('as') === 'preview')
        return page(c, onScreen(letterHtml(r.letter, r.profile, long(now())), '1in'));
      return file(
        c,
        await letterPdf(r.letter, r.profile, long(now())),
        `${r.profile.contact.name} - ${r.company} - Cover letter.pdf`,
      );
    });
};
