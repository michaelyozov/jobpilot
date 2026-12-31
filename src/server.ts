import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type { App, Decision } from './core/app.ts';
import { autostartAvailable, autostartOn, setAutostart } from './core/autostart.ts';
import { locationFit } from './core/matching.ts';
import { plain } from './core/plain.ts';
import { isStage } from './core/tracker.ts';
import { nextStep } from './core/steps.ts';
import { normalizeProfile } from './resume/profile.ts';
import { resumeText } from './resume/extract.ts';
import { importResume } from './resume/tailor.ts';

const DIST = join(import.meta.dirname, '../web/dist');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const MAX_BODY = 10 * 1024 * 1024;
class Bad extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }

async function body(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX_BODY) throw new Bad('That file is over 10 MB', 413); chunks.push(c); }
  return Buffer.concat(chunks);
}
const json = async (req: IncomingMessage) => { try { return JSON.parse((await body(req)).toString()); } catch (e) { throw e instanceof Bad ? e : new Bad('Invalid JSON'); } };

export function createApi(app: App, token = randomBytes(24).toString('base64url')): { server: Server; token: string } {
  const send = (res: ServerResponse, data: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    const route = `${req.method} ${path.replace(/\/\d+/, '/:id')}`;
    const id = Number(/\/jobs\/(\d+)/.exec(path)?.[1]), other = Number(/\/(\d+)/.exec(path)?.[1]);
    const job = id ? app.store.job(id) : undefined;
    if (id && !job) throw new Bad('Job not found', 404);
    const work = (kind: string) => app.store.db.prepare(`SELECT state, error FROM tasks WHERE key=? AND state IN ('pending','running')`).get(`${kind}:${id}`) !== undefined;
    switch (route) {
      case 'GET /api/state': return send(res, { profile: app.profile ?? null, settings: app.settings, scanning: app.scanning, lastScan: app.store.get('lastScan') ?? null, pending: app.store.pending().map((p) => p.kind === 'rerate' ? { ...p, count: app.toRate() } : p), email: app.email, checkingEmail: app.checkingEmail, answers: app.answers, version: app.store.version() + app.fills.size, draft: app.store.get('draft') ?? null, autostart: autostartAvailable ? autostartOn() : null });
      case 'PUT /api/profile': app.saveProfile(normalizeProfile(await json(req))); app.store.set('draft', null); return send(res, app.profile);
      // An imported resume waits here until the user says it is right. Nothing uses it before that.
      case 'PUT /api/draft': { const b = await json(req); app.store.set('draft', b.profile ? { profile: normalizeProfile(b.profile), unverified: (Array.isArray(b.unverified) ? b.unverified : []).filter((x: unknown) => typeof x === 'string').slice(0, 200) } : null); return send(res, app.store.get('draft')); }
      case 'POST /api/import': { const draft = await importResume(app.model, app.settings.tailorModel, await resumeText(new Uint8Array(await body(req)))); app.store.set('draft', draft); return send(res, draft); }
      case 'PUT /api/settings': app.saveSettings(await json(req)); return send(res, app.settings);
      case 'POST /api/scan': app.scan().catch(() => {}); return send(res, { ok: true }, 202);
      case 'GET /api/jobs': { const { search } = app.settings; const rows = app.store.rows(), logos = app.logos.links(rows); return send(res, rows.map((j, i) => ({ ...j, logo: logos[i], placeUnclear: locationFit(j.locations, search) === 'unknown', step: nextStep({ ...j, filled: app.fills.has(j.id) }) }))); }
      case 'GET /api/search': return send(res, app.store.search((new URL(req.url!, 'http://x').searchParams.get('q') ?? '').slice(0, 300)));
      case 'GET /api/jobs/:id': return send(res, { ...job, ...app.record(id), logo: app.logos.links([job!])[0], tailoring: work('tailor'), fill: app.fills.get(id) ?? null });
      case 'GET /api/jobs/:id/resume.pdf': {
        const pdf = app.pdf(id); if (!pdf) throw new Bad('No resume yet', 404);
        res.writeHead(200, { 'content-type': 'application/pdf' }); res.end(pdf); return;
      }
      case 'POST /api/jobs/:id/fill': return send(res, await app.fill(id));
      case 'PUT /api/answers': app.saveAnswers(await json(req)); return send(res, app.answers);
      case 'POST /api/answers/saved': { const b = await json(req); if (typeof b.question !== 'string' || typeof b.answer !== 'string' || !b.answer.trim()) throw new Bad('Enter an answer'); app.remember(b.question, b.answer); return send(res, { ok: true }); }
      case 'PUT /api/autostart': setAutostart((await json(req)).on === true); return send(res, { ok: true });
      case 'POST /api/jobs/:id/tailor': if (!job!.description) throw new Bad('Add the job description first'); app.store.enqueue('tailor', 'tailor', id, true); return send(res, { ok: true }, 202);
      case 'POST /api/jobs/:id/description': {
        const t = (await json(req)).text; if (typeof t !== 'string' || t.trim().length < 50) throw new Bad('Paste the full job description');
        return send(res, { undo: app.describe(id, t.trim().slice(0, 40_000)) });
      }
      case 'POST /api/jobs/:id/status': {
        const s = (await json(req)).status, d = (s === 'skipped' ? 'skip' : s) as Decision;
        if (!['skip', 'keep', 'unkeep', 'applied', 'restore', 'checked'].includes(d)) throw new Bad('Invalid status');
        return send(res, { undo: app.decide(id, d) });
      }
      case 'POST /api/jobs/:id/line': { const b = await json(req); if (typeof b.line !== 'string') throw new Bad('Choose a line'); await app.useOwn(id, b.line, b.own === true); return send(res, { ok: true }); }
      case 'POST /api/undo/:id': app.undo(other); return send(res, { ok: true });
      case 'GET /api/applications': return send(res, { applications: ((a) => { const logos = app.logos.links(a); return a.map((x, i) => ({ ...x, logo: logos[i] })); })(app.tracker.applications()), reminders: app.tracker.reminders(), suggestions: app.tracker.suggestions() });
      case 'POST /api/applications': {
        const b = await json(req), t = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 300) : '';
        if (!t(b.company) || !t(b.title)) throw new Bad('Enter a company and job title');
        const url = typeof b.url === 'string' ? b.url.trim().slice(0, 2000) : '';
        if (url && !(URL.canParse(url) && /^https?:$/.test(new URL(url).protocol))) throw new Bad('Enter a full web link, or leave it empty');
        return send(res, { id: app.tracker.add(t(b.company), t(b.title), url) }, 201);
      }
      case 'PUT /api/applications/:id': {
        const b = await json(req); let undo: number | undefined;
        if (b.stage !== undefined) { if (!isStage(b.stage)) throw new Bad('Invalid stage'); if (!app.store.job(other)) throw new Bad('Application not found', 404); undo = app.act(other, () => app.tracker.setStage(other, b.stage)); }
        if (typeof b.notes === 'string') app.tracker.setNotes(other, b.notes);
        return send(res, { undo });
      }
      case 'POST /api/applications/:id/reminders': {
        const b = await json(req); if (typeof b.text !== 'string' || !b.text.trim() || !Number.isFinite(b.dueAt)) throw new Bad('Enter a reminder and a date');
        app.tracker.remind(other, b.text.trim(), b.dueAt); return send(res, { ok: true }, 201);
      }
      case 'POST /api/reminders/:id/done': { const r = app.tracker.reminders().find((x) => x.id === other); if (!r) throw new Bad('Reminder not found', 404); return send(res, { undo: app.act(r.jobId, () => app.tracker.finishReminder(other)) }); }
      case 'POST /api/suggestions/:id': { const { accept } = await json(req), s = app.tracker.suggestions().find((x) => x.id === other); if (!s) throw new Bad('Suggestion not found', 404); return send(res, { undo: app.act(s.jobId, () => app.tracker.resolve(other, accept === true)) }); }
      case 'PUT /api/email': { const b = await json(req); await app.connectEmail(b.address, b.password); app.checkEmail(); return send(res, app.email); }
      case 'DELETE /api/email': await app.disconnectEmail(); return send(res, { ok: true });
      case 'POST /api/email/check': app.checkEmail(); return send(res, { ok: true }, 202);
      default: throw new Bad('Not found', 404);
    }
  }

  async function page(res: ServerResponse, path: string): Promise<void> {
    const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
    if (!file.startsWith(DIST + sep)) throw new Bad('Not found', 404);
    let data = await readFile(file).catch(() => { throw new Bad(path === '/' ? 'Run "npm run build" first' : 'Not found', 404); });
    if (path === '/') data = Buffer.from(data.toString().replace('__TOKEN__', token));
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(data);
  }

  const server = createServer(async (req, res) => {
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('cache-control', 'no-store');
    try {
      const port = (server.address() as { port: number }).port, hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      // The Host check stops another website from reaching this server through a domain that resolves to this computer.
      if (!hosts.includes(req.headers.host ?? '')) throw new Bad('Forbidden', 403);
      if (req.headers.origin && !hosts.some((h) => req.headers.origin === `http://${h}`)) throw new Bad('Forbidden', 403);
      const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
      if (path.startsWith('/api/')) {
        const given = Buffer.from(String(req.headers['x-token'] ?? '')), want = Buffer.from(token);
        if (given.length !== want.length || !timingSafeEqual(given, want)) throw new Bad('Reload the page', 401);
        await api(req, res, path);
      } else if (path.startsWith('/logos/')) {
        // An image can't send the token. The browser itself says which site is asking, and other sites are refused,
        // so none of them can find out which companies are in the list.
        const file = req.headers['sec-fetch-site'] === 'same-origin' ? app.logos.path(path.slice(7)) : null; if (!file) throw new Bad('Not found', 404);
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=86400', 'cross-origin-resource-policy': 'same-origin' }); res.end(await readFile(file));
      } else await page(res, path);
    } catch (e) {
      if (!res.headersSent) send(res, { error: e instanceof Error ? plain(e.message) : 'Something went wrong' }, e instanceof Bad ? e.status : 400); else res.end();
    }
  });
  return { server, token };
}
