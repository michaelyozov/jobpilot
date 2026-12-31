import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from 'playwright';
import { about, closeBrowser, RESUME, start, until, type Screen } from './browser.ts';

after(closeBrowser);
const DAY = 86_400_000;
const seed = ({ app, rated, unread }: Pick<Screen, 'app' | 'rated' | 'unread'>) => {
  for (let i = 1; i < 12; i++) rated(i, 95 - i * 6); unread(20); unread(21); rated(30); rated(31); app.tracker.apply(app.store.rows().find((r) => r.company === 'Company 30')!.id); app.tracker.apply(app.store.rows().find((r) => r.company === 'Company 31')!.id);
  app.tracker.suggest({ jobId: app.tracker.applications()[0]!.jobId, stage: 'interview', summary: 'They want to talk', sender: 'jobs@example.com', subject: 'Hi', at: Date.now(), sureOfJob: false });
  app.store.db.prepare('UPDATE jobs SET closes_at=? WHERE id=2').run(Date.now() + 5 * DAY); app.saveAnswers({ ...app.answers, workCountries: ['Canada'], saved: [{ question: 'Why us?', answer: 'Java' }] });
};
async function clean(page: Page, where: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page: page as any }).analyze();
  assert.deepEqual(violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`), []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${where}: nothing sticks out sideways`);
}

for (const colorScheme of ['light', 'dark'] as const) test(`every screen passes the accessibility checks in ${colorScheme}`, async (t) => {
  const { page, app } = await start(t, { context: { colorScheme, reducedMotion: 'reduce' }, seed }), go = (n: string) => page.getByRole('button', { name: new RegExp(`^${n}`) }).first().click();
  await page.getByText('Why it fits').waitFor(); await clean(page, 'Jobs'); await page.getByRole('button', { name: 'Filter' }).click(); await clean(page, 'filters'); await page.getByRole('button', { name: 'Filter' }).click(); await page.getByLabel('Search jobs').fill('java'); await page.locator('.post mark').first().waitFor(); await clean(page, 'search'); await page.getByLabel('Search jobs').fill(''); await page.locator('.open').click({ position: { x: 5, y: 5 } });
  await page.getByRole('button', { name: 'More', exact: true }).click(); await clean(page, 'More menu'); await page.keyboard.press('Escape');
  await page.keyboard.press('s'); await page.locator('.toast').waitFor(); await clean(page, 'message'); await page.keyboard.press('u');
  await page.locator('.scroll').evaluate((e) => e.scrollTo(0, 9999)); await page.locator('.row', { hasText: 'Software Intern 20' }).click(); await clean(page, 'needs a description');
  await page.keyboard.press('?'); await page.getByRole('dialog').waitFor(); await clean(page, 'keys'); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Kept/ }).click(); await page.getByText('Nothing kept yet').waitFor(); await clean(page, 'empty'); await page.getByRole('button', { name: /^New/ }).click();
  app.store.enqueue('tailor', 'tailor', 1, true); await until(() => !!app.record(1).resume && app.store.job(1)!.status === 'tailored', 'the resume is made'); await page.locator('.row', { hasText: 'Software Intern 1' }).first().click();
  await page.getByRole('button', { name: /Check my resume/ }).click(); await page.locator('mark').first().waitFor(); await clean(page, 'resume check');
  await page.getByRole('button', { name: /all true/ }).click(); await page.getByRole('button', { name: /Open application/ }).click(); await page.getByText('Left for you').waitFor(); await clean(page, 'form');
  await go('Applied'); await page.locator('.app').first().waitFor(); await clean(page, 'board'); await page.getByRole('button', { name: 'List', exact: true }).click(); await page.locator('.sent').waitFor(); await clean(page, 'list of applications'); await page.getByRole('button', { name: 'Board', exact: true }).click(); await page.locator('.app').first().click(); await page.getByLabel('Notes').waitFor(); await clean(page, 'application'); await page.keyboard.press('Escape');
  await go('Me'); await page.getByText('More choices').click(); await page.getByText('Connect Gmail').click(); await clean(page, 'Me'); await page.getByRole('button', { name: /Built a flashcard/ }).click(); await clean(page, 'editing');
});

