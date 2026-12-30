import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { App } from '../src/core/app.ts';
import { Store } from '../src/core/db.ts';
import { PoliteHttp } from '../src/core/http.ts';
import { companyKey, LISTED, siteOf, websiteOf } from '../src/logos/company.ts';
import { imageType, painter } from '../src/logos/image.ts';
import { iconsIn, Logos, type LogoHttp } from '../src/logos/logos.ts';
import { createApi } from '../src/server.ts';
import type { Listing } from '../src/core/types.ts';

const job = (company: string, url: string): Listing => ({ source: 't', company, title: 'Intern', url, locations: [], kind: 'internship', terms: [], degrees: [], category: null, postedAt: 1 });
/** A square PNG with a white stripe, or one plain color. */
function png(size: number, plain = false): Buffer {
  const [r, g, b] = [200, 30, 30];
  const part = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc32(body)); return Buffer.concat([n, body, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: size }, (_, i) => Buffer.from(!plain && i > size / 4 && i < size / 2 ? [255, 255, 255] : [r!, g!, b!])))]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))), part('IEND', Buffer.alloc(0))]);
}
const web = (pages: Record<string, string | Uint8Array>, moved: Record<string, string> = {}) => { const asked: string[] = []; const http: LogoHttp = { bytes: async (url, max) => {
  asked.push(url); const u = moved[url] ?? url, p = pages[u.replace(/\/$/, '')]; if (p === undefined) throw new Error('HTTP 404'); const body = Buffer.from(p); if (body.length > max) throw new Error('Response too large'); return { body, url: u }; } }; return { http, asked }; };
async function collect(jobs: Listing[], http: LogoHttp, now = () => 1e12) {
  const store = new Store(':memory:', now), dir = join(mkdtempSync(join(tmpdir(), 'jobpilot-')), 'logos'); for (const j of jobs) store.upsertJob(j);
  const logos = new Logos(store, http, dir); await logos.collect(); return { store, logos, dir };
}

test('a website is used only when it is certain', () => {
  const none = new Map<string, string>(), at = (company: string, url: string) => websiteOf({ company, url }, none);
  assert.equal(at('IBM', 'https://careers.ibm.com/job/1'), 'ibm.com');
  assert.equal(at('Ontario Energy Board', 'https://careers.oeb.ca/job/1'), 'oeb.ca');
  assert.equal(at('Halton Region', 'https://careers.halton.ca/job/1'), 'halton.ca');
  assert.equal(at('Acme', 'https://acme.wd3.myworkdayjobs.com/x'), null, 'a job platform is not the company');
  assert.equal(at('Acme', 'https://boards.greenhouse.io/acme/jobs/1'), null);
  assert.equal(at('Northwind Bakery', 'https://jobs.unrelated-agency.com/1'), null, 'someone else’s site is not proof');
  assert.equal(at('Acme', 'http://acme.com/1'), null); assert.equal(at('Acme', 'https://127.0.0.1/acme'), null); assert.equal(at('Acme', ''), null);
});

test('companies with similar names never share a logo', () => {
  const listed = new Map([[companyKey('Georgian'), 'georgian.io']]), at = (company: string) => websiteOf({ company, url: 'https://jobs.lever.co/x/1' }, listed);
  assert.equal(at('Georgian'), 'georgian.io'); assert.equal(at('Georgian Inc.'), 'georgian.io');
  for (const c of ['Georgian College', 'Georgian Bay Hotels', 'The Georgian', 'Georgia']) assert.equal(at(c), null, c);
});

test('every entry in the checked list is a bare website', () => {
  for (const [name, site] of LISTED) { assert.ok(name); assert.match(site, /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[\w/.-]*)?$/i, name); assert.ok(siteOf(site.split('/')[0]!).includes('.')); }
});

test('the real type of a file is read from its bytes', () => {
  assert.equal(imageType(png(4)), 'image/png');
  assert.equal(imageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), 'image/svg+xml');
  assert.equal(imageType(Buffer.from('<!doctype html><html><svg></svg></html>')), null);
  assert.equal(imageType(Buffer.from('<html><body>Not found</body></html>')), null); assert.equal(imageType(Buffer.alloc(0)), null);
});

test('icons are listed largest first, and only over https', () => {
  const html = `<link rel="icon" sizes="16x16" href="/s.png"><link rel=icon sizes=192x192 href=/big.png><link rel="mask-icon" href="/m.svg"><link rel="stylesheet" href="/icon.css"><link rel="apple-touch-icon" href="t.png?a=1&amp;b=2"><link rel="icon" href="javascript:alert(1)"><link rel="icon" href="http://acme.com/x.png">`;
  assert.deepEqual(iconsIn(html, 'https://acme.com/en/'), ['https://acme.com/en/t.png?a=1&b=2', 'https://acme.com/big.png', 'https://acme.com/s.png', 'https://acme.com/apple-touch-icon.png', 'https://acme.com/favicon.ico']);
});

