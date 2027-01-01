import { randomBytes } from 'node:crypto';
import { createRoute, z } from '@hono/zod-openapi';
import type { Draft, Profile } from '../../src/resume/profile.ts';
import { body, json, problem, router, SIGN_IN, type Parts } from '../http.ts';
import { belongs, hide, KINDS, publicUrl, saidBy, shown, telling, type Proof } from '../proofs.ts';
import { Id } from './jobs.ts';

const ProofOut = z
  .object({
    id: z.number().int(),
    fact: z.string(),
    kind: z.enum(KINDS),
    label: z.string(),
    url: z.string().nullable(),
    /** The link stopped working. */
    broken: z.boolean(),
    /** What the line said when it was attached. */
    said: z.string(),
    /** The line it was attached to says something else now, so it isn't shown to anyone. */
    moved: z.boolean(),
  })
  .openapi('Proof');
const Share = z.object({
  on: z.boolean(),
  /** The end of the page's address. Null until it was turned on once. */
  token: z.string().nullable(),
  proofs: z.array(z.number().int()),
});
const Public = z.object({
  name: z.string(),
  lines: z.array(
    z.object({
      text: z.string(),
      where: z.string(),
      proofs: z.array(z.object({ kind: z.enum(KINDS), label: z.string(), url: z.string().nullable() })),
    }),
  ),
});
const MOST = 60;
interface Row extends Proof {
  misses: number;
}
interface ShareRow {
  is_on: boolean;
  token: string;
  proofs: number[];
}
export const proofRoutes = ({ db, now }: Parts) =>
  router()
    .openapi(
      createRoute({
        method: 'get',
        path: '/proofs',
        summary: 'Proof I attached to my resume lines',
        responses: { 200: json(z.array(ProofOut)), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        return db.as(p.id, async (q) => {
          const all = await q<Row>('SELECT id, fact, said, kind, label, url, misses FROM proofs ORDER BY id'),
            [mine] = await q<{ profile: Profile }>('SELECT profile FROM profiles');
          return c.json(
            all.map(({ misses, said, ...x }) => {
              const fact = mine ? belongs(mine.profile, { ...x, said }) : null;
              return { ...x, said, fact: fact ?? x.fact, broken: misses >= 2, moved: !fact };
            }),
            200,
          );
        });
      },
    )
    .openapi(
      createRoute({
        method: 'post',
        path: '/proofs',
        summary: 'Attach proof to a line',
        description:
          'A link, or a person who already agreed to be asked. Nothing is shown to anyone until it is shared.',
        request: {
          body: body(
            z.object({
              fact: z.string().regex(/^[a-z]+\d+$/),
              kind: z.enum(KINDS),
              label: z.string().trim().min(1).max(120),
              url: z.string().max(1000).nullable(),
              agreed: z.boolean().default(false),
            }),
          ),
        },
        responses: { 200: json(ProofOut), 400: problem('Not valid'), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const x = c.req.valid('json'),
          url = x.kind === 'person' ? null : publicUrl(x.url ?? '');
        if (x.kind === 'person' && !x.agreed) return c.json({ problem: 'Ask them first, then add them.' }, 400);
        if (x.kind !== 'person' && !url)
          return c.json({ problem: 'That isn’t a link other people can open. Paste the whole address.' }, 400);
        if (url && telling(url))
          return c.json({ problem: 'That link has an email or phone number in it. Use one that doesn’t.' }, 400);
        return db.as(p.id, async (q) => {
          const [mine] = await q<{ profile: Profile }>('SELECT profile FROM profiles');
          const said = mine && saidBy(mine.profile, x.fact);
          if (!said) return c.json({ problem: 'That line isn’t on your resume any more.' }, 400);
          const [n] = await q<{ n: number }>('SELECT count(*)::int AS n FROM proofs');
          if (n!.n >= MOST) return c.json({ problem: `You can attach ${MOST}. Remove one first.` }, 400);
          const [r] = await q<{ id: number }>(
            'INSERT INTO proofs (user_id, fact, kind, label, url, created_at, said) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
            [p.id, x.fact, x.kind, x.label, url, now(), said],
          );
          return c.json(
            { id: r!.id, fact: x.fact, kind: x.kind, label: x.label, url, said, broken: false, moved: false },
            200,
          );
        });
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/proofs/{id}',
        summary: 'Say that proof still shows a line, after the line changed',
        request: { params: Id, body: body(z.object({ fact: z.string().regex(/^[a-z]+\d+$/) })) },
        responses: {
          200: json(z.object({ ok: z.literal(true) })),
          400: problem('Not valid'),
          401: problem('Signed out'),
        },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { fact } = c.req.valid('json');
        return db.as(p.id, async (q) => {
          const [mine] = await q<{ profile: Profile }>('SELECT profile FROM profiles'),
            said = mine && saidBy(mine.profile, fact);
          if (!said) return c.json({ problem: 'That line isn’t on your resume any more.' }, 400);
          await q('UPDATE proofs SET fact = $2, said = $3 WHERE id = $1', [c.req.valid('param').id, fact, said]);
          return c.json({ ok: true as const }, 200);
        });
      },
    )
    .openapi(
      createRoute({
        method: 'delete',
        path: '/proofs/{id}',
        summary: 'Remove proof, here and on every page that shows it',
        request: { params: Id },
        responses: { 204: { description: 'Done' }, 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        await db.as(p.id, (q) => q('DELETE FROM proofs WHERE id = $1', [c.req.valid('param').id]));
        return c.body(null, 204);
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/jobs/{id}/share',
        summary: 'The proof page for this job’s resume',
        request: { params: Id },
        responses: { 200: json(Share), 401: problem('Signed out') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const [s] = await db.as(p.id, (q) =>
          q<ShareRow>('SELECT is_on, token, proofs FROM shares WHERE job_id = $1', [c.req.valid('param').id]),
        );
        return c.json({ on: s?.is_on ?? false, token: s?.token ?? null, proofs: s?.proofs ?? [] }, 200);
      },
    )
    .openapi(
      createRoute({
        method: 'put',
        path: '/jobs/{id}/share',
        summary: 'Choose what the proof page shows, and turn it on or off',
        description:
          'Off until the student turns it on. Turning it off works at once. `fresh` makes a new address and kills the old one.',
        request: {
          params: Id,
          body: body(
            z.object({
              on: z.boolean(),
              proofs: z.array(z.number().int()).max(MOST),
              fresh: z.boolean().default(false),
            }),
          ),
        },
        responses: { 200: json(Share), 401: problem('Signed out'), 409: problem('Nothing to share') },
      }),
      async (c) => {
        const p = c.var.person;
        if (!p) return c.json(SIGN_IN, 401);
        const { id } = c.req.valid('param'),
          x = c.req.valid('json');
        return db.as(p.id, async (q) => {
          if (!(await q('SELECT 1 FROM resumes WHERE job_id = $1', [id])).length)
            return c.json({ problem: 'Make a resume for this job first.' }, 409);
          const mine = (await q<{ id: number }>('SELECT id FROM proofs')).map((r) => r.id),
            proofs = [...new Set(x.proofs)].filter((n) => mine.includes(n));
          if (x.on && !proofs.length) return c.json({ problem: 'Pick at least one thing to show.' }, 409);
          const [s] = await q<ShareRow>(
            `INSERT INTO shares (user_id, job_id, token, is_on, proofs) VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (user_id, job_id) DO UPDATE SET is_on = $4, proofs = $5, token = CASE WHEN $6 THEN $3 ELSE shares.token END RETURNING is_on, token, proofs`,
            [p.id, id, randomBytes(9).toString('base64url'), x.on, proofs, x.fresh],
          );
          return c.json({ on: s!.is_on, token: s!.token, proofs: s!.proofs }, 200);
        });
      },
    )
    .openapi(
      createRoute({
        method: 'get',
        path: '/shared/{token}',
        summary: 'A proof page someone chose to share',
        description:
          'Only the name and the chosen lines. No email, phone, address or company applied to. Opening it is not recorded.',
        request: { params: z.object({ token: z.string().regex(/^[\w-]{12}$/) }) },
        responses: { 200: json(Public), 400: problem('Not valid'), 404: problem('No such page') },
      }),
      async (c) => {
        c.header('x-robots-tag', 'noindex, nofollow, noarchive');
        c.header('cache-control', 'private, no-store');
        const [s] = await db.q<{ user_id: string; proofs: number[]; draft: { draft: Draft }; profile: Profile }>(
          'SELECT s.user_id, s.proofs, r.draft, r.profile FROM shares s JOIN resumes r ON r.user_id = s.user_id AND r.job_id = s.job_id WHERE s.token = $1 AND s.is_on',
          [c.req.valid('param').token],
        );
        const proofs = s
            ? await db.as(s.user_id, async (q) => {
                const all = await q<Row>(
                    'SELECT id, fact, said, kind, label, url, misses FROM proofs WHERE id = ANY($1::int[]) AND misses < 2 ORDER BY id',
                    [s.proofs],
                  ),
                  [mine] = await q<{ profile: Profile }>('SELECT profile FROM profiles');
                // This resume may be older than their facts. Proof of a line they have since changed waits for them to look.
                return all.filter((x) => mine && belongs(mine.profile, x));
              })
            : [],
          lines = s ? shown(s.draft.draft, s.profile, proofs) : [];
        return s && lines.length
          ? c.json({ name: hide(s.profile.contact.name), lines }, 200)
          : c.json({ problem: 'This page isn’t here, or it was turned off.' }, 404);
      },
    );
