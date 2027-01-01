import test from 'node:test';
import assert from 'node:assert/strict';
import { accessible, site } from './site.ts';

test('a student hides the big names, and adds a company that is missing', async (t) => {
  const s = await site(t),
    p = await s.open('/jobs');
  await s.db.q("UPDATE jobs SET company = 'Shopify' WHERE id = 2");
  await s.signUp(p, 'niche');
  const hide = p.getByRole('button', { name: /Less known companies/ });
  await hide.click();
  await p.waitForURL(/small=yes/);
  await p.getByText('59 jobs', { exact: true }).waitFor();
  assert.equal(await hide.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await accessible(p), []);

  await p.goto(`${s.url}/settings`);
  await p.getByLabel('Company name').fill('Tiny Dairy');
  const link = p.getByLabel('Link to its job page');
  await link.fill('linkedin.com/company/tiny');
  await p.getByRole('button', { name: 'Add company' }).click();
  await p.getByText('Workterm can’t read that page yet.').waitFor();
  await link.fill('https://tinydairy.bamboohr.com/careers');
  await p.getByRole('button', { name: 'Add company' }).click();
  await p.getByText(/^Added\. If it has student jobs/).waitFor();
  assert.deepEqual(await s.db.q('SELECT provider, board, company FROM boards'), [
    { provider: 'bamboohr', board: 'tinydairy', company: 'Tiny Dairy' },
  ]);
  assert.deepEqual(await accessible(p), []);
  assert.deepEqual(s.problems, []);
});
