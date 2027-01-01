import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createRoute, z } from '@hono/zod-openapi';
import { cleanEmail, SESSION_SECONDS, signIn, signOut, signUp, Tries } from '../auth.ts';
import { body, json, problem, router, SIGN_IN, type Env, type Parts } from '../http.ts';
import { Me } from '../schemas.ts';

const Login = z.object({
  email: z.email('Enter an email address').max(200),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
});
export const COOKIE = 'workterm';
const keep = (c: Context<Env>, token: string) =>
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_SECONDS,
    secure: process.env.NODE_ENV === 'production' && !!process.env.WORKTERM_HTTPS,
  });
export const accountRoutes = ({ db }: Parts) => {
  const tries = new Tries();
  return router()
    .openapi(
      createRoute({ method: 'get', path: '/me', summary: 'Who is signed in', responses: { 200: json(Me.nullable()) } }),
      async (c) => {
        const p = c.var.person;
        return c.json(
          p
            ? await db.as(p.id, async (q) => ({
                email: p.email,
                hasProfile: (await q('SELECT 1 FROM profiles')).length > 0,
                hasSetup: (await q('SELECT 1 FROM setups')).length > 0,
              }))
            : null,
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/account',
        summary: 'Make an account',
        request: { body: body(Login) },
        responses: { 200: json(Me), 400: problem('Not valid'), 409: problem('Taken') },
      }),
      async (c) => {
        const { email, password } = c.req.valid('json'),
          token = await signUp(db, email, password);
        if (!token) return c.json({ problem: 'That email already has an account. Sign in instead.' }, 409);
        keep(c, token);
        return c.json({ email: cleanEmail(email), hasProfile: false, hasSetup: false }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/session',
        summary: 'Sign in',
        request: { body: body(Login.extend({ password: z.string().min(1).max(200) })) },
        responses: {
          200: json(z.object({ ok: z.literal(true) })),
          400: problem('Not valid'),
          401: problem('Wrong'),
          429: problem('Too many tries'),
        },
      }),
      async (c) => {
        const { email, password } = c.req.valid('json'),
          who = cleanEmail(email);
        if (tries.blocked(who)) return c.json({ problem: 'Too many tries. Wait 15 minutes and try again.' }, 429);
        const token = await signIn(db, email, password);
        if (!token) {
          tries.add(who);
          return c.json({ problem: 'That email and password don’t match.' }, 401);
        }
        keep(c, token);
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/session',
        summary: 'Sign out',
        responses: { 200: json(z.object({ ok: z.literal(true) })) },
      }),
      async (c) => {
        const t = getCookie(c, COOKIE);
        if (t) await signOut(db, t);
        deleteCookie(c, COOKIE, { path: '/' });
        return c.json({ ok: true as const }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/account/data',
        summary: 'Everything saved about me',
        responses: { 200: json(z.record(z.string(), z.unknown())), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const data = await db.as(p.id, async (q) => ({
          email: p.email,
          profile: (await q('SELECT profile, updated_at FROM profiles'))[0] ?? null,
          resumes: await q('SELECT r.*, j.title, j.company FROM resumes r JOIN jobs j ON j.id = r.job_id'),
          letters: await q('SELECT l.*, j.title, j.company FROM letters l JOIN jobs j ON j.id = l.job_id'),
          applications: await q(
            'SELECT a.*, j.title, j.company, j.url FROM applications a JOIN jobs j ON j.id = a.job_id',
          ),
          setup: (await q('SELECT setup, updated_at FROM setups'))[0] ?? null,
          proofs: await q('SELECT fact, kind, label, url, created_at FROM proofs'),
          proofPages: await q('SELECT job_id, is_on, token, proofs FROM shares'),
          interviewNotes: await q('SELECT job_id, line, question, answer, at FROM notes ORDER BY at, id'),
          searches: await q('SELECT name, query, seen_at FROM searches'),
          keptPosts: await q('SELECT job_id, title, company, description, kept_at FROM kept_posts'),
          timeline: await q('SELECT job_id, at, what, detail FROM events ORDER BY at, id'),
          usage: await q('SELECT day, kind, n FROM usage'),
          unfinished: await q('SELECT kind, ref, state, result, started_at FROM work'),
        }));
        c.header('content-disposition', 'attachment; filename="workterm-my-data.json"');
        return c.json(data, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/account',
        summary: 'Delete my account and everything in it',
        request: { body: body(z.object({ password: z.string().min(1).max(200) })) },
        responses: {
          200: json(z.object({ ok: z.literal(true) })),
          400: problem('Not valid'),
          401: problem('Wrong password'),
          429: problem('Too many tries'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        if (tries.blocked(p.email)) return c.json({ problem: 'Too many tries. Wait 15 minutes and try again.' }, 429);
        const token = await signIn(db, p.email, c.req.valid('json').password);
        if (!token) {
          tries.add(p.email);
          return c.json({ problem: 'That password isn’t right.' }, 401);
        }
        await db.q('DELETE FROM users WHERE id = $1', [p.id]);
        deleteCookie(c, COOKIE, { path: '/' });
        return c.json({ ok: true as const }, 200);
      },
    );
};