test('first run passes the accessibility checks', async (t) => {
  const { page } = await start(t, { fresh: true }); await page.getByText('Start with your resume').waitFor(); await clean(page, 'start');
  await page.locator('input[type=file]').setInputFiles({ name: 'r.txt', mimeType: 'text/plain', buffer: Buffer.from(RESUME) }); await page.getByText('Is this right?').waitFor(); await clean(page, 'review');
  await page.getByRole('button', { name: 'This is right' }).click(); for (const n of [1, 2, 3]) { await page.getByText(`Question ${n} of 3`).waitFor(); await clean(page, `question ${n}`); if (n < 3) await page.locator('.ask .go').click(); }
});

test('3,000 jobs stay quick, and only the rows on screen are drawn', async (t) => {
  const { page, app } = await start(t, { seed: ({ app, rated }) => app.store.tx(() => { for (let i = 0; i < 3000; i++) rated(i, i % 100); }) }); await page.locator('.row').first().waitFor();
  assert.ok(await page.locator('.row').count() < 40); const took: number[] = [];
  for (let i = 0; i < 12; i++) took.push(await page.evaluate(() => new Promise<number>((done) => { const old = document.querySelector('.open h1')!.textContent, from = performance.now(); new MutationObserver((_, o) => { if (document.querySelector('.open h1')?.textContent !== old) { o.disconnect(); requestAnimationFrame(() => done(performance.now() - from)); } }).observe(document.querySelector('.open')!, { childList: true, subtree: true, characterData: true }); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true })); })));
  const typical = took.sort((a, b) => a - b)[6]!; t.diagnostic(`skip to next job: ${typical.toFixed(0)} ms, slowest ${took.at(-1)!.toFixed(0)} ms`); assert.ok(typical < 200, `the next job shows in ${typical} ms`);
  await until(() => app.store.jobs().filter((j) => j.status === 'skipped').length === 12, 'all are saved'); await page.locator('.scroll').evaluate((e) => e.scrollTo(0, 80_000)); await until(async () => await page.locator('.row').count() > 10, 'rows are drawn further down');
  await page.getByLabel('Search jobs').fill('company 1234'); await until(async () => await page.locator('.row').count() === 1, 'search finds one');
  await page.getByLabel('Search jobs').fill('company 2999'); await page.getByRole('button', { name: 'See 1 in Skipped' }).click(); await until(async () => await page.locator('.row').count() === 1, 'a skipped job can be found too');
});

test('long and strange text fits, at every width, with 12 jobs on a 13 inch laptop', async (t) => {
  const long = 'Donaudampfschifffahrtsgesellschaftskapitän'.repeat(5);
  const { page, app } = await start(t, { context: { viewport: { width: 1440, height: 735 } }, seed: ({ app, rated }) => { rated(1, 99, { company: long, title: `${long} <img src=x onerror=alert(1)>`, locations: [long, 'مونتريال', '東京', 'x'] }); rated(2, 98, { company: '🚀', title: '工程师实习' }); for (let i = 3; i < 30; i++) rated(i, 90 - i); app.tracker.apply(2); app.store.set('lastScan', { at: Date.now(), matched: 1, added: 1, errors: [`Couldn’t read ${long}.`] }); } });
  await page.locator('.row').first().waitFor(); app.store.db.prepare('UPDATE jobs SET description=? WHERE id=1').run(long.repeat(20) + about(1));
  await page.getByRole('button', { name: 'OK', exact: true }).click(); const shown = await page.evaluate(() => { const s = document.querySelector('.scroll')!.getBoundingClientRect(); return [...document.querySelectorAll('.row')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= s.top && b.bottom <= s.bottom; }).length; }); t.diagnostic(`${shown} jobs visible`); assert.ok(shown >= 12);
  for (const width of [1440, 1100, 800, 420]) for (const place of ['Jobs', 'Applied', 'Me']) {
    await page.setViewportSize({ width, height: 760 }); await page.locator('nav button').nth(['Jobs', 'Applied', 'Me'].indexOf(place)).click(); await page.waitForTimeout(60);
    const out = await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest('.board, .hidden'); }).slice(0, 3).map((e) => `${e.tagName}.${e.className}`)); assert.deepEqual(out, [], `${place} at ${width}`);
  }
});
