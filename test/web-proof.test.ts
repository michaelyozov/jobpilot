import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import type { Profile } from '../src/resume/profile.ts';
import { accessible, site } from './site.ts';
import { SAM, SAM_DRAFT } from './people.ts';

const LINE = SAM.projects[0]!.bullets[0]!.text,
  /** Sam's own words, so no line is waiting to be read. */
  DRAFT = {
    ...SAM_DRAFT,
    projects: [{ id: 'p1', bullets: [{ text: LINE, sources: ['f1'] }] }],
    experience: [{ id: 'e1', bullets: [{ text: SAM.experience[0]!.bullets[0]!.text, sources: ['f3'] }] }],
  },
  CODE = { fact: 'f1', kind: 'code', label: 'The bus tracker', url: 'https://example.com/bus' },
  DANA = { fact: 'f3', kind: 'person', label: 'Dana, my shift lead', url: null, agreed: true };
/** Sam, signed in, with a finished resume for job 1 and some proof already attached. */
async function ready(
  t: TestContext,
  proofs: object[] = [],
  size = { width: 1440, height: 900 },
  profile: Profile = SAM,
) {
  const s = await site(t),
    p = await s.open('/', size);
  await s.signUp(p, 'sam');
  const [u] = await s.db.q<{ id: string }>('SELECT id FROM users');
  await s.db.as(u!.id, async (q) => {
    await q('INSERT INTO profiles (user_id, profile) VALUES ($1, $2)', [u!.id, JSON.stringify(profile)]);
    await q('INSERT INTO resumes (user_id, job_id, draft, profile, updated_at) VALUES ($1, 1, $2, $3, now())', [
      u!.id,
      JSON.stringify({ draft: DRAFT, cut: 0, warnings: [] }),
      JSON.stringify(profile),
    ]);
  });
  const call = (method: string, path: string, body?: object) =>
    p.evaluate(
      async ([m, u, b]) => {
        const r = await fetch(`/api${u}`, {
          method: m!,
          headers: { 'content-type': 'application/json' },
          ...(b && { body: b }),
        });
        return r.status === 204 ? null : r.json();
      },
      [method, path, body ? JSON.stringify(body) : ''],
    );
  for (const x of proofs) await call('POST', '/proofs', x);
  const gone = (label: string) => s.db.q('UPDATE proofs SET misses = 2 WHERE label = $1', [label]);
  return { ...s, p, call, gone };
}
const note = (p: Page) => p.getByRole('group', { name: 'About this line' }),
  to = (p: Page, state: string) => p.locator(`.threads .run.lit.${state}`),
  fits = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('a link or a person who said yes is attached to a line, and joined to it', async (t) => {
  const s = await ready(t),
    { p } = s;
  await p.goto(`${s.url}/write/1`);
  await p.getByRole('textbox', { name: 'Bus Tracker, line 1' }).click();
  await to(p, 'solid').nth(1).waitFor({ state: 'attached' });
  const before = await to(p, 'solid').count();
  await note(p).getByRole('button', { name: 'Attach proof' }).click();
  assert.ok(await p.getByLabel('What shows it?').evaluate((e) => e === document.activeElement));
  await p.getByLabel('What is it?').fill('The bus tracker');
  await p.getByLabel('Link').fill('http://localhost/bus');
  assert.deepEqual(await accessible(p), []);
  await p.keyboard.press('Enter');
  await note(p).getByRole('alert').getByText('isn’t a link other people can open').waitFor();
  assert.equal(await p.getByLabel('Link').inputValue(), 'http://localhost/bus', 'nothing typed is lost');

  await p.getByRole('textbox', { name: 'Cashier, line 1' }).click();
  await p.getByRole('textbox', { name: 'Bus Tracker, line 1' }).click();
  assert.equal(await p.getByLabel('What is it?').inputValue(), 'The bus tracker', 'not even by going away');
  await p.getByLabel('Link').fill('example.com/bus');
  await p.keyboard.press('Enter');
  const link = note(p).getByRole('link', { name: 'The bus tracker' });
  await link.waitFor();
  assert.equal(await link.getAttribute('href'), 'https://example.com/bus');
  assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
  await note(p).getByText('Code. You attached this').waitFor();
  assert.equal(await to(p, 'solid').count(), before + 1);

  await note(p).getByRole('button', { name: 'Remove The bus tracker' }).click();
  await link.waitFor({ state: 'detached' });
  await p.getByRole('button', { name: 'Undo' }).click();
  await link.waitFor();

  await p.getByRole('textbox', { name: 'Cashier, line 1' }).click();
  await note(p).getByRole('button', { name: 'Attach proof' }).click();
  await p.getByLabel('What shows it?').selectOption('A person');
  await p.getByLabel('Who are they?').fill('Dana, my shift lead');
  await p.getByRole('button', { name: 'Attach it' }).click();
  assert.equal((await s.call('GET', '/proofs')).length, 1, 'not before they said yes');
  await p.getByLabel('I asked them and they said yes').check();
  await p.getByRole('button', { name: 'Attach it' }).click();
  await note(p).getByText('They said yes to being asked').waitFor();
  assert.deepEqual(
    (await s.call('GET', '/proofs')).map((x: any) => [x.fact, x.label, x.url]),
    [
      ['f1', 'The bus tracker', 'https://example.com/bus'],
      ['f3', 'Dana, my shift lead', null],
    ],
  );
  assert.deepEqual(s.problems, []);
});

