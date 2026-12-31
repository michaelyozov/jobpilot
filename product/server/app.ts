import { getCookie } from 'hono/cookie';
import { whoIs } from './auth.ts';
import { router, type Parts } from './http.ts';
import { accountRoutes, COOKIE } from './routes/account.ts';
import { jobRoutes } from './routes/jobs.ts';

export function makeApp(parts: Parts) {
  const root = router();
  root.use('*', async (c, next) => {
    // Another website can make a browser send this cookie, but it can't hide where the request came from.
    const origin = c.req.header('origin'); if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && origin && !parts.webOrigins.includes(origin)) return c.json({ problem: 'That request came from somewhere else.' }, 403);
    const token = getCookie(c, COOKIE); c.set('person', token ? await whoIs(parts.db, token) : null); await next(); c.header('x-content-type-options', 'nosniff'); if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
  });
  root.onError((e, c) => { console.error(e); return c.json({ problem: 'Something broke on our side. Nothing you saved is lost.' }, 500); });
  root.notFound((c) => c.json({ problem: 'Nothing here.' }, 404));
  const app = root.route('/', jobRoutes(parts)).route('/', accountRoutes(parts));
  app.doc31('/openapi.json', { openapi: '3.1.0', info: { title: 'Workterm', version: '0.1.0' }, servers: [{ url: '/api' }] });
  return app;
}
export type App = ReturnType<typeof makeApp>;
