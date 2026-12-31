import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, HumanOnly } from '../src/core/http.ts';
import { hide, publicUrl } from '../server/proofs.ts';
import { Worker } from '../server/worker.ts';
import { engine, listing } from './engine.ts';
import { SAM } from './people.ts';

const draft = {
  summary: '',
  skills: [],
  projects: [{ id: 'p1', bullets: [{ text: 'Built a Python web app, call 416-555-0142', sources: ['f1'] }] }],
  experience: [{ id: 'e1', bullets: [{ text: 'Tracked weekly stock counts', sources: ['f4'] }] }],
};
async function sam(t: test.TestContext) {
  const e = await engine(t);
  await e.scan([listing(1)]);
  const a = await e.person('sam');
  await a('PUT', '/profile', { profile: SAM, version: 0 });
  const [u] = await e.db.q<{ id: string }>('SELECT id FROM users');
  await e.db.q('INSERT INTO resumes (user_id, job_id, draft, profile, updated_at) VALUES ($1, 1, $2, $3, now())', [
    u!.id,
    JSON.stringify({ draft, cut: 0, warnings: [] }),
    JSON.stringify(SAM),
  ]);
  const code = { fact: 'f1', kind: 'code', label: 'The bus tracker', url: 'github.com/example-sam/bus' };
  return { e, a, code };
}
test('a page is off until I turn it on, and shows only what I picked', async (t) => {
  const { e, a, code } = await sam(t),
    one = (await a('POST', '/proofs', code)).data,
    two = (
      await a('POST', '/proofs', { fact: 'f4', kind: 'person', label: 'Dana, my shift lead', url: null, agreed: true })
    ).data;
  assert.equal(one.url, 'https://github.com/example-sam/bus');
  assert.deepEqual((await a('GET', '/jobs/1/share')).data, { on: false, token: null, proofs: [] });

  const off = (await a('PUT', '/jobs/1/share', { on: false, proofs: [one.id] })).data,
    who = e.browser(),
    open = (token: string) => who('GET', `/shared/${token}`);
  assert.equal((await open(off.token)).status, 404, 'saved, but still off');

  const { token } = (await a('PUT', '/jobs/1/share', { on: true, proofs: [one.id] })).data;
  const page = await open(token);
  assert.equal(page.status, 200);
  assert.deepEqual(
    page.data.lines.map((l: any) => l.proofs.map((p: any) => p.label)),
    [['The bus tracker']],
  );
  assert.match(page.headers.get('x-robots-tag')!, /noindex/);
  const text = JSON.stringify(page.data);
  for (const secret of [
    SAM.contact.email,
    SAM.contact.phone,
    SAM.contact.location,
    '416-555-0142',
    'Dana',
    'Company 1',
  ])
    assert.ok(!text.includes(secret), `${secret} is on the page`);

  await a('PUT', '/jobs/1/share', { on: true, proofs: [one.id, two.id] });
  assert.match(JSON.stringify((await open(token)).data), /Dana/);
  const fresh = (await a('PUT', '/jobs/1/share', { on: true, proofs: [one.id], fresh: true })).data;
  assert.equal((await open(token)).status, 404, 'the old address stops working');
  assert.equal((await open(fresh.token)).status, 200);
  await a('DELETE', `/proofs/${one.id}`);
  assert.equal((await open(fresh.token)).status, 404, 'nothing left to show');
});
test('nobody else can see, use or remove my proof', async (t) => {
  const { e, a, code } = await sam(t),
    one = (await a('POST', '/proofs', code)).data,
    b = await e.person('bo');
  assert.deepEqual((await b('GET', '/proofs')).data, []);
  await b('DELETE', `/proofs/${one.id}`);
  assert.equal((await a('GET', '/proofs')).data.length, 1);
  assert.equal((await b('PUT', '/jobs/1/share', { on: true, proofs: [one.id] })).status, 409);
  assert.equal((await e.browser()('GET', '/proofs')).status, 401);
});
test('proof needs a link others can open, a real line, and a person who agreed', async (t) => {
  const { a, code } = await sam(t);
  for (const url of [
    '',
    'javascript:alert(1)',
    'http://localhost/x',
    'http://192.168.0.1',
    'https://me:pw@example.com',
    'file:///etc',
  ])
    assert.equal((await a('POST', '/proofs', { ...code, url })).status, 400, url);
  assert.equal((await a('POST', '/proofs', { ...code, fact: 'f99' })).status, 400);
  assert.equal((await a('POST', '/proofs', { ...code, kind: 'person', url: null })).status, 400);
  assert.equal(publicUrl('example.com/a'), 'https://example.com/a');
  assert.equal(hide('Write to a@b.co or (416) 555-0142, N6A 3K7'), 'Write to (hidden) or (hidden), (hidden)');
});
test('a link that is gone twice is marked, and a site that keeps apps out is not', async (t) => {
  const { e, a, code } = await sam(t);
  await a('POST', '/proofs', code);
  await a('POST', '/proofs', { ...code, url: 'https://example.com/shy' });
  const one = (await a('GET', '/proofs')).data[0];
  const { token } = (await a('PUT', '/jobs/1/share', { on: true, proofs: [one.id] })).data;
  let gone = true;
  const asked: string[] = [],
    http = {
      text: async (url: string) => {
        asked.push(url);
        if (url.endsWith('/shy')) throw new HumanOnly('no');
        if (gone) throw new HttpError(404, url);
        return '';
      },
    };
  const w = new Worker({ db: e.db, http: http as never, sources: [], logos: e.logos, now: e.now });
  const broken = async () => (await a('GET', '/proofs')).data.map((p: any) => p.broken);
  await w.start();
  await w.drain();
  assert.deepEqual(await broken(), [false, false], 'one miss is not enough');
  e.pass(25 * 3_600_000);
  await w.drain();
  assert.deepEqual(await broken(), [true, false]);
  assert.equal(asked.filter((u) => u.endsWith('/shy')).length, 1, 'once a week is enough');
  assert.equal((await e.browser()('GET', `/shared/${token}`)).status, 404, 'a broken link is not shown to anyone');
  gone = false;
  e.pass(8 * 24 * 3_600_000);
  await w.drain();
  assert.deepEqual(await broken(), [false, false]);
  await w.stop();
});
