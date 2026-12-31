import test from 'node:test';
import type { Page } from 'playwright';
import assert from 'node:assert/strict';
import { takeDetail, takeScan } from '../server/store.ts';
import { accessible, site } from './site.ts';
import { listing, LIST } from './engine.ts';
import { SAM } from './people.ts';

type Site = Awaited<ReturnType<typeof site>>;
const NOTHING = {
  year: null,
  graduates: null,
  coop: null,
  terms: [],
  months: [],
  places: [],
  status: null,
  languages: [],
  licence: null,
};
const send = (p: Page, method: string, path: string, body?: unknown) =>
  p.evaluate(
    async ([m, to, b]) => {
      const r = await fetch(to!, {
        method: m!,
        headers: { 'content-type': 'application/json' },
        ...(b && { body: b }),
      });
      return r.ok ? r.json() : Promise.reject(new Error(`${m} ${to} said ${r.status}`));
    },
    [method, path, body === undefined ? null : JSON.stringify(body)],
  );
/** Sam is signed in, with a resume and only a year of study in the setup. */
async function sam(s: Site, size?: { width: number; height: number }) {
  const p = await s.open('/', size);
  await s.signUp(p, 'sam');
  await send(p, 'PUT', '/api/profile', { profile: SAM, version: 0 });
  await send(p, 'PUT', '/api/setup', { ...NOTHING, year: 2 });
  return p;
}
/** What the engine says when it can't save right now. */
const BUSY = { status: 429, json: { problem: 'Too many at once.' } };
const LICENCE = 'Requirements\n• You must have a valid driver’s licence\n• Python';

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
  await p.getByRole('button', { name: 'Work type' }).click();
  await p.getByRole('menuitemcheckbox', { name: /^Hybrid \d+$/ }).click();
  await p.keyboard.press('Escape');
  await p.locator('.row-sub', { hasText: 'work type not stated' }).first().waitFor();
  assert.match(p.url(), /work=Hybrid/);
  await p.reload();
  await p.getByRole('group', { name: 'Sort and filter' }).getByRole('button', { name: 'Hybrid' }).waitFor();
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
  await takeDetail(s.db, 2, LICENCE, new Date());
  const mine = await sam(s);
  for (const job of [1, 2])
    for (const design of ['daylight', 'timetable', 'evening'])
      for (const mode of ['light', 'dark']) {
        await mine.goto(`${s.url}/jobs/${job}`);
        await mine.evaluate(
          ([d, m]) => {
            document.documentElement.dataset.design = d;
            document.documentElement.dataset.mode = m;
          },
          [design, mode],
        );
        await mine.waitForTimeout(250);
        found.push(...(await accessible(mine)).map((v) => `signed in, job ${job}, ${design} ${mode} ${v}`));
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
    [(p: Page) => p.getByRole('button', { name: /^Pay stated/ }).click(), /pay=yes/, 'Maple Robotics'],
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

test('a thread runs from the words in the post to the line that proves them, and stays on them', async (t) => {
  const s = await site(t),
    p = await sam(s);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.goto(`${s.url}/jobs/1`);
  const word = p.locator('.words', { hasText: /^SQL$/ });
  await word.hover();
  /** How far the strong lines are from the bottom of each strong word, in pixels. */
  const apart = () =>
    p.evaluate(() => {
      const end = document.querySelector('.words[data-end="row 1"]')!,
        lines = [...document.querySelectorAll('.threads .under.lit')].map((l) => l.getBoundingClientRect());
      return [end, ...document.querySelectorAll('[data-end^="row 1 proof"]')].map((w) => {
        const b = w.getBoundingClientRect();
        return Math.min(...lines.map((l) => Math.abs(l.left - b.left) + Math.abs(l.right - b.right) + Math.abs(l.bottom - b.bottom))); // prettier-ignore
      });
    });

  await p.locator('.threads .run.lit').first().waitFor({ state: 'attached' });
  assert.equal(await p.locator('.threads .run.solid.lit').count(), 2, 'Python and SQL each reach their own line');
  assert.ok((await apart()).every((n) => n < 6));
  for (const width of [1180, 900, 390]) {
    await p.setViewportSize({ width, height: 800 });
    await p.waitForTimeout(100);
    assert.ok(
      (await apart()).every((n) => n < 6),
      `still on the words at ${width}: ${await apart()}`,
    );
  }
  // Even when the words are in the middle of a line, the thread goes down beside the paragraph.
  assert.ok(
    await p.evaluate(() => {
      const run = document.querySelector('.threads .run.lit')!.getBoundingClientRect(),
        text = document.querySelector('.words[data-end="row 1"]')!.closest('p')!.getBoundingClientRect();
      return run.left < text.left - 4;
    }),
    'beside the text on a phone, not through it',
  );
  assert.equal(await p.locator('.threads').getAttribute('aria-hidden'), 'true');
  assert.equal(await p.locator('.threads .go').count(), 0, 'nothing is drawn slowly when less motion is asked for');
  assert.deepEqual(s.problems, []);
});
test('what only the student knows is asked in place, and saves only that answer', async (t) => {
  const s = await site(t);
  await takeDetail(s.db, 2, LICENCE, new Date());
  const p = await sam(s);
  await p.goto(`${s.url}/jobs/2`);
  await p.getByRole('region', { name: 'Can I take this job?' }).getByText('One thing to check').waitFor();

  await p.route('**/api/setup', (r) => (r.request().method() === 'PUT' ? r.fulfill(BUSY) : r.continue()));
  await p.getByRole('button', { name: 'Yes', exact: true }).click();
  await p.getByText('That didn’t save. Too many at once.').waitFor();
  await p.getByRole('button', { name: 'Yes', exact: true }).waitFor();
  await p.unroute('**/api/setup');

  await p.getByRole('button', { name: 'Answer it' }).click();
  assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Yes', 'the keyboard is on the answer');
  await p.keyboard.press('Enter');
  await p.getByText('You can apply.').waitFor();
  await p.getByText('You can drive on your own').waitFor();
  assert.deepEqual(await send(p, 'GET', '/api/setup'), { setup: { ...NOTHING, year: 2, licence: true } });

  await p.getByRole('button', { name: 'Change', exact: true }).click();
  await p.getByRole('button', { name: 'No', exact: true }).click();
  await p.getByText('You can’t take this one:').waitFor();
  assert.deepEqual(await accessible(p), []);
  assert.deepEqual(s.problems, []);
});
test('J, K, S, X and U work, a skip lasts, undo brings it back, and a save that fails says so', async (t) => {
  const s = await site(t),
    p = await sam(s),
    title = () => p.locator('#job-title').textContent();
  await p.goto(`${s.url}/jobs`);
  const first = await title();
  await p.keyboard.press('j');
  await p.waitForFunction((was) => document.querySelector('#job-title')?.textContent !== was, first);
  const second = await title();
  await p.keyboard.press('k');
  await p.locator('#job-title', { hasText: first! }).waitFor();

  await p.keyboard.press('x');
  await p.locator('#job-title', { hasText: second! }).waitFor();
  await p.getByRole('button', { name: 'Show 1 skipped' }).waitFor();
  assert.equal(await p.locator('.row', { hasText: first! }).count(), 0);
  await p.reload();
  await p.getByRole('button', { name: 'Show 1 skipped' }).waitFor();
  assert.equal(await p.locator('.row', { hasText: first! }).count(), 0, 'still skipped after a reload');
  await p.keyboard.press('x');
  await p.getByRole('button', { name: 'Show 2 skipped' }).waitFor();
  await p.keyboard.press('u');
  await p.getByRole('button', { name: 'Show 1 skipped' }).waitFor();
  await p.locator('#job-title', { hasText: second! }).waitFor();

  await p.keyboard.press('s');
  await p.getByRole('button', { name: 'Saved', exact: true }).waitFor();
  await p.keyboard.press('u');
  await p.getByRole('button', { name: 'Save', exact: true }).waitFor();
  await p.route('**/api/applications/*', (r) => r.fulfill(BUSY));
  await p.keyboard.press('s');
  await p.getByText('That didn’t save. Too many at once.').waitFor();
  await p.getByRole('button', { name: 'Save', exact: true }).waitFor();
  await p.getByRole('searchbox').fill('jksxu');
  // The same letters are only letters while typing.
  await p.waitForURL(/q=jksxu/);
  assert.deepEqual(s.problems, []);
});
test('on a phone, a swipe saves or skips, and the main button is under the thumb', async (t) => {
  const s = await site(t),
    p = await sam(s, { width: 390, height: 844 });
  const swipe = (on: string, by: number) =>
    p.evaluate(
      ([to, x]) => {
        const el = document.querySelector(to as string)!,
          b = el.getBoundingClientRect(),
          y = Math.max(b.top, 120) + 20;
        const fire = (type: string, clientX: number) => {
          const touch = new Touch({ identifier: 1, target: el, clientX, clientY: y });
          el.dispatchEvent(
            new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] }), // prettier-ignore
          );
        };
        for (const [type, at] of [
          ['touchstart', 0],
          ['touchmove', 0.3],
          ['touchmove', 1],
          ['touchend', 1],
        ] as const)
          // prettier-ignore
          fire(type, 195 + (x as number) * at);
      },
      [on, by],
    );
  await p.goto(`${s.url}/jobs`);
  const first = p.locator('.row').first(),
    name = (await first.locator('.row-title').textContent())!;

  await swipe('.row .row-title', 130);
  await first.getByText('Saved.').waitFor();
  assert.match(p.url(), /\/jobs$/, 'the list stays');
  await swipe('.row .row-title', 40);
  await swipe('.row .row-title', -130);
  await p.getByText(/^Skipped/).waitFor();
  assert.equal(await p.locator('.row', { hasText: name }).count(), 0);
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.locator('.row', { hasText: name }).waitFor();

  await p.locator('.row').first().click();
  await p.locator('#job-title').waitFor();
  const box = (await p.getByRole('link', { name: 'Make my resume' }).boundingBox())!;
  assert.ok(box.y > 700 && box.height >= 44, 'in reach, and big enough');
  await swipe('#job-title', -130);
  await p.waitForFunction((was) => document.querySelector('#job-title')?.textContent !== was, name);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(await accessible(p), []);
  assert.deepEqual(s.problems, []);
});
test('newer jobs never change what is open, and half typed words survive a look at another job', async (t) => {
  const s = await site(t),
    p = await sam(s);
  await p.clock.install();
  await p.goto(`${s.url}/jobs`);
  await p.getByRole('button', { name: 'I have this' }).click();
  await p.getByLabel(/What did you do with Kubernetes/).fill('Ran a small');
  const open = await p.locator('#job-title').textContent();
  await takeScan(
    s.db,
    LIST,
    [...Array(61)].map((_, i) =>
      listing(i + 1, {
        postedAt: Date.now() - (i === 60 ? 0 : (i + 1) * 3_600_000),
        ...(i === 0 && { company: 'Maple Robotics', title: 'Robotics Software Co-op', terms: [] }),
      }),
    ),
    new Date(),
  );

  await p.clock.runFor('05:05');
  await p.getByText('61 jobs').waitFor();
  assert.equal(await p.locator('#job-title').textContent(), open);
  assert.equal(await p.getByLabel(/What did you do with Kubernetes/).inputValue(), 'Ran a small');

  await p.locator('.row').nth(4).click();
  await p.waitForFunction((was) => document.querySelector('#job-title')?.textContent !== was, open);
  await p.locator('.row', { hasText: open! }).click();
  assert.equal(await p.getByLabel(/What did you do with Kubernetes/).inputValue(), 'Ran a small');
  assert.deepEqual(s.problems, []);
});

