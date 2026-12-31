import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.ts';

const N = 2 ** 15,
  OPTIONS = { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, OPTIONS, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${N}$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}
async function verify(password: string, saved: string): Promise<boolean> {
  const [, , salt, key] = saved.split('$'),
    want = Buffer.from(key!, 'base64');
  return timingSafeEqual(await derive(password, Buffer.from(salt!, 'base64')), want);
}
/** Checked when the email is unknown, so an answer takes as long either way and doesn't reveal who has an account. */
const nobody = hashPassword(randomBytes(16).toString('hex'));
const DAYS = 30,
  digest = (token: string) => createHash('sha256').update(token).digest('hex');
export const cleanEmail = (e: string) => e.trim().toLowerCase();

async function open(db: Db, user: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.q('DELETE FROM sessions WHERE expires_at < now()');
  await db.q(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + interval '${DAYS} days')`, [
    digest(token),
    user,
  ]);
  return token;
}
export async function signUp(db: Db, email: string, password: string): Promise<string | null> {
  const [u] = await db.q<{ id: string }>(
    'INSERT INTO users (email, password) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id',
    [cleanEmail(email), await hashPassword(password)],
  );
  return u ? open(db, u.id) : null;
}
export async function signIn(db: Db, email: string, password: string): Promise<string | null> {
  const [u] = await db.q<{ id: string; password: string }>('SELECT id, password FROM users WHERE email = $1', [
    cleanEmail(email),
  ]);
  return (await verify(password, u?.password ?? (await nobody))) && u ? open(db, u.id) : null;
}
export const whoIs = async (db: Db, token: string): Promise<{ id: string; email: string } | null> =>
  (
    await db.q<{ id: string; email: string }>(
      'SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires_at > now()',
      [digest(token)],
    )
  )[0] ?? null;
export const signOut = (db: Db, token: string) => db.q('DELETE FROM sessions WHERE token = $1', [digest(token)]);
export const SESSION_SECONDS = DAYS * 86_400;

/** Counts wrong passwords. Kept in memory, which is enough while there is one engine. */
export class Tries {
  #max;
  #ms;
  #seen = new Map<string, number[]>();
  constructor(max = 10, ms = 15 * 60_000) {
    this.#max = max;
    this.#ms = ms;
  }
  #recent(k: string) {
    return (this.#seen.get(k) ?? []).filter((t) => Date.now() - t < this.#ms);
  }
  blocked(k: string): boolean {
    return this.#recent(k).length >= this.#max;
  }
  add(k: string): void {
    if (this.#seen.size > 10_000) this.#seen.clear();
    this.#seen.set(k, [...this.#recent(k), Date.now()]);
  }
}
