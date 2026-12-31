import test from 'node:test';
import type { Page } from 'playwright';
import assert from 'node:assert/strict';
import { takeScan } from '../server/store.ts';
import { accessible, site } from './site.ts';
import { listing, LIST } from './engine.ts';

test('a visitor finds a job, sees where each fact came from, and can share its address', async (t) => {
  const s = await site(t),
    p = await s.open('/');
  await p.getByRole('link', { name: 'See open jobs' }).click();
  await p.getByText('60 jobs').waitFor();
  assert.ok((await p.locator('.row').count()) < 40, 'only the rows near the screen exist');
  await p.getByRole('button', { name: '$28 to $34 an hour' }).click();
  await p.getByText('The post says: “Pay is $28 to $34 per hour.”').waitFor();
  await p.getByRole('searchbox').fill('kubernetes');
  await p.getByText('1 job', { exact: true }).waitFor();
  await p.locator('.row').click();
  await p.waitForURL(/\/jobs\/1\?q=kubernetes/);
  const shared = await s.open('/jobs/1');
  assert.match(await shared.title(), /Robotics Software Co-op at Maple Robotics/);
  await shared.getByRole('heading', { level: 1, name: 'Robotics Software Co-op' }).waitFor();
  const plain = await (await fetch(`${s.url}/jobs/1`)).text();
  assert.ok(plain.includes('We build robots that sort recycling'), 'the page arrives already filled in');
  assert.equal((await fetch(`${s.url}/jobs/999999`)).status, 404);
  assert.deepEqual(s.problems, []);
});
test('filters stay in the address, survive a reload, and going back works', async (t) => {
  const s = await site(t),
    p = await s.open('/jobs');
  await p.getByLabel('Any work type').selectOption('Hybrid');
  await p.locator('.row-sub', { hasText: 'work type not stated' }).first().waitFor();
  assert.match(p.url(), /work=Hybrid/);
  await p.reload();
  assert.equal(await p.getByLabel('Any work type').inputValue(), 'Hybrid');
  assert.match(await p.locator('.row').first().innerText(), /Maple Robotics/, 'the one that says hybrid is first');
  await p.getByRole('button', { name: 'Clear' }).click();
  await p.locator('.row').nth(3).click();
  const at = p.url();
  await p.locator('.row').nth(5).click();
  assert.notEqual(p.url(), at);
  await p.goto(`${s.url}/jobs?months=abc`);
  await p.getByText('60 jobs').waitFor();
  assert.deepEqual(s.problems, []);
});
test('arrow keys walk the whole list and the open job is always in view', async (t) => {
  const s = await site(t, {}, 130),
    p = await s.open('/jobs');
  await p.locator('.row').first().focus();
  for (let i = 0; i < 70; i++) await p.keyboard.press('ArrowDown');
  await p.locator('.row[aria-current="true"]').waitFor();
  const seen = await p.evaluate(() => {
    const r = document.querySelector('.row[aria-current="true"]')!.getBoundingClientRect(),
      b = document.querySelector('.list .scroll')!.getBoundingClientRect();
    return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
  });
  assert.ok(seen);
  await p.waitForFunction(
    () =>
      document.querySelector('#job-title')?.textContent ===
      document.querySelector('.row[aria-current="true"] .row-title')?.textContent,
  );
  await p.keyboard.press('/');
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('type')), 'search');
});
test('ugly data: no jobs, a very long name, nothing stated', async (t) => {
  const s = await site(t, {}, 0),
    p = await s.open('/jobs');
  await p.getByText('No jobs fit all of that').waitFor();
  await takeScan(
    s.db,
    LIST,
    [
      listing(1, {
        company: 'The Extraordinarily Long Named Canadian Institute of Everything and Nothing Inc.',
        title:
          'Donaudampfschifffahrtsgesellschaftskapitän Intern, Global Strategic Enablement and Transformation (Summer Student, 4 Months)',
        locations: [],
        postedAt: null,
      }),
    ],
    new Date(),
  );
  await p.reload();
  await p.locator('.row').waitFor();
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 800 },
  ]) {
    await p.setViewportSize(size);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways at ${size.width}`);
  }
  assert.deepEqual(s.problems, []);
});
test('every design passes the automatic accessibility check, light and dark', async (t) => {
  const s = await site(t),
    found: string[] = [],
    c = await s.open('/jobs/1');
  await c.getByRole('button', { name: 'Hybrid' }).click();
  for (const design of ['daylight', 'timetable', 'evening'])
    for (const mode of ['light', 'dark']) {
      await c.evaluate(
        ([d, m]) => {
          document.documentElement.dataset.design = d;
          document.documentElement.dataset.mode = m;
        },
        [design, mode],
      );
      await c.waitForTimeout(250);
      found.push(...(await accessible(c)).map((v) => `${design} ${mode} ${v}`));
    }
  for (const path of ['/', '/sign-in'])
    found.push(...(await accessible(await s.open(path))).map((v) => `${path} ${v}`));
  const phone = await s.open('/jobs', { width: 390, height: 844 });
  found.push(...(await accessible(phone)));
  assert.deepEqual(found, []);
});
test('a phone shows the list, then the job, then the list again', async (t) => {
  const s = await site(t),
    p = await s.open('/jobs', { width: 390, height: 844 });
  assert.ok(!(await p.locator('.detail').isVisible()));
  await p.locator('.row').nth(2).click();
  await p.locator('.detail').waitFor();
  assert.ok(!(await p.locator('.list').isVisible()));
  await p.getByRole('button', { name: 'All jobs' }).click();
  await p.locator('.list').waitFor();
  await p.locator('.row').nth(1).click();
  await p.goBack();
  await p.locator('.list').waitFor();
  assert.deepEqual(s.problems, []);
});
test('on a slow connection, a filter chosen or a word typed before the page is ready still counts', async (t) => {
  const s = await site(t);
  for (const [act, address, shown] of [
    [(p: Page) => p.getByLabel('Any work type').selectOption('Hybrid'), /work=Hybrid/, 'work type not stated'],
    [(p: Page) => p.getByRole('searchbox').fill('kubernetes'), /q=kubernetes/, 'Maple Robotics'],
  ] as const) {
    const p = await s.open('/sign-in');
    let go = () => {};
    const ready = new Promise<void>((r) => {
      go = r;
    });
    await p.route('**/*.js*', async (r) => {
      await ready;
      await r.continue();
    });
    await p.goto(`${s.url}/jobs`, { waitUntil: 'commit' });
    await p.locator('.row').first().waitFor();
    await act(p);
    go();
    await p.locator('.row-sub', { hasText: shown }).first().waitFor();
    await p.waitForURL(address);
  }
  assert.deepEqual(s.problems, []);
});
