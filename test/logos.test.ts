import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { HttpError } from '../src/core/http.ts';
import type { HttpClient, Listing } from '../src/core/types.ts';
import { companyKey, LISTED, siteOf, websiteOf } from '../src/logos/company.ts';
import { imageType, painter } from '../src/logos/image.ts';
import { iconsIn, type LogoHttp } from '../src/logos/logos.ts';
import { engine, listing } from './engine.ts';
import { reader, source } from './reading.ts';

const DAY = 86_400_000;
/** A square PNG with a white stripe, or one plain color. */
function png(size: number, plain = false): Buffer {
  const part = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]),
      n = Buffer.alloc(4),
      c = Buffer.alloc(4);
    n.writeUInt32BE(data.length);
    c.writeUInt32BE(crc32(body));
    return Buffer.concat([n, body, c]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const dot = (i: number) => (!plain && i > size / 4 && i < size / 2 ? [255, 255, 255] : [200, 30, 30]),
    row = Buffer.from([0, ...Array.from({ length: size }, (_, i) => dot(i)).flat()]);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    part('IHDR', head),
    part('IDAT', deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))),
    part('IEND', Buffer.alloc(0)),
  ]);
}
const svg = (inside: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" width="100" height="100">${inside}</svg>`;
/** Pretend websites by address, some of which send visitors elsewhere. */
function web(pages: Record<string, string | Uint8Array>, moved: Record<string, string> = {}) {
  const asked: string[] = [];
  const http: HttpClient & LogoHttp = {
    text: async (url) => {
      throw new HttpError(500, url);
    },
    json: async (url) => {
      throw new HttpError(500, url);
    },
    bytes: async (url, max) => {
      asked.push(url);
      const u = moved[url] ?? url,
        found = pages[u.replace(/\/$/, '')];
      if (found === undefined) throw new HttpError(404, url);
      const body = Buffer.from(found);
      if (body.length > max) throw new Error('Response too large');
      return { body, url: u };
    },
  };
  return { http, asked };
}
const at = (n: number, company: string, url: string) => listing(n, { company, url });
/** The real worker and the real painter. Gives each company's logo address. */
async function collect(t: test.TestContext, jobs: Listing[], http: HttpClient & LogoHttp) {
  const e = await reader(t, { http, sources: [source(() => jobs)], painter });
  const logo = async (id: number): Promise<string | null> => (await e.job(id)).logo;
  return { ...e, logo };
}

/* ---------- Whose logo is it ---------- */
test('a website is used only when it is certain', () => {
  const site = (company: string, url: string) => websiteOf({ company, url }, new Map());

  assert.equal(site('IBM', 'https://careers.ibm.com/job/1'), 'ibm.com');
  assert.equal(site('Ontario Energy Board', 'https://careers.oeb.ca/job/1'), 'oeb.ca');
  assert.equal(site('Halton Region', 'https://careers.halton.ca/job/1'), 'halton.ca');
  for (const [company, url, why] of [
    ['Acme', 'https://acme.wd3.myworkdayjobs.com/x', 'a job platform is not the company'],
    ['Acme', 'https://boards.greenhouse.io/acme/jobs/1', 'a job platform is not the company'],
    ['LinkedIn', 'https://www.linkedin.com/jobs/view/1', 'a site we never read'],
    ['Northwind Bakery', 'https://jobs.unrelated-agency.com/1', 'someone else’s site is not proof'],
    ['Acme', 'http://acme.com/1', 'not https'],
    ['Acme', 'https://127.0.0.1/acme', 'an address inside a network'],
    ['Acme', '', 'no link'],
  ] as const)
    assert.equal(site(company, url), null, why);
});
test('companies with similar names never share a logo', () => {
  const listed = new Map([[companyKey('Georgian'), 'georgian.io']]),
    site = (company: string) => websiteOf({ company, url: 'https://jobs.lever.co/x/1' }, listed);

  assert.equal(site('Georgian'), 'georgian.io');
  assert.equal(site('Georgian Inc.'), 'georgian.io');
  for (const c of ['Georgian College', 'Georgian Bay Hotels', 'The Georgian', 'Georgia'])
    assert.equal(site(c), null, c);
});
test('every entry in the checked list is a bare website', () => {
  assert.ok(LISTED.size > 0);
  for (const [name, site] of LISTED) {
    assert.ok(name);
    assert.match(site, /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[\w/.-]*)?$/i, name);
    assert.ok(siteOf(site.split('/')[0]!).includes('.'), name);
  }
});
test('a website that now belongs to someone else gives no logo', async (t) => {
  const { http } = web(
    { 'https://other.com': '<link rel="icon" href="/i.png">', 'https://other.com/i.png': png(180) },
    { 'https://acme.com': 'https://other.com/' },
  );

  const { logo } = await collect(t, [at(1, 'Acme', 'https://acme.com/jobs/1')], http);

  assert.equal(await logo(1), null);
});

