import { inflateSync } from 'node:zlib';

/** Pixels of an 8 bit PNG that isn't interlaced, which is what our own logo painter writes. */
export function pixels(png: Buffer): { width: number; height: number; data: Uint8Array; channels: number } | null {
  if (png.length < 33 || png.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20),
    type = png[25]!,
    channels = type === 6 ? 4 : type === 2 ? 3 : 0;
  if (png[24] !== 8 || !channels || png[28] !== 0 || width * height > 4_000_000) return null;
  const parts: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length;) {
    const n = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + n));
    at += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(parts)),
    row = width * channels,
    data = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (row + 1)]!;
    for (let x = 0; x < row; x++) {
      const v = raw[y * (row + 1) + 1 + x]!,
        a = x >= channels ? data[y * row + x - channels]! : 0,
        b = y ? data[(y - 1) * row + x]! : 0,
        c = x >= channels && y ? data[(y - 1) * row + x - channels]! : 0;
      const p = a + b - c,
        pa = Math.abs(p - a),
        pb = Math.abs(p - b),
        pc = Math.abs(p - c);
      data[y * row + x] =
        v +
        (f === 1
          ? a
          : f === 2
            ? b
            : f === 3
              ? (a + b) >> 1
              : f === 4
                ? pa <= pb && pa <= pc
                  ? a
                  : pb <= pc
                    ? b
                    : c
                : 0);
    }
  }
  return { width, height, data, channels };
}
/** Lightness, colorfulness and hue the way eyes see them (OKLCH). */
export function oklch(r: number, g: number, b: number): [l: number, c: number, h: number] {
  const lin = (v: number) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    },
    [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459 * B),
    m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B),
    s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(x, y), ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360];
}
/** Hues that read as yellow. The owner doesn't want any, so those companies get a neutral page. */
const YELLOW = [68, 122] as const;
/** The company's main hue, 0 to 359, or null when its logo is black, white, gray or yellow. */
export function hueOf(png: Buffer): number | null {
  const p = pixels(png);
  if (!p) return null;
  const bins = new Float64Array(36),
    x = new Float64Array(36),
    y = new Float64Array(36);
  let seen = 0;
  for (let i = 0; i < p.data.length; i += p.channels * 3) {
    if (p.channels === 4 && p.data[i + 3]! < 128) continue;
    seen++;
    const [l, c, h] = oklch(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!);
    if (c < 0.05 || l < 0.15 || l > 0.97) continue;
    const k = Math.floor(h / 10) % 36,
      rad = (h * Math.PI) / 180;
    bins[k]! += c;
    x[k]! += c * Math.cos(rad);
    y[k]! += c * Math.sin(rad);
  }
  const near = [...bins].map((v, i) => v + bins[(i + 1) % 36]! + bins[(i + 35) % 36]!),
    best = near.indexOf(Math.max(...near));
  if (!seen || near[best]! / seen < 0.003) return null;
  const at = [best, (best + 1) % 36, (best + 35) % 36],
    sum = (a: Float64Array) => at.reduce((n, i) => n + a[i]!, 0),
    hue = Math.round(((Math.atan2(sum(y), sum(x)) * 180) / Math.PI + 360) % 360) % 360;
  return hue >= YELLOW[0] && hue <= YELLOW[1] ? null : hue;
}