test('a link that stopped working breaks its thread and can be replaced, on the proof page too', async (t) => {
  const s = await ready(t, [CODE]),
    { p } = s;
  const [{ id }] = await s.call('GET', '/proofs');
  await s.call('PUT', '/jobs/1/share', { on: true, proofs: [id] });
  await s.gone('The bus tracker');
  await p.goto(`${s.url}/write/1?proof=1`);
  await p.getByRole('heading', { name: 'Your proof page has nothing to show' }).waitFor();
  await p.getByRole('link', { name: 'Replace a link on your resume' }).click();
  await p.getByRole('textbox', { name: 'Bus Tracker, line 1' }).click();
  await note(p).getByText('This link stopped working').waitFor();
  await to(p, 'broken').waitFor({ state: 'attached' });
  await note(p).getByRole('button', { name: 'Replace the link' }).click();
  assert.equal(await p.getByLabel('What is it?').inputValue(), 'The bus tracker');
  await p.getByRole('textbox', { name: 'Link' }).fill('https://example.com/moved');
  await p.getByRole('button', { name: 'Replace it' }).click();
  await to(p, 'broken').waitFor({ state: 'detached' });
  await p.getByRole('link', { name: 'Proof page' }).click();
  await p.getByRole('heading', { name: 'Your proof page is on' }).waitFor();
  await p.waitForFunction(async () => (await (await fetch('/api/proofs')).json()).length === 1);
  const { token } = await s.call('GET', '/jobs/1/share'),
    page = await s.call('GET', `/shared/${token}`);
  assert.equal(page.lines[0].proofs[0].url, 'https://example.com/moved');
  assert.deepEqual(s.problems, []);
});

test('the proof page is off until I turn it on, shows what I saw, and closes at once', async (t) => {
  const s = await ready(t, [CODE, DANA]),
    { p } = s;
  await p.goto(`${s.url}/write/1`);
  await p.getByRole('link', { name: 'Proof page' }).click();
  await p.getByRole('heading', { name: 'Your proof page is off. Only you can see it' }).waitFor();
  await p.getByText('Your email, phone number and address, or which job you made this for.').waitFor();
  assert.equal(await p.getByRole('checkbox', { checked: true }).count(), 0);
  await p.getByRole('button', { name: 'Turn it on' }).click();
  await p.getByText('Pick at least one thing to show first').waitFor();
  await p.keyboard.press('Space');
  assert.ok(await p.getByRole('checkbox', { name: 'The bus tracker' }).isChecked());
  const preview = p.getByRole('region', { name: 'What others will see' });
  await preview.getByText(LINE).waitFor();
  assert.equal(await preview.getByText('Dana').count(), 0);
  assert.equal(await p.getByLabel('Link to your page').count(), 0);
  await p.getByRole('button', { name: 'Turn it on' }).click();
  const box = p.getByLabel('Link to your page');
  await box.waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.getByRole('button', { name: 'Copy the link' }).click();
  await p.getByText('Link copied').waitFor();
  const link = await box.inputValue();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), link);

  const other = await s.open('/sign-in'),
    r = (await other.goto(link))!;
  assert.equal(r.status(), 200);
  assert.match(r.headers()['cache-control']!, /no-store/);
  assert.equal(await other.locator('meta[name="robots"]').getAttribute('content'), 'noindex, nofollow, noarchive');
  assert.equal(await other.locator('meta[name="referrer"]').getAttribute('content'), 'no-referrer');
  assert.equal(await other.getByRole('main').innerText(), await preview.innerText(), 'exactly what Sam saw');
  await other.getByText('Sam attached this').waitFor();
  await other.locator('.threads .run.solid').waitFor({ state: 'attached' });
  const all = await r.text();
  for (const secret of [SAM.contact.email, SAM.contact.phone, SAM.contact.location, 'Dana', 'Maple', 'Robotics'])
    assert.ok(!all.includes(secret), `${secret} is on the page`);
  assert.ok(!/verified|proven/i.test(all));
  assert.equal(await other.getByRole('link').first().getAttribute('rel'), 'noopener noreferrer');

  p.on('dialog', (d) => void d.accept());
  await p.getByRole('button', { name: 'Get a new address' }).click();
  await p.getByText('This is your new address').waitFor();
  const next = await box.inputValue();
  assert.notEqual(next, link);
  assert.equal((await other.goto(link))!.status(), 404);
  assert.equal((await other.goto(next))!.status(), 200);
  await p.getByRole('button', { name: 'Turn it off' }).click();
  await p.getByRole('heading', { name: 'Your proof page is off' }).waitFor();
  await p.getByText('Saving').waitFor({ state: 'detached' });
  assert.equal((await other.goto(next))!.status(), 404);
  await other.getByRole('heading', { name: 'This page isn’t here' }).waitFor();
  assert.equal((await other.goto(`${s.url}/p/nope`))!.status(), 404);
  assert.deepEqual(s.problems, []);
});

