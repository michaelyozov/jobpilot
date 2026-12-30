import { spawn } from 'node:child_process';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';

export interface Header { uid: number; id: string; from: string; subject: string; at: number }
export interface Mailbox { find(gmailQuery: string): Promise<Header[]>; read(uid: number): Promise<{ text: string; html: string }>; close(): Promise<void> }
export interface Login { address: string; password: string }
export type OpenMailbox = (l: Login) => Promise<Mailbox>;

/** The mailbox is opened with IMAP EXAMINE, so the server refuses any change, including marking mail as read. */
export const openGmail: OpenMailbox = async ({ address, password }) => {
  const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user: address, pass: password }, logger: false, socketTimeout: 60_000 });
  c.on('error', () => {});
  try { await c.connect(); } catch (e) { throw new Error((e as { authenticationFailed?: boolean }).authenticationFailed ? 'Gmail did not accept that address and app password.' : 'Could not reach Gmail.'); }
  try {
    const all = (await c.list()).find((m) => m.specialUse === '\\All');
    await c.mailboxOpen(all?.path ?? 'INBOX', { readOnly: true });
  } catch (e) { await c.logout().catch(() => {}); throw e; }
  return {
    async find(query) {
      const uids = await c.search({ gmraw: query }, { uid: true }), out: Header[] = [];
      if (!uids || !uids.length) return out;
      for await (const m of c.fetch(uids.slice(-300), { uid: true, envelope: true }, { uid: true })) {
        const e = m.envelope, f = e?.from?.[0];
        out.push({ uid: m.uid, id: e?.messageId ?? `uid:${m.uid}`, from: `${f?.name ?? ''} <${f?.address ?? ''}>`, subject: e?.subject ?? '', at: e?.date ? new Date(e.date).getTime() || Date.now() : Date.now() });
      }
      return out;
    },
    async read(uid) {
      const m = await c.fetchOne(String(uid), { source: { maxLength: 3_000_000 } }, { uid: true });
      if (!m || !m.source) return { text: '', html: '' };
      const p = await simpleParser(m.source, { skipImageLinks: true });
      return { text: p.text ?? '', html: p.html || '' };
    },
    close: () => c.logout().catch(() => {}),
  };
};

export interface Secrets { save(l: Login): Promise<void>; load(address: string): Promise<string | null>; remove(address: string): Promise<void> }
const SERVICE = 'jobpilot-gmail';
export function checkLogin(address: unknown, password: unknown): Login {
  if (typeof address !== 'string' || !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(address)) throw new Error('Enter your full Gmail address');
  const p = typeof password === 'string' ? password.replace(/\s/g, '') : '';
  if (!/^[a-z]{16}$/.test(p)) throw new Error('Enter the 16-letter app password from Google, not your normal password');
  return { address, password: p };
}
const security = (args: string[], input = ''): Promise<string> => new Promise((resolve, reject) => {
  const p = spawn('/usr/bin/security', args); let out = '';
  p.stdout.setEncoding('utf8').on('data', (d) => out += d); p.stderr.resume(); p.stdin.on('error', () => {});
  p.on('error', () => reject(new Error('Saving the app password needs macOS Keychain'))); p.on('close', (code) => code ? reject(new Error('Keychain refused the request')) : resolve(out.trim())); p.stdin.end(input);
});
export const keychain: Secrets = {
  // Sent on stdin so the password never shows up in the process list. checkLogin limits both values to safe characters.
  save: async (l) => { await security(['-i'], `add-generic-password -U -s ${SERVICE} -a ${l.address} -w ${l.password}\n`); if (await keychain.load(l.address) !== l.password) throw new Error('Could not save to Keychain'); },
  load: (a) => security(['find-generic-password', '-s', SERVICE, '-a', a, '-w']).catch(() => null),
  remove: async (a) => { await security(['delete-generic-password', '-s', SERVICE, '-a', a]).catch(() => {}); },
};
