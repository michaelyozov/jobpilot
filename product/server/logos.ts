import type { Painter } from '../../src/logos/image.ts';
import { siteOf } from '../../src/logos/company.ts';
import { iconsIn, type Fetched, type LogoHttp } from '../../src/logos/logos.ts';
import { hueOf } from './color.ts';

/** A company's logo from its own website, redrawn as a plain PNG, with its main color. Null when there's nothing safe to use. */
export async function findLogo(
  site: string,
  http: LogoHttp,
  painter: Painter,
): Promise<{ png: Buffer; hue: number | null } | null> {
  const own = siteOf(site.split('/')[0]!);
  let page: Fetched | null = null;
  for (const start of site.includes('/') || site.split('.').length > 2 ? [site] : [site, `www.${site}`]) {
    page = await http.bytes(`https://${start}`, 6 * 1024 * 1024).catch(() => null);
    if (page) break;
  }
  if (!page || siteOf(new URL(page.url).hostname) !== own) return null;
  for (const url of iconsIn(Buffer.from(page.body).toString('utf8'), page.url)) {
    const image = await http.bytes(url, 1024 * 1024).catch(() => null),
      png = image && (await painter.paint(image.body));
    if (png) return { png, hue: hueOf(png) };
  }
  return null;
}