test('a real icon is saved as PNG; missing, tiny, huge and pretend ones are not', async () => {
  const icon = (n: string) => `<link rel="apple-touch-icon" href="https://${n}.com/i.png">`;
  const { http } = web({ 'https://good.com': icon('good'), 'https://good.com/i.png': png(180), 'https://none.com': '<p>Hello</p>', 'https://tiny.com': icon('tiny'), 'https://tiny.com/i.png': png(16),
    'https://huge.com': icon('huge'), 'https://huge.com/i.png': Buffer.concat([png(180), Buffer.alloc(2_000_000)]), 'https://fake.com': icon('fake'), 'https://fake.com/i.png': '<!doctype html><html><body>Log in</body></html>',
    'https://broken.com': icon('broken'), 'https://broken.com/i.png': png(180).subarray(0, 60),
    'https://script.com': '<link rel="icon" type="image/svg+xml" href="/i.svg">', 'https://script.com/i.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>document.title="ran"</script><circle cx="5" cy="5" r="4" fill="#06c"/></svg>' });
  const names = ['Good', 'None', 'Tiny', 'Huge', 'Fake', 'Broken', 'Script'], jobs = names.map((n) => job(n, `https://careers.${n.toLowerCase()}.com/1`));

  const { logos, dir } = await collect(jobs, http);

  assert.deepEqual(logos.links(jobs), ['/logos/good.com.png', null, null, null, null, null, '/logos/script.com.png']);
  assert.equal(imageType(readFileSync(join(dir, 'script.com.png'))), 'image/png', 'a downloaded SVG is never kept as SVG');
  assert.ok(!existsSync(join(dir, 'fake.com.png')));
});

test('a website that now belongs to someone else gives no logo', async () => {
  const { http } = web({ 'https://other.com': '<link rel="icon" href="/i.png">', 'https://other.com/i.png': png(180) }, { 'https://acme.com': 'https://other.com/' });
  const j = job('Acme', 'https://acme.com/jobs/1'); const { logos } = await collect([j], http);
  assert.deepEqual(logos.links([j]), [null]);
});

test('each website is asked once in 30 days, and an old logo survives a failed refresh', async () => {
  let t = 1e12; const pages: Record<string, string | Uint8Array> = { 'https://acme.com': '<link rel="icon" href="/i.png">', 'https://acme.com/i.png': png(180) }, { http, asked } = web(pages);
  const j = job('Acme', 'https://acme.com/jobs/1'), { logos } = await collect([j, job('Acme', 'https://acme.com/jobs/2')], http, () => t); const first = asked.length;

  t += 29 * 86_400_000; await logos.collect(); assert.equal(asked.length, first);
  t += 2 * 86_400_000; for (const k in pages) delete pages[k]; await logos.collect();

  assert.ok(asked.length > first); assert.deepEqual(logos.links([j]), ['/logos/acme.com.png']);
});

test('a white logo gets a dark plate, so it can be seen', async () => {
  const p = await painter();
  try {
    const white = await p.paint(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3" fill="#fff"/></svg>')), empty = await p.paint(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>'));
    assert.ok(white && white.length > 100); assert.equal(empty, null, 'an empty picture is no logo');
    assert.ok(await p.paint(png(100))); assert.equal(await p.paint(png(100, true)), null, 'a plain square is no logo');
  } finally { await p.close(); }
});

test('the logo client keeps the size limit and refuses private addresses', async () => {
  const http = new PoliteHttp({ checkAddress: async () => {}, fetch: (async () => new Response(Buffer.alloc(5000))) as unknown as typeof fetch });
  await assert.rejects(http.bytes('https://a.example/', 4000), /too large/); assert.equal((await http.bytes('https://b.example/', 6000)).body.length, 5000);
  await assert.rejects(new PoliteHttp().bytes('https://localhost/', 10), /private address/);
});

test('only the app itself can load logos, never another website', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'jobpilot-')), { http } = web({ 'https://acme.com': '<link rel="icon" href="/i.png">', 'https://acme.com/i.png': png(180) });
  const app = new App({ dir, dbPath: ':memory:', http: http as any, sources: [], model: {} as any }); app.store.upsertJob(job('Acme', 'https://acme.com/1')); await app.logos.collect();
  const { server } = createApi(app); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); t.after(() => server.close()); const { port } = server.address() as AddressInfo;
  const ask = (path: string, site?: string) => new Promise<number>((r) => request({ port, host: '127.0.0.1', path, headers: site ? { 'sec-fetch-site': site } : {} }, (x) => { x.resume(); r(x.statusCode!); }).end());
  assert.deepEqual(await Promise.all([ask('/logos/acme.com.png', 'same-origin'), ask('/logos/acme.com.png', 'cross-site'), ask('/logos/acme.com.png'), ask('/logos/nope.png', 'same-origin'), ask('/logos/..%2fjobpilot.db', 'same-origin')]), [200, 404, 404, 404, 404]);
});
