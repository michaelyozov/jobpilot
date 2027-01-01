import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import type { HttpClient } from './types.ts';

/** The provider asked us to slow down, or is cooling down. Retry at `until`. */
export class RetryLater extends Error {
  until: number;
  constructor(provider: string, until: number) {
    super(`${provider} is rate limited until ${new Date(until).toISOString()}`);
    this.until = until;
  }
}
export class HttpError extends Error {
  status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} from ${new URL(url).hostname}`);
    this.status = status;
  }
}
export class BlockedAddress extends Error {}
/** The site wants proof of a human visitor. That is a refusal, so we stop rather than retry. */
export class HumanOnly extends Error {}

const SHARED: [RegExp, string][] = [
  [/(^|\.)myworkday(jobs|site)\.com$/, 'workday'],
  [/(^|\.)greenhouse\.io$/, 'greenhouse'],
  [/(^|\.)lever\.co$/, 'lever'],
  [/(^|\.)ashbyhq\.com$/, 'ashby'],
  [/(^|\.)bamboohr\.com$/, 'bamboohr'],
];
/** A name can end in a dot and still be the same site. */
const hostOf = (url: URL) => url.hostname.toLowerCase().replace(/\.+$/, '');
/** Employers on one platform share its limit, so limit by platform rather than hostname. */
export function providerFor(url: string | URL): string {
  const host = hostOf(new URL(url));
  return SHARED.find(([re]) => re.test(host))?.[1] ?? host;
}

const MIN_INTERVAL: Record<string, number> = { workday: 10_000 };
const DEFAULT_INTERVAL = 1_500;
const CACHE_TTL = 10 * 60_000;
const MAX_BYTES = 40 * 1024 * 1024;

const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  blocked.addSubnet(net, bits, 'ipv6');

export function isPrivateAddress(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const addr = mapped ?? ip;
  return blocked.check(addr, isIP(addr) === 6 ? 'ipv6' : 'ipv4');
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== 'https:') throw new BlockedAddress(`Refusing non-HTTPS URL: ${url.hostname}`);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (ips.some(isPrivateAddress)) throw new BlockedAddress(`Refusing private address: ${host}`);
}

/** These sites don't allow automated access, in any country: indeed.ca, indeed.co.uk and glassdoor.com.au too. */
const NEVER = /(^|\.)((linkedin|indeed|glassdoor)\.(com?\.)?[a-z0-9-]{2,}|lnkd\.in)$/;

export interface PoliteOptions {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  checkAddress?: (url: URL) => Promise<void>;
}

interface Got {
  body: Buffer;
  url: string;
}
interface Lane {
  tail: Promise<unknown>;
  nextAt: number;
  cooldownUntil: number;
  strikes: number;
  interval: number;
}

export class PoliteHttp implements HttpClient {
  #lanes = new Map<string, Lane>();
  #cache = new Map<string, { at: number; got: Got }>();
  /** Whole job lists, with the tag that says which version they are. */
  #kept = new Map<string, { tag: string; got: Got }>();
  #fetch;
  #now;
  #sleep;
  #random;
  #check;

  constructor(o: PoliteOptions = {}) {
    this.#fetch = o.fetch ?? fetch;
    this.#now = o.now ?? Date.now;
    this.#sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    this.#random = o.random ?? Math.random;
    this.#check = o.checkAddress ?? assertPublic;
  }

  async json<T>(url: string, keep = false): Promise<T> {
    return JSON.parse((await this.#queue(url, 'application/json', MAX_BYTES, keep)).body.toString('utf8')) as T;
  }

  async text(url: string, init: { accept?: string } = {}): Promise<string> {
    return (await this.#queue(url, init.accept ?? 'text/html', MAX_BYTES)).body.toString('utf8');
  }
  /** Raw bytes with a size limit, and the address they finally came from. */
  bytes(url: string, max: number): Promise<Got> {
    return this.#queue(url, '*/*', max);
  }

  #queue(url: string, accept: string, max: number, keep = false): Promise<Got> {
    const provider = providerFor(url);
    let lane = this.#lanes.get(provider);
    if (!lane)
      this.#lanes.set(
        provider,
        (lane = {
          tail: Promise.resolve(),
          nextAt: 0,
          cooldownUntil: 0,
          strikes: 0,
          interval: MIN_INTERVAL[provider] ?? DEFAULT_INTERVAL,
        }),
      );
    const run = lane.tail.then(() => this.#request(provider, lane, url, accept, max, keep));
    lane.tail = run.catch(() => {});
    return run;
  }

  async #request(provider: string, lane: Lane, url: string, accept: string, max: number, keep: boolean): Promise<Got> {
    const cacheKey = `${accept} ${url}`;
    const hit = this.#cache.get(cacheKey);
    if (hit && this.#now() - hit.at < CACHE_TTL) return hit.got;
    if (lane.cooldownUntil > this.#now()) throw new RetryLater(provider, lane.cooldownUntil);
    const wait = lane.nextAt - this.#now();
    if (wait > 0) await this.#sleep(wait);

    try {
      let current = new URL(url);
      const kept = keep ? this.#kept.get(url) : undefined;
      for (let hop = 0; hop < 6; hop++) {
        if (NEVER.test(hostOf(current))) throw new BlockedAddress('This site does not allow automated reading');
        await this.#check(current);
        const res = await this.#fetch(current, {
          headers: {
            accept,
            'user-agent': 'Workterm/0.1 (personal job search tool)',
            ...(kept && { 'if-none-match': kept.tag }),
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(45_000),
        });
        const location = res.headers.get('location');
        if (res.status >= 300 && res.status < 400 && location) {
          await res.body?.cancel();
          current = new URL(location, current);
          continue;
        }
        if (res.headers.get('cf-mitigated') === 'challenge') {
          await res.body?.cancel();
          throw new HumanOnly('This site only lets people read its job pages, not apps');
        }
        if (res.status === 429 || res.status === 503) {
          await res.body?.cancel();
          lane.strikes++;
          // Learn a pace the site accepts instead of hitting its limit again and again.
          lane.interval = Math.min(lane.interval * 1.5, 120_000);
          lane.cooldownUntil =
            this.#now() +
            Math.max(this.#backoff(lane.strikes), retryAfter(res.headers.get('retry-after'), this.#now()));
          throw new RetryLater(provider, lane.cooldownUntil);
        }
        const same = res.status === 304 && kept;
        if (!res.ok && !same) {
          await res.body?.cancel();
          throw new HttpError(res.status, url);
        }
        const got = same ? kept.got : { body: await readLimited(res, max), url: current.href },
          tag = res.headers.get('etag');
        if (keep && tag && !same) this.#kept.set(url, { tag, got });
        lane.strikes = 0;
        lane.interval = Math.max(lane.interval * 0.98, MIN_INTERVAL[provider] ?? DEFAULT_INTERVAL);
        this.#cache.set(cacheKey, { at: this.#now(), got });
        if (this.#cache.size > 50) this.#cache.delete(this.#cache.keys().next().value!);
        return got;
      }
      throw new Error(`Too many redirects from ${new URL(url).hostname}`);
    } finally {
      lane.nextAt = this.#now() + lane.interval;
    }
  }

  #backoff(strikes: number): number {
    return Math.min(60_000 * 2 ** (strikes - 1), 30 * 60_000) * (1 + this.#random() * 0.25);
  }
}

function retryAfter(value: string | null, now: number): number {
  if (!value) return 0;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - now;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

async function readLimited(res: Response, max: number): Promise<Buffer> {
  const out: Uint8Array[] = [];
  let size = 0;
  if (!res.body) return Buffer.alloc(0);
  for await (const chunk of res.body) {
    size += chunk.byteLength;
    if (size > max) throw new Error('Response too large');
    out.push(chunk);
  }
  return Buffer.concat(out);
}
