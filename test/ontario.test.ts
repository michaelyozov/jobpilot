import test from 'node:test';
import assert from 'node:assert/strict';
import { says } from '../server/ontario.ts';
import { swapTest } from '../server/swap.ts';
import { learnNext, READY } from '../server/learn.ts';
import { takeDetail } from '../server/store.ts';
import { engine, listing } from './engine.ts';

const FILL = 'You will help the team build tools for people across the province. '.repeat(8);
const read = (description: string, areas = ['Ontario']) =>
  says({ areas, detail: 'read', description: `${FILL}\n${description}` });

test('it finds what a post says, and shows the sentence', () => {
  const s = read(
    'Pay: $25 to $30 per hour.\nWe use artificial intelligence to screen applicants.\nThis posting is for an existing vacancy.',
  )!;
  assert.match(s.pay!.quote, /\$25 to \$30/);
  assert.deepEqual([s.ai!.used, s.vacancy!.open], [true, true]);
  assert.equal(read('We do not use AI to screen or select applicants.')!.ai!.used, false);
  assert.equal(read('This posting is not for an existing vacancy.')!.vacancy!.open, false);
});
test('it says nothing where it can’t be fair', () => {
  assert.deepEqual(read('Python'), { pay: null, ai: null, vacancy: null });
  assert.equal(read('Pay: $25 per hour.', ['Quebec']), null, 'another province');
  assert.equal(says({ areas: ['Ontario'], detail: 'blocked', description: FILL }), null, 'a post nobody could read');
  assert.equal(says({ areas: ['Ontario'], detail: 'read', description: 'Join us.' }), null, 'only an opening line');
  assert.equal(
    read('Vous allez travailler avec nous dans une équipe pour les clients et les projets. '.repeat(12)),
    null,
  );
});
test('these aren’t about pay, hiring or an opening', () => {
  for (const s of [
    'We raised $40 million in funding.',
    'You will use AI to review code.',
    'Please do not use AI when you apply.',
    'Our revenue is $500,000,000.',
  ])
    assert.deepEqual(read(s), { pay: null, ai: null, vacancy: null }, s);
});
test('the reply clock runs 45 days from the last interview, in Ontario only', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await e.scan([
    listing(1, { locations: ['Toronto, ON, Canada'] }),
    listing(2, { locations: ['Montréal, QC, Canada'] }),
  ]);
  for (const id of [1, 2]) await a('PUT', `/applications/${id}`, { stage: 'interview', interviewOn: '2027-01-15' });
  const by = async () =>
    Object.fromEntries((await a('GET', '/applications')).data.all.map((x: any) => [x.jobId, x.replyBy]));
  assert.deepEqual(await by(), { 1: '2027-03-01', 2: null });
  await a('PUT', '/applications/1', { interviewOn: '2027-01-20' });
  assert.equal((await by())[1], '2027-03-06', 'a later interview moves it');
  await a('PUT', '/applications/1', { interviewOn: null });
  assert.equal((await by())[1], null);
});
test('the swap test marks sentences anyone could send', () => {
  const job = {
    company: 'Maple Rail',
    title: 'Intern',
    description: 'You will work on signal timing for freight trains.',
  };
  const [a, b] = swapTest(
    ['I am excited to apply to Maple Rail because of its great team.', 'I want to work on signal timing.'],
    job,
    ['We build payment software.', 'We design hospital beds.'],
  );
  assert.deepEqual([a!.anyone, b!.anyone], [true, false]);
  assert.ok(b!.because.includes('signal'));
});
test('anyone can report a post, and who did it is not kept', async (t) => {
  const e = await engine(t);
  await e.scan([listing(1)]);
  const who = e.browser();
  assert.equal((await who('POST', '/jobs/1/report', { why: 'scam', note: 'Asked me for money' })).status, 200);
  assert.equal((await who('POST', '/jobs/99/report', { why: 'scam', note: '' })).status, 404);
  assert.equal((await who('POST', '/jobs/1/report', { why: 'boring', note: '' })).status, 400);
  const [r] = await e.db.q<Record<string, unknown>>('SELECT * FROM reports');
  assert.deepEqual([r!.why, r!.note], ['scam', 'Asked me for money']);
  assert.ok(!Object.keys(r!).some((k) => /user|person|ip|email/.test(k)));
});
test('What should I learn next stays "Coming soon" until Michael writes it', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await e.scan([listing(1)]);
  await takeDetail(e.db, 1, 'Requirements\n\n- Docker', e.now());
  assert.equal((await e.browser()('GET', '/learn')).status, 401);
  assert.equal((await a('GET', '/learn')).data.ready, READY);
  if (!READY) assert.throws(() => learnNext([]), /Not written yet/);
});