test('a filter takes several choices, and a search I keep comes back', async (t) => {
  const s = await site(t),
    p = await sam(s);
  await p.goto(`${s.url}/jobs`);
  const bar = p.getByRole('group', { name: 'Sort and filter' });
  await bar.getByRole('button', { name: 'Length' }).click();
  await p.getByRole('menuitemcheckbox', { name: /^4 months/ }).click();
  await p.waitForURL(/months=4$/);
  await p
    .getByRole('menuitemcheckbox', { name: /^8 months|^4 months/ })
    .first()
    .waitFor();
  assert.equal(await p.getByRole('menuitemcheckbox', { name: /^4 months/ }).getAttribute('aria-checked'), 'true');
  await p.keyboard.press('Escape');
  await bar.getByRole('button', { name: /^Save this search/ }).click();
  assert.equal(await p.getByLabel('Name this search').inputValue(), '4 months');
  await p.getByLabel('Name this search').fill('Short ones');
  await p.keyboard.press('Enter');
  await bar.getByRole('button', { name: 'Clear' }).click();
  await p.waitForURL((u) => !u.search.includes('months'));
  await bar.getByRole('button', { name: /^Saved searches/ }).click();
  assert.deepEqual(await accessible(p), []);
  await p.getByRole('menuitem', { name: 'Short ones', exact: true }).click();
  await p.waitForURL(/months=4/);
  assert.deepEqual(s.problems, []);
});

