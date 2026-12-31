import type { Browser } from 'playwright';
import { launch } from '../resume/render.ts';

export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/x-icon' | 'image/svg+xml';
/** The real type, read from the bytes. A name or header can say anything. */
export function imageType(b: Uint8Array): ImageType | null {
  const hex = Buffer.from(b.subarray(0, 8)).toString('hex'),
    ascii = Buffer.from(b.subarray(0, 12)).toString('latin1');
  if (hex === '89504e470d0a1a0a') return 'image/png';
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('00000100')) return 'image/x-icon';
  if (ascii.startsWith('RIFF') && ascii.endsWith('WEBP')) return 'image/webp';
  const head = Buffer.from(b.subarray(0, 2000))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();
  return /^(<\?xml|<!--|<!doctype svg|<svg)/i.test(head) && /<svg[\s>]/i.test(head) && !/<html[\s>]/i.test(head)
    ? 'image/svg+xml'
    : null;
}

export const SMALLEST = 64;
const SIZE = 192;
export interface Painter {
  paint(image: Uint8Array): Promise<Buffer | null>;
  close(): Promise<void>;
}

/**
 * Redraws images as plain PNG files inside an offline browser page. Scripts in an SVG never run when it is used as a picture,
 * and only the drawn pixels are kept.
 */
export async function painter(): Promise<Painter> {
  const browser: Browser = await launch(),
    page = await (await browser.newContext({ offline: true })).newPage();
  return {
    async paint(image) {
      const type = imageType(image);
      if (!type) return null;
      const url = await page
        .evaluate(
          async ({ src, vector, smallest, size }) => {
            const im = new Image();
            im.src = src;
            const ok = await Promise.race([
              im.decode().then(
                () => true,
                () => false,
              ),
              new Promise<boolean>((r) => setTimeout(() => r(false), 5000)),
            ]);
            if (!ok) return null;
            const w = im.naturalWidth || size,
              h = im.naturalHeight || size;
            if ((!vector && Math.max(w, h) < smallest) || Math.max(w, h) / Math.min(w, h) > 2.5 || w * h > 40_000_000)
              return null;
            const s = vector ? size : Math.min(size, Math.max(w, h)),
              k = s / Math.max(w, h),
              c = document.createElement('canvas');
            c.width = c.height = s;
            const x = c.getContext('2d')!;
            x.drawImage(im, (s - w * k) / 2, (s - h * k) / 2, w * k, h * k);
            const d = x.getImageData(0, 0, s, s).data;
            let light = 0,
              seen = 0;
            for (let i = 0; i < d.length; i += 4)
              if (d[i + 3]! > 60) {
                seen++;
                light += d[i]! * 0.3 + d[i + 1]! * 0.6 + d[i + 2]! * 0.1;
              }
            // A plain color or a smooth fade is a placeholder, not a logo: a drawing has edges.
            let edges = 0;
            for (let y = 0; y < s; y++)
              for (let q = 1; q < s; q++) {
                const a = (y * s + q) * 4,
                  b = a - 4;
                if (
                  Math.abs(d[a]! - d[b]!) +
                    Math.abs(d[a + 1]! - d[b + 1]!) +
                    Math.abs(d[a + 2]! - d[b + 2]!) +
                    Math.abs(d[a + 3]! - d[b + 3]!) >
                  60
                )
                  edges++;
              }
            if (edges < s * 0.5) return null;
            // An empty picture is no logo, and a white one would vanish on the white plate, so it gets a dark one.
            if (seen < s * s * 0.02) return null;
            if (light / seen > 225 && seen < s * s * 0.9) {
              x.globalCompositeOperation = 'destination-over';
              x.fillStyle = '#24272c';
              x.fillRect(0, 0, s, s);
            } else if (light / seen > 250) return null;
            return c.toDataURL('image/png');
          },
          {
            src: `data:${type};base64,${Buffer.from(image).toString('base64')}`,
            vector: type === 'image/svg+xml',
            smallest: SMALLEST,
            size: SIZE,
          },
        )
        .catch(() => null);
      return url ? Buffer.from(url.split(',')[1]!, 'base64') : null;
    },
    close: () => browser.close(),
  };
}