/* ---------- Is it really a picture ---------- */
test('the real type of a file is read from its bytes', () => {
  assert.equal(imageType(png(4)), 'image/png');
  assert.equal(imageType(Buffer.from(svg(''))), 'image/svg+xml');
  assert.equal(imageType(Buffer.from('<!doctype html><html><svg></svg></html>')), null);
  assert.equal(imageType(Buffer.from('<html><body>Not found</body></html>')), null);
  assert.equal(imageType(Buffer.from('<!-- page --><html><body><svg></svg></body></html>')), null);
  assert.equal(imageType(Buffer.alloc(0)), null);
});
test('icons are listed largest first, and only over https', () => {
  const html = `<link rel="icon" sizes="16x16" href="/s.png"><link rel=icon sizes=192x192 href=/big.png><link rel="mask-icon" href="/m.svg"><link rel="stylesheet" href="/icon.css"><link rel="apple-touch-icon" href="t.png?a=1&amp;b=2"><link rel="icon" href="javascript:alert(1)"><link rel="icon" href="http://acme.com/x.png">`;

  assert.deepEqual(iconsIn(html, 'https://acme.com/en/'), [
    'https://acme.com/en/t.png?a=1&b=2',
    'https://acme.com/big.png',
    'https://acme.com/s.png',
    'https://acme.com/apple-touch-icon.png',
    'https://acme.com/favicon.ico',
  ]);
});
test('a real icon is saved as PNG; missing, tiny, huge, broken and pretend ones are not', async (t) => {
  const site = (name: string, icon: string | Uint8Array) => ({
    [`https://${name}.com`]: `<link rel="apple-touch-icon" href="https://${name}.com/i">`,
    [`https://${name}.com/i`]: icon,
  });
  const { http } = web({
    ...site('good', png(180)),
    'https://none.com': '<p>Hello</p>',
    ...site('tiny', png(16)),
    ...site('huge', Buffer.concat([png(180), Buffer.alloc(2_000_000)])),
    ...site('fake', '<!doctype html><html><body>Log in</body></html>'),
    ...site('broken', png(180).subarray(0, 60)),
    ...site('script', svg('<script>document.title="ran"</script><circle cx="5" cy="5" r="4" fill="#06c"/>')),
  });
  const names = ['Good', 'None', 'Tiny', 'Huge', 'Fake', 'Broken', 'Script'];

  const { logo, logos, app } = await collect(
    t,
    names.map((n, i) => at(i + 1, n, `https://careers.${n.toLowerCase()}.com/${i + 1}`)),
    http,
  );

  const saved: Record<string, string | null> = {};
  for (const [i, n] of names.entries()) saved[n] = await logo(i + 1);
  assert.deepEqual(saved, {
    Good: '/api/logos/good.com.png',
    None: null,
    Tiny: null,
    Huge: null,
    Fake: null,
    Broken: null,
    Script: '/api/logos/script.com.png',
  });
  assert.deepEqual(readdirSync(logos).sort(), ['good.com.png', 'script.com.png']);
  assert.equal(imageType(readFileSync(join(logos, 'script.com.png'))), 'image/png', 'an SVG is never kept as SVG');
  const r = await app.request('/logos/script.com.png');
  assert.deepEqual([r.status, r.headers.get('content-type')], [200, 'image/png']);
});
test('a white logo gets a dark plate, and an empty or plain picture is no logo', async () => {
  const p = await painter();
  try {
    const paint = (s: string) => p.paint(Buffer.from(s));
    const white = await paint(svg('<circle cx="5" cy="5" r="3" fill="#fff"/>')),
      blue = await paint(svg('<circle cx="5" cy="5" r="3" fill="#06c"/>'));

    assert.deepEqual(await corner(white!), [36, 39, 44, 255], 'dark behind white');
    assert.equal((await corner(blue!))[3], 0, 'nothing behind blue');
    assert.equal(await paint(svg('')), null, 'an empty picture is no logo');
    assert.ok(await p.paint(png(100)));
    assert.equal(await p.paint(png(100, true)), null, 'a plain square is no logo');
  } finally {
    await p.close();
  }
});
/** The top left dot of a picture, as red, green, blue and how solid it is. */
async function corner(image: Buffer): Promise<number[]> {
  const { launch } = await import('../src/resume/render.ts'),
    browser = await launch();
  try {
    return await (
      await browser.newPage()
    ).evaluate(
      async (src) => {
        const im = new Image();
        im.src = src;
        await im.decode();
        const c = document.createElement('canvas');
        c.width = c.height = im.width;
        const x = c.getContext('2d')!;
        x.drawImage(im, 0, 0);
        return [...x.getImageData(0, 0, 1, 1).data];
      },
      `data:image/png;base64,${image.toString('base64')}`,
    );
  } finally {
    await browser.close();
  }
}

