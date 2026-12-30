import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type { App } from './core/app.ts';
import { autostartAvailable, autostartOn, setAutostart } from './core/autostart.ts';
import { locationFit } from './core/matching.ts';
import { isStage } from './core/tracker.ts';
import type { JobStatus } from './core/types.ts';
import { normalizeProfile } from './resume/profile.ts';
import { resumeText } from './resume/extract.ts';
import { importResume } from './resume/tailor.ts';

const DIST = join(import.meta.dirname, '../web/dist');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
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
      case 'GET /api/state': return send(res, { profile: app.profile ?? null, settings: app.settings, scanning: app.scanning, lastScan: app.store.get('lastScan') ?? null, pending: app.store.pending(), email: app.email, checkingEmail: app.checkingEmail, answers: app.answers, autostart: autostartAvailable ? autostartOn() : null });
      case 'PUT /api/profile': app.store.set('profile', normalizeProfile(await json(req))); return send(res, app.profile);
      case 'POST /api/import': return send(res, await importResume(app.model, app.settings.tailorModel, await resumeText(new Uint8Array(await body(req)))));
      case 'PUT /api/settings': app.saveSettings(await json(req)); return send(res, app.settings);
      case 'POST /api/scan': app.scan().catch(() => {}); return send(res, { ok: true }, 202);
      case 'GET /api/jobs': { const { search } = app.settings; return send(res, app.store.jobs().map(({ description: _, ...j }) => ({ ...j, placeUnclear: locationFit(j.locations, search) === 'unknown', ...(({ score, estimate, appliedAt }) => ({ score, estimate, appliedAt }))(app.record(j.id)) }))); }
      case 'GET /api/jobs/:id': return send(res, { ...job, ...app.record(id), tailoring: work('tailor'), fill: app.fills.get(id) ?? null });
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
        app.store.setDescription(id, t.trim().slice(0, 40_000)); app.store.setStatus(id, 'described'); app.store.enqueue('score', 'model', id, true); return send(res, { ok: true });
      }
      case 'POST /api/jobs/:id/status': {
        const s = (await json(req)).status as JobStatus | 'restore';
        if (s === 'restore') { app.tracker.remove(id); app.restart(id); } else if (s === 'applied') app.tracker.apply(id); else if (s === 'skipped') app.store.setStatus(id, s); else throw new Bad('Invalid status');
        return send(res, { ok: true });
      }
      case 'GET /api/applications': return send(res, { applications: app.tracker.applications(), reminders: app.tracker.reminders(), suggestions: app.tracker.suggestions() });
      case 'POST /api/applications': {
        const b = await json(req), t = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 300) : '';
        if (!t(b.company) || !t(b.title)) throw new Bad('Enter a company and job title');
        const url = typeof b.url === 'string' ? b.url.trim().slice(0, 2000) : '';
        if (url && !(URL.canParse(url) && /^https?:$/.test(new URL(url).protocol))) throw new Bad('Enter a full web link, or leave it empty');
        return send(res, { id: app.tracker.add(t(b.company), t(b.title), url) }, 201);
      }
      case 'PUT /api/applications/:id': {
        const b = await json(req);
        if (b.stage !== undefined) { if (!isStage(b.stage)) throw new Bad('Invalid stage'); app.tracker.setStage(other, b.stage); }
        if (typeof b.notes === 'string') app.tracker.setNotes(other, b.notes);
        return send(res, { ok: true });
      }
      case 'POST /api/applications/:id/reminders': {
        const b = await json(req); if (typeof b.text !== 'string' || !b.text.trim() || !Number.isFinite(b.dueAt)) throw new Bad('Enter a reminder and a date');
        app.tracker.remind(other, b.text.trim(), b.dueAt); return send(res, { ok: true }, 201);
      }
      case 'POST /api/reminders/:id/done': app.tracker.finishReminder(other); return send(res, { ok: true });
      case 'POST /api/suggestions/:id': app.tracker.resolve(other, (await json(req)).accept === true); return send(res, { ok: true });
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
      } else await page(res, path);
    } catch (e) {
      if (!res.headersSent) send(res, { error: e instanceof Error ? e.message : 'Something went wrong' }, e instanceof Bad ? e.status : 400); else res.end();
    }
  });
  return { server, token };
}
