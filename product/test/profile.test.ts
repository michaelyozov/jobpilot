import test from 'node:test';
import assert from 'node:assert/strict';
import type Anthropic from '@anthropic-ai/sdk';
import { takeDetail } from '../server/store.ts';
import { ClaudeApi } from '../server/model.ts';
import { engine, listing } from './engine.ts';
import { SAM, SAM_READ, SAM_TEXT } from './people.ts';

const upload = (text: string | Uint8Array, name = 'resume.txt') => {
  const f = new FormData();
  f.set('file', new File([text as BlobPart], name));
  return f;
};
const POST =
  'Requirements\n• Python and SQL\n• Experience with Kubernetes\n• Currently enrolled in a computer science degree\n• Strong communication skills';
test('upload, check, confirm, then jobs show the match with my own lines', async (t) => {
  const e = await engine(t);
  await e.scan([listing(1), listing(2)]);
  await takeDetail(e.db, 1, POST, e.now());
  const a = await e.person('ana');
  assert.equal((await a('GET', '/jobs/1')).data.rows, null);
  assert.equal((await a('POST', '/profile/read', upload(SAM_TEXT))).status, 202);
  await e.desk.idle();
  const r = (await a('GET', '/profile/reading')).data;
  assert.equal(r.state, 'done');
  assert.deepEqual(r.read.unverified, []);
  assert.equal((await a('GET', '/profile')).data, null, 'nothing counts until it is confirmed');
  assert.deepEqual((await a('PUT', '/profile', { profile: r.read.profile, version: 0 })).data, { version: 1 });
  assert.equal((await a('GET', '/profile/reading')).data, null);
  assert.equal((await a('GET', '/me')).data.hasProfile, true);
  const j = (await a('GET', '/jobs/1')).data;
  assert.deepEqual(j.match, { met: 2, of: 3 });
  const [py, kube, study, talk] = j.rows;
  assert.equal(py.state, 'have');
  assert.ok(py.proof.every((p: { text: string }) => SAM_TEXT.includes(p.text)));
  assert.equal(kube.state, 'none');
  assert.equal(study.state, 'have');
  assert.equal(talk.state, 'judge');
  assert.equal((await a('GET', '/jobs?sort=match')).data.jobs[0].id, 1);
  assert.equal((await e.browser()('GET', '/jobs/1')).data.match, null, 'a visitor sees no match');
});
test('words the resume does not contain are pointed out', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  e.model.answers.upload = { ...SAM_READ, summary: 'Award winning Kubernetes expert' };
  await a('POST', '/profile/read', upload(SAM_TEXT));
  await e.desk.idle();
  assert.deepEqual((await a('GET', '/profile/reading')).data.read.unverified, ['Award winning Kubernetes expert']);
});
test('adding what I left out updates the table, only if my words name it', async (t) => {
  const e = await engine(t);
  await e.scan([listing(1)]);
  await takeDetail(e.db, 1, POST, e.now());
  const a = await e.person('ana');
  assert.equal((await a('POST', '/profile/lines', { entry: 'p1', text: 'Ran it on Kubernetes' })).status, 404);
  await a('PUT', '/profile', { profile: SAM, version: 0 });
  assert.deepEqual(
    (await a('POST', '/profile/lines', { entry: 'p1', text: 'I put it online for my class', looking: ['Kubernetes'] }))
      .data.counts,
    [],
  );
  assert.equal((await a('GET', '/jobs/1')).data.rows[1].state, 'none');
  assert.deepEqual(
    (
      await a('POST', '/profile/lines', {
        entry: 'p1',
        text: 'Ran the app on a small Kubernetes cluster',
        looking: ['Kubernetes'],
      })
    ).data.counts,
    ['Kubernetes'],
  );
  const row = (await a('GET', '/jobs/1')).data.rows[1];
  assert.equal(row.state, 'have');
  assert.equal(row.proof[0].text, 'Ran the app on a small Kubernetes cluster');
  const { profile } = (await a('GET', '/profile')).data,
    ids = [...profile.projects, ...profile.experience].flatMap((x: (typeof SAM.projects)[number]) =>
      x.bullets.map((b) => b.id),
    );
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], 'f1', 'old lines keep their ids');
  assert.equal((await a('POST', '/profile/lines', { entry: 'e99', text: 'Something else' })).status, 404);
  assert.equal((await a('POST', '/profile/lines', { entry: 'p1', text: ' ' })).status, 400);
});
test('two windows cannot overwrite each other', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await a('PUT', '/profile', { profile: SAM, version: 0 });
  assert.equal((await a('PUT', '/profile', { profile: SAM, version: 0 })).status, 409);
  assert.equal((await a('PUT', '/profile', { profile: { ...SAM, summary: 'New' }, version: 1 })).status, 200);
  assert.equal(
    (await a('PUT', '/profile', { profile: { ...SAM, contact: { ...SAM.contact, name: '' } }, version: 2 })).status,
    400,
  );
});
test('files that are not a resume are refused before any AI is used', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  for (const [bytes, name, say] of [
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0]), 'resume.pdf', /something else/],
    ['%PDF-1.4 nonsense', 'a.pdf', /couldn’t be opened/],
    ['PK broken zip', 'a.docx', /couldn’t be opened/],
    ['hello', 'a.txt', /almost no text/],
  ] as const) {
    const r = await a('POST', '/profile/read', upload(bytes, name));
    assert.equal(r.status, 400, name);
    assert.match(r.data.problem, say);
  }
  assert.equal((await a('POST', '/profile/read', upload(new Uint8Array(6 * 1024 * 1024)))).status, 413);
  assert.equal(e.model.asked.length, 0);
  assert.equal((await e.browser()('POST', '/profile/read', upload(SAM_TEXT))).status, 401);
});
test('limits: five a day each, a failure is not counted, and everyone stops at the daily total', async (t) => {
  const e = await engine(t, {}, 7),
    a = await e.person('ana');
  e.model.fail = new Error('secret inner detail');
  await a('POST', '/profile/read', upload(SAM_TEXT));
  await e.desk.idle();
  const f = (await a('GET', '/profile/reading')).data;
  assert.equal(f.state, 'failed');
  assert.ok(!f.problem.includes('secret'));
  e.model.fail = null;
  for (let i = 0; i < 5; i++) {
    assert.equal((await a('POST', '/profile/read', upload(SAM_TEXT))).status, 202, `try ${i}`);
    await e.desk.idle();
  }
  const no = await a('POST', '/profile/read', upload(SAM_TEXT));
  assert.equal(no.status, 429);
  assert.match(no.data.problem, /tomorrow/);
  const b = await e.person('bo');
  await b('POST', '/profile/read', upload(SAM_TEXT));
  await e.desk.idle();
  assert.equal((await b('GET', '/profile/reading')).data.state, 'done');
  await b('POST', '/profile/read', upload(SAM_TEXT));
  await e.desk.idle();
  assert.match((await b('GET', '/profile/reading')).data.problem, /resting/);
  assert.equal(e.model.asked.length, 7);
  e.pass(24 * 3_600_000);
  assert.equal((await a('POST', '/profile/read', upload(SAM_TEXT))).status, 202, 'a new day');
  await e.desk.idle();
});
test('one at a time, and a restart does not leave it stuck', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  let go = () => {};
  e.model.hold = new Promise<void>((r) => {
    go = r;
  });
  await a('POST', '/profile/read', upload(SAM_TEXT));
  assert.equal((await a('POST', '/profile/read', upload(SAM_TEXT))).status, 409);
  assert.equal((await a('GET', '/profile/reading')).data.state, 'running');
  await e.desk.recover();
  assert.equal((await a('GET', '/profile/reading')).data.state, 'failed');
  go();
  await e.desk.idle();
});
test('the Claude API version sends the right request and never trusts a cut off answer', async () => {
  let sent: Record<string, any> = {},
    stop = 'end_turn';
  const client = {
    beta: {
      messages: {
        create: async (r: Record<string, unknown>) => {
          sent = r;
          return {
            stop_reason: stop,
            content: [
              { type: 'thinking', thinking: '' },
              { type: 'text', text: '{"ok":true}' },
            ],
          };
        },
      },
    },
  } as unknown as Pick<Anthropic, 'beta'>;
  const m = new ClaudeApi(client),
    ask = { model: 'claude-sonnet-5-6', system: 's', prompt: 'p', schema: { type: 'object' } };
  assert.deepEqual(await m.generate(ask), { ok: true });
  assert.deepEqual(sent.output_config.format, { type: 'json_schema', schema: { type: 'object' } });
  assert.equal(sent.tools, undefined);
  for (stop of ['refusal', 'max_tokens', 'schema_enforcement_failed'])
    await assert.rejects(m.generate(ask), /stopped early/);
});
