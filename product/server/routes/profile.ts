import { createRoute, z } from '@hono/zod-openapi';
import { fileText } from '../../../src/resume/extract.ts';
import { normalizeProfile, type Profile as Resume } from '../../../src/resume/profile.ts';
import { importResume } from '../../../src/resume/tailor.ts';
import { config } from '../config.ts';
import type { Q } from '../db.ts';
import { body, json, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { skillsIn } from '../skills.ts';
import { Profile, ProfileIn, Work } from '../schemas.ts';

const Saved = z.object({ profile: Profile, version: z.number().int(), updatedAt: z.string() }).nullable(),
  Started = z.object({ ok: z.literal(true) });
const load = async (q: Q) =>
  (
    await q<{ profile: Resume; version: number; updated_at: string }>(
      'SELECT profile, version, updated_at FROM profiles',
    )
  )[0] ?? null;
export const profileRoutes = ({ db, desk, now }: Parts) =>
  router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/profile',
        summary: 'The facts I confirmed',
        responses: { 200: json(Saved), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const s = await db.as(p.id, load);
        return c.json(s && { profile: s.profile, version: s.version, updatedAt: s.updated_at }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/profile',
        summary: 'Confirm or change my facts',
        request: { body: body(z.object({ profile: ProfileIn, version: z.number().int().min(0) })) },
        responses: {
          200: json(z.object({ version: z.number().int() })),
          400: problem('Not valid'),
          401: problem('Signed out'),
          409: problem('Changed somewhere else'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const asked = c.req.valid('json');
        let profile: Resume;
        try {
          profile = normalizeProfile(asked.profile);
        } catch (e) {
          return c.json({ problem: `${(e as Error).message}.` }, 400);
        }
        const version = await db.as(p.id, async (q) => {
          const have = await load(q);
          if ((have?.version ?? 0) !== asked.version) return null;
          await q(
            'INSERT INTO profiles (user_id, profile, version, updated_at) VALUES ($1, $2, 1, $3) ON CONFLICT (user_id) DO UPDATE SET profile = $2, version = profiles.version + 1, updated_at = $3',
            [p.id, JSON.stringify(profile), now()],
          );
          await q("DELETE FROM work WHERE kind = 'upload'");
          return asked.version + 1;
        });
        return version
          ? c.json({ version }, 200)
          : c.json({ problem: 'Your resume was changed in another window. Reload this page to see it.' }, 409);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/profile/lines',
        summary: 'Add one thing I did, in my own words',
        request: {
          body: body(
            z.object({
              entry: z.string().max(20),
              text: z.string().trim().min(3, 'Write a few words').max(400),
              looking: z.array(z.string().max(60)).max(20).default([]),
            }),
          ),
        },
        responses: {
          200: json(z.object({ counts: z.array(z.string()) })),
          400: problem('Not valid'),
          401: problem('Signed out'),
          404: problem('No such entry'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { entry, text, looking } = c.req.valid('json');
        const ok = await db.as(p.id, async (q) => {
          const have = await load(q);
          if (!have) return false;
          const next = structuredClone(have.profile) as Omit<Resume, 'projects' | 'experience'> &
            Record<'projects' | 'experience', { id: string; bullets: { id?: string; text: string }[] }[]>;
          if (entry === 'skills') {
            const g = next.skills.at(-1);
            if (g) g.items.push(text);
            else next.skills.push({ group: 'Skills', items: [text] });
          } else {
            const e = [...next.projects, ...next.experience].find((x) => x.id === entry);
            if (!e) return false;
            e.bullets.push({ text });
          }
          await q('UPDATE profiles SET profile = $1, version = version + 1, updated_at = $2', [
            JSON.stringify(normalizeProfile(next)),
            now(),
          ]);
          return true;
        });
        const found = new Set(skillsIn(text));
        return ok
          ? c.json({ counts: looking.filter((s) => found.has(s)) }, 200)
          : c.json({ problem: 'That part of your resume isn’t there any more. Reload the page.' }, 404);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/profile/read',
        summary: 'Read a resume I already have',
        description:
          'Send a PDF, Word or text file as "file", or the words themselves as "text". The result waits at /profile/reading until it is confirmed.',
        request: {
          body: {
            content: {
              'multipart/form-data': {
                schema: z.object({
                  file: z.any().optional().openapi({ type: 'string', format: 'binary' }),
                  text: z.string().max(60_000).optional(),
                }),
              },
            },
            required: true,
          },
        },
        responses: {
          202: json(Started),
          400: problem('Can’t be read'),
          401: problem('Signed out'),
          409: problem('Busy'),
          413: problem('Too big'),
          429: problem('Daily limit'),
          503: problem('Resting'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { file, text: typed } = c.req.valid('form');
        let text = typed ?? '';
        if (file instanceof File) {
          if (file.size > 5 * 1024 * 1024)
            return c.json({ problem: 'That file is over 5 MB. Try a smaller one.' }, 413);
          try {
            text = await fileText(new Uint8Array(await file.arrayBuffer()));
          } catch (e) {
            return c.json(
              {
                problem: /^Use a PDF/.test((e as Error).message)
                  ? 'Workterm can read PDF, Word (.docx) and text files. That one is something else.'
                  : 'That file couldn’t be opened. It may be damaged or have a password.',
              },
              400,
            );
          }
        }
        if (text.replace(/\s+/g, ' ').trim().length < 100)
          return c.json(
            {
              problem: file
                ? 'There’s almost no text in that file. If it’s a scan or a picture, paste the words instead.'
                : 'That’s too short to be a resume. Paste the whole thing.',
            },
            400,
          );
        const no = await desk.start(p.id, 'upload', 0, (model) => importResume(model, config.writer, text));
        return no ? c.json({ problem: no.problem }, no.status) : c.json({ ok: true as const }, 202);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/profile/reading',
        summary: 'What was read from my resume, waiting for me to check it',
        responses: {
          200: json(
            z
              .object({
                state: Work.shape.state,
                problem: z.string().nullable(),
                startedAt: z.string(),
                read: z.object({ profile: Profile, unverified: z.array(z.string()) }).nullable(),
              })
              .nullable(),
          ),
          401: problem('Signed out'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const [w] = await db.as(p.id, (q) =>
          q<{
            state: 'running' | 'done' | 'failed';
            problem: string | null;
            started_at: string;
            result: { profile: Resume; unverified: string[] } | null;
          }>("SELECT state, problem, started_at, result FROM work WHERE kind = 'upload'"),
        );
        return c.json(w ? { state: w.state, problem: w.problem, startedAt: w.started_at, read: w.result } : null, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/profile/reading',
        summary: 'Throw away what was read',
        responses: { 200: json(Started), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        await db.as(p.id, (q) => q("DELETE FROM work WHERE kind = 'upload' AND state <> 'running'"));
        return c.json({ ok: true as const }, 200);
      },
    );