test('an Ontario post shows what it says and what it doesn’t, and anyone can report a job', async (t) => {
  const s = await site(t),
    p = await s.open('/jobs/1');
  const says = p.getByRole('region', { name: 'What this post says' });
  await says.waitFor();
  assert.match(await says.innerText(), /Says what it pays\s+.*\$28 to \$34 per hour/);
  assert.match(
    await says.innerText(),
    /We didn’t find this in the post\. Employers only have to say so if they use it/,
  );
  assert.match(await says.innerText(), /not legal advice/);
  assert.doesNotMatch(await says.innerText(), /broke|illegal|must have|violat/i);
  await p.getByRole('button', { name: 'Report this job' }).click();
  assert.ok(await p.getByRole('button', { name: 'Send report' }).isDisabled());
  await p.getByLabel('It looks like a scam').check();
  await p.getByLabel(/^What did you see/).fill('They asked for a deposit');
  assert.deepEqual(await accessible(p), []);
  await p.getByRole('button', { name: 'Send report' }).click();
  await p.getByText('It’s in the list to check').waitFor();
  await p.getByRole('link', { name: 'Canadian Anti-Fraud Centre' }).waitFor();
  const kept = await s.db.q<{ why: string; note: string }>('SELECT why, note FROM reports');
  assert.deepEqual(kept, [{ why: 'scam', note: 'They asked for a deposit' }]);
  for (const at of ['/privacy', '/terms', '/reports']) {
    await p.goto(s.url + at);
    await p.getByText('A lawyer hasn’t checked it yet').waitFor();
    assert.deepEqual(await accessible(p), [], at);
  }
  assert.deepEqual(s.problems, []);
});

test('a logo that won’t load turns back into the first letter', async (t) => {
  const s = await site(t);
  await s.db.q("UPDATE companies SET logo = 'gone.png'");
  const p = await s.open('/jobs/1');
  await p.locator('.sheet .logo-gone', { hasText: /^M$/ }).waitFor();
  await p.locator('.row .logo-gone').first().waitFor();
  assert.equal(await p.locator('.sheet .logo img').count(), 0);
});