/* ---------- Asking politely, and serving safely ---------- */
test('each website is asked once in 30 days, and an old logo survives a failed refresh', async (t) => {
  const pages: Record<string, string | Uint8Array> = {
      'https://acme.com': '<link rel="icon" href="/i.png">',
      'https://acme.com/i.png': png(180),
    },
    { http, asked } = web(pages);
  const { logo, logos, pass, settle } = await collect(
    t,
    [at(1, 'Acme', 'https://acme.com/jobs/1'), at(2, 'Acme', 'https://acme.com/jobs/2')],
    http,
  );
  assert.deepEqual(asked, ['https://acme.com', 'https://acme.com/i.png'], 'two jobs, one look');

  pass(29 * DAY);
  await settle();
  assert.equal(asked.length, 2);
  for (const k in pages) delete pages[k];
  pass(2 * DAY);
  await settle();

  assert.ok(asked.length > 2, 'asked again after 30 days');
  assert.equal(await logo(1), '/api/logos/acme.com.png');
  assert.ok(existsSync(join(logos, 'acme.com.png')));
});
test('only saved logos can be loaded, never another file', async (t) => {
  const { app, logos } = await engine(t);
  mkdirSync(join(logos, 'in'), { recursive: true });
  writeFileSync(join(logos, 'acme.com.png'), png(4));
  for (const f of ['.hidden.png', 'secret.txt', 'in/deep.png']) writeFileSync(join(logos, f), 'private');
  // A file beside the logo folder, where the database lives in the real app.
  const beside = join(logos, '..', `${logos.split('/').at(-1)}-secret.png`);
  writeFileSync(beside, 'private');
  t.after(async () => (await import('node:fs')).rmSync(beside, { force: true }));
  const ask = async (file: string) => (await app.request(`/logos/${file}`)).status;

  assert.equal(await ask('acme.com.png'), 200);
  for (const file of [
    'nope.png',
    '.hidden.png',
    'secret.txt',
    'in%2fdeep.png',
    `..%2f${beside.split('/').at(-1)}`,
    `%2e%2e%2f${beside.split('/').at(-1)}`,
    `..%5c${beside.split('/').at(-1)}`,
    '..%2f..%2fpackage.json',
    'acme.com.png%00.png',
  ])
    assert.equal(await ask(file), 404, file);
});
