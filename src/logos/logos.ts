import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Store } from '../core/db.ts';
import { siteOf, websiteOf } from './company.ts';
import { painter as openPainter, type Painter } from './image.ts';

export interface Fetched {
  body: Uint8Array;
  url: string;
}
export interface LogoHttp {
  bytes(url: string, max: number): Promise<Fetched>;
}
const DAY = 86_400_000,
  AGAIN = 30 * DAY,
  BATCH = 12,
  MAX_PAGE = 6 * 1024 * 1024,
  MAX_IMAGE = 1024 * 1024,
  TRIES = 6;
export const fileFor = (site: string): string => `${site.replace(/[^a-z0-9.-]/gi, '_')}.png`;

/** Icons a page offers, the ones most likely to be large and square first. */
export function iconsIn(html: string, base: string): string[] {
  const found: { url: string; rank: number }[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const at = (n: string) => {
      const m = new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
      return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/&amp;/g, '&');
    };
    const rel = at('rel').toLowerCase(),
      href = at('href');
    if (!/(^|\s)(icon|apple-touch-icon(-precomposed)?)(\s|$)/.test(rel) || !href || !URL.canParse(href, base)) continue;
    const url = new URL(href, base);
    if (url.protocol !== 'https:') continue;
    const size = Math.max(0, ...[...at('sizes').matchAll(/(\d+)x\d+/gi)].map((m) => Number(m[1])));
    found.push({
      url: url.href,
      rank: rel.includes('apple') ? 1000 + size : /svg/i.test(at('type') + href) ? 900 : size || 40,
    });
  }
  const own = ['/apple-touch-icon.png', '/favicon.ico'].map((p) => new URL(p, base).href);
  return [
    ...new Set([
      ...found
        .sort((a, b) => b.rank - a.rank)
        .map((f) => f.url)
        .slice(0, TRIES - 2),
      ...own,
    ]),
  ];
}

export class Logos {
  #store;
  #http;
  #dir;
  #open;
  constructor(store: Store, http: LogoHttp, dir: string, open: () => Promise<Painter> = openPainter) {
    this.#store = store;
    this.#http = http;
    this.#dir = dir;
    this.#open = open;
  }

  /** Where the page can load each company's logo, for the ones saved so far. */
  links(jobs: { company: string; url: string }[]): (string | null)[] {
    const have = new Set(
      (this.#store.db.prepare('SELECT domain FROM logos WHERE found=1').all() as { domain: string }[]).map(
        (r) => r.domain,
      ),
    );
    const memo = new Map<string, string | null>();
    return jobs.map((j) => {
      const k = `${j.company}\n${URL.canParse(j.url) ? new URL(j.url).hostname : ''}`;
      let v = memo.get(k);
      if (v === undefined) {
        const s = websiteOf(j);
        memo.set(k, (v = s && have.has(s) ? `/logos/${fileFor(s)}` : null));
      }
      return v;
    });
  }
  path(file: string): string | null {
    const p = join(this.#dir, file);
    return /^[a-z0-9._-]+\.png$/i.test(file) && !file.startsWith('.') && existsSync(p) ? p : null;
  }

  /** Websites still to look at, the company with the most jobs first. */
  due(): string[] {
    const now = this.#store.now(),
      last = new Map(
        (
          this.#store.db.prepare('SELECT domain, checked_at FROM logos').all() as {
            domain: string;
            checked_at: number;
          }[]
        ).map((r) => [r.domain, r.checked_at]),
      );
    const n = new Map<string, number>();
    for (const j of this.#store.rows()) {
      const s = websiteOf(j);
      if (s && now - (last.get(s) ?? -Infinity) > AGAIN) n.set(s, (n.get(s) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  }

  /** Look up a few logos. A site that fails is remembered, so it isn't asked again for 30 days. */
  async collect(): Promise<void> {
    const sites = this.due().slice(0, BATCH);
    if (!sites.length) return;
    mkdirSync(this.#dir, { recursive: true, mode: 0o700 });
    const p = await this.#open();
    try {
      await Promise.all(
        sites.map(async (site) => {
          const png = await this.#find(site, p).catch(() => null),
            file = join(this.#dir, fileFor(site));
          if (png) {
            writeFileSync(`${file}.new`, png);
            renameSync(`${file}.new`, file);
          }
          this.#store.db
            .prepare(
              'INSERT INTO logos VALUES (?,?,?) ON CONFLICT(domain) DO UPDATE SET found=max(found, excluded.found), checked_at=excluded.checked_at',
            )
            .run(site, png ? 1 : 0, this.#store.now());
        }),
      );
    } finally {
      await p.close();
    }
  }
  async #find(site: string, p: Painter): Promise<Buffer | null> {
    const own = siteOf(site.split('/')[0]!);
    let page: Fetched | null = null;
    for (const start of site.includes('/') || site.split('.').length > 2 ? [site] : [site, `www.${site}`]) {
      page = await this.#http.bytes(`https://${start}`, MAX_PAGE).catch(() => null);
      if (page) break;
    }
    // A site that now sends visitors to someone else's address is no longer proof of whose logo this is.
    if (!page || siteOf(new URL(page.url).hostname) !== own) return null;
    for (const url of iconsIn(Buffer.from(page.body).toString('utf8'), page.url)) {
      const image = await this.#http.bytes(url, MAX_IMAGE).catch(() => null),
        png = image && (await p.paint(image.body));
      if (png) return png;
    }
    return null;
  }
}