test('when turning it off fails, it says the page is still on', async (t) => {
  const s = await ready(t, [CODE]),
    { p } = s;
  await s.call('PUT', '/jobs/1/share', { on: true, proofs: [1] });
  await p.goto(`${s.url}/write/1?proof=1`);
  await p.route('**/api/jobs/1/share', (r) => r.abort());
  await p.getByRole('button', { name: 'Turn it off' }).click();
  await p.getByRole('alert').getByText('That didn’t save, so nothing changed').waitFor();
  await p.getByRole('heading', { name: 'Your proof page is on' }).waitFor();
  await p.unroute('**/api/jobs/1/share');
  await p.getByRole('checkbox', { name: 'The bus tracker' }).click();
  await p.getByText('it has to show one thing').waitFor();
  assert.ok(await p.getByRole('checkbox', { name: 'The bus tracker' }).isChecked());
  assert.deepEqual(
    s.problems.filter((x) => !/ERR_FAILED/.test(x)),
    [],
  );
});

test('without a resume or without proof, it says what to do first', async (t) => {
  const s = await ready(t),
    { p } = s;
  await p.goto(`${s.url}/write/2?proof=1`);
  await p.getByText('so write that first').waitFor();
  await p.goto(`${s.url}/write/1?proof=1`);
  await p.getByRole('heading', { name: 'Nothing attached yet' }).waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.getByRole('link', { name: 'Go to my resume' }).click();
  await p.getByRole('button', { name: 'Attach proof' }).waitFor();
  assert.deepEqual(s.problems, []);
});

test('it fits a phone and paper with long words, in every design, light and dark', async (t) => {
  const long = structuredClone(SAM);
  long.contact.name = 'Sam Alexandria Konstantinopoulos-Rivera de la Cruz';
  const s = await ready(
      t,
      [{ ...CODE, label: `The bus tracker ${'x'.repeat(100)}` }, { ...CODE, kind: 'demo', label: 'Running' }, DANA],
      { width: 390, height: 844 },
      long,
    ),
    { p } = s;
  const { token } = await s.call('PUT', '/jobs/1/share', { on: true, proofs: [1, 2, 3] });
  for (const design of ['daylight', 'timetable', 'evening'])
    for (const mode of ['light', 'dark']) {
      await p
        .context()
        .addCookies(Object.entries({ design, mode }).map(([name, value]) => ({ name, value, url: s.url })));
      for (const path of [`/p/${token}`, '/write/1?proof=1', '/write/1']) {
        await p.goto(s.url + path);
        if (path === '/write/1') {
          await p.getByRole('textbox', { name: 'Bus Tracker, line 1' }).click();
          await p.getByRole('button', { name: 'Attach more proof' }).click();
          // A button half under the fixed bar counts as too small, so the check looks at a page scrolled clear of it.
          await p.getByRole('button', { name: 'Take it out' }).evaluate((e) => e.scrollIntoView({ block: 'center' }));
        }
        assert.ok(await fits(p), `${path} is too wide in ${design}`);
        assert.deepEqual(await accessible(p), [], `${path}, ${design}, ${mode}`);
      }
    }
  await p.goto(`${s.url}/p/${token}`);
  assert.equal(await p.locator('.threads .run').count(), 3);
  await p.emulateMedia({ media: 'print' });
  assert.ok(await p.locator('.threads').first().isHidden());
  assert.equal(
    await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme),
    'light',
    'dark words on white paper',
  );
  assert.deepEqual(s.problems, []);
});
