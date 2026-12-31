import test from 'node:test';
import assert from 'node:assert/strict';
import { accessible, site } from './site.ts';

test('save, apply with undo, add a next step, use the board, remove with undo', async (t) => {
  const s = await site(t), p = await s.open(); await s.signUp(p, 'ana'); await p.goto(`${s.url}/applications`); await p.getByText('Nothing here yet').waitFor(); await p.goto(`${s.url}/jobs/1`);
  await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.getByRole('button', { name: 'Saved' }).waitFor(); await p.getByRole('button', { name: 'I applied' }).click(); await p.getByRole('button', { name: 'Undo' }).click(); await p.getByRole('button', { name: 'I applied' }).click(); await p.getByRole('link', { name: 'Applied', exact: true }).click(); await p.waitForURL(/applications/);
  await p.getByRole('button', { name: /^Details for/ }).click(); assert.deepEqual(await accessible(p), []); await p.getByLabel('Next step').fill('Phone interview'); await p.getByLabel('When').fill(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })); await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.getByText('Phone interview for Maple Robotics, today').waitFor();
  await p.getByRole('button', { name: 'Board' }).click(); await p.locator('.ticket').dragTo(p.getByRole('region', { name: 'Interview' })); await p.getByRole('region', { name: 'Interview' }).locator('.ticket').waitFor(); assert.deepEqual(await accessible(p), []); await p.reload(); assert.equal(await p.getByLabel(/^Stage for/).inputValue(), 'interview');
  await p.getByRole('button', { name: /^Details for/ }).click(); await p.getByRole('button', { name: 'Take off my list' }).click(); await p.getByText('Nothing here yet').waitFor(); await p.getByRole('button', { name: 'Undo' }).click(); await p.getByText('Phone interview for Maple Robotics, today').waitFor();
  await p.setViewportSize({ width: 390, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(await accessible(p), []); assert.deepEqual(s.problems, []);
});
