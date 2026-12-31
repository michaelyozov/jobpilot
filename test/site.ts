import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import AxeBuilder from '@axe-core/playwright';
import type { Browser, Page } from 'playwright';
import { launch } from '../src/resume/render.ts';
import { makeApp } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import { Desk } from '../server/desk.ts';
import { FakeModel } from './people.ts';
import type { Parts } from '../server/http.ts';
import { takeDetail, takeScan } from '../server/store.ts';
import { listing, LIST } from './engine.ts';

export const POST = `About Maple Robotics
We build robots that sort recycling.

What you will do
• Write software that talks to sensors

Requirements
• Currently enrolled in a computer science degree
• Python and SQL
• Experience with Kubernetes
• Clear communication

Pay is $28 to $34 per hour. This is a 4-month co-op starting May 2027.
This is a hybrid position with 3 days per week in the office.
Application deadline: January 22, 2030
Please submit your resume and cover letter.`;
/** The whole product in a real browser: a new database, the engine, and the built website. */
export async function site(t: TestContext, more: Partial<Parts> = {}, jobs = 60) {
  const db = await openDb(),
    logos = mkdtempSync(join(tmpdir(), 'workterm-')),
    origins: string[] = [],
    now = () => new Date(),
    model = new FakeModel(),
    desk = new Desk({ db, model, now, log: () => {} });
  await takeScan(
    db,
    LIST,
    Array.from({ length: jobs }, (_, i) =>
      listing(i + 1, {
        postedAt: Date.now() - (i + 1) * 3_600_000,
        ...(i === 0 && { company: 'Maple Robotics', title: 'Robotics Software Co-op', terms: [] }),
      }),
    ),
    now(),
  );
  if (jobs) await takeDetail(db, 1, POST, now());
  await db.q('UPDATE companies SET hue = 150 WHERE id = 1');
  const engine = serve({
    fetch: new Hono().route('/api', makeApp({ db, logos, desk, now, webOrigins: origins, ...more } as Parts)).fetch,
    port: 0,
    hostname: '127.0.0.1',
  });
  await new Promise((r) => (engine.listening ? r(0) : engine.once('listening', r)));
  const free = serve({ fetch: () => new Response(), port: 0, hostname: '127.0.0.1' });
  await new Promise((r) => (free.listening ? r(0) : free.once('listening', r)));
  const port = (free.address() as AddressInfo).port;
  await new Promise((r) => free.close(r));
  origins.push(`http://127.0.0.1:${port}`);
  const web = spawn(
    process.execPath,
    [
      join(import.meta.dirname, '../node_modules/next/dist/bin/next'),
      'start',
      join(import.meta.dirname, '../web'),
      '-p',
      String(port),
      '-H',
      '127.0.0.1',
    ],
    {
      env: { ...process.env, API_PORT: String((engine.address() as AddressInfo).port), NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let said = '';
  web.stdout.on('data', (d) => (said += d));
  web.stderr.on('data', (d) => (said += d));
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (
      await fetch(`${url}/sign-in`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 150) throw new Error(`The website did not start. Run npm run build first.\n${said}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  const browser: Browser = await launch();
  t.after(async () => {
    await browser.close();
    web.kill('SIGKILL');
    engine.close();
    await db.close();
    rmSync(logos, { recursive: true });
  });
  const problems: string[] = [];
  const open = async (path = '/', size = { width: 1440, height: 900 }): Promise<Page> => {
    const c = await browser.newContext({ viewport: size, acceptDownloads: true }),
      p = await c.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => problems.push(String(e)));
    p.on('console', (m) => {
      if (m.type() === 'error' && !/status of 4\d\d|Blocked script execution in '[^']*\/preview/.test(m.text()))
        problems.push(m.text());
    });
    await p.goto(url + path);
    return p;
  };
  const join_ = async (p: Page, name: string, next = '/jobs') => {
    await p.goto(`${url}/sign-in?new=1&next=${next}`);
    await p.getByLabel('Email').fill(`${name}@example.com`);
    await p.getByLabel('Password').fill('correct horse battery');
    await p.getByRole('button', { name: 'Make my account' }).click();
    await p.waitForURL((u) => u.pathname === next);
  };
  return { db, model, desk, url, open, signUp: join_, problems, logos };
}
/** Automatic accessibility check. It finds missing labels and weak contrast, not everything a person would. */
export async function accessible(p: Page): Promise<string[]> {
  return (
    // An open menu has invisible stops that pass keyboard focus straight on, so nobody ever lands on them.
    (
      await new AxeBuilder({ page: p })
        .exclude('[data-base-ui-focus-guard]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations.map(
      (v) =>
        `${v.id}: ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join(' | ')}`,
    )
  );
}
