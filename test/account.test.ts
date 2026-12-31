import test from 'node:test';
import assert from 'node:assert/strict';
import { engine, listing } from './engine.ts';

const login = { email: 'ana@example.com', password: 'correct horse battery' };
test('sign up, sign out, sign in', async (t) => {
  const { browser, db } = await engine(t),
    a = browser();
  assert.equal((await a('GET', '/me')).data, null);
  const r = await a('POST', '/account', { ...login, email: ' Ana@Example.com ' });
  assert.equal(r.status, 400, 'spaces are not an email');
  assert.equal((await a('POST', '/account', { ...login, email: 'Ana@Example.com' })).status, 200);
  assert.equal((await a('GET', '/me')).data.email, 'ana@example.com');
  assert.equal((await browser()('POST', '/account', login)).status, 409);
  await a('DELETE', '/session');
  assert.equal((await a('GET', '/me')).data, null);
  assert.equal((await a('POST', '/session', { ...login, password: 'wrong wrong wrong' })).status, 401);
  assert.equal((await a('POST', '/session', login)).status, 200);
  assert.equal((await a('GET', '/me')).data.email, 'ana@example.com');
  const saved = JSON.stringify([await db.q('SELECT * FROM users'), await db.q('SELECT * FROM sessions')]);
  assert.ok(!saved.includes('correct horse'), 'the password is never stored');
});
test('a stolen database does not contain usable sign-ins, and the cookie is hidden from scripts', async (t) => {
  const { app, db } = await engine(t),
    r = await app.request('/account', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(login),
    }),
    cookie = r.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  const token = /workterm=([^;]+)/.exec(cookie)![1]!;
  assert.ok(!JSON.stringify(await db.q('SELECT * FROM sessions')).includes(token));
});
test('guessing passwords stops after ten tries', async (t) => {
  const { browser, person } = await engine(t);
  await person('ana');
  const b = browser();
  for (let i = 0; i < 10; i++)
    assert.equal((await b('POST', '/session', { ...login, password: `guess number ${i}` })).status, 401);
  assert.equal((await b('POST', '/session', login)).status, 429);
  assert.equal(
    (await b('POST', '/session', { ...login, email: 'bo@example.com' })).status,
    401,
    'other people are not locked out',
  );
});
test('a request from another website is refused', async (t) => {
  const { browser, person } = await engine(t);
  const a = await person('ana');
  for (const origin of ['https://evil.example', 'null', 'http://localhost:9999']) {
    assert.equal((await a('DELETE', '/session', undefined, { origin })).status, 403);
    assert.equal((await browser()('POST', '/session', login, { origin })).status, 403);
  }
  assert.equal((await a('GET', '/me')).data.email, 'ana@example.com');
});
test('the database itself hides other people, even from a careless query', async (t) => {
  const { db, person, scan } = await engine(t);
  await scan([listing(1)]);
  await person('ana');
  await person('bo');
  const [ana, bo] = (await db.q<{ id: string }>('SELECT id FROM users ORDER BY email')).map((u) => u.id) as [
    string,
    string,
  ];
  const put = {
    profiles: "INSERT INTO profiles (user_id, profile) VALUES ($1, '{}')",
    resumes: "INSERT INTO resumes (user_id, job_id, draft, profile) VALUES ($1, 1, '{}', '{}')",
    letters: "INSERT INTO letters (user_id, job_id, letter, profile) VALUES ($1, 1, '{}', '{}')",
    applications: "INSERT INTO applications (user_id, job_id, stage) VALUES ($1, 1, 'saved')",
    usage: "INSERT INTO usage (user_id, day, kind, n) VALUES ($1, '2026-12-30', 'resume', 1)",
    proofs: "INSERT INTO proofs (user_id, fact, kind, label, created_at) VALUES ($1, 'f1', 'code', 'x', now())",
    shares: 'INSERT INTO shares (user_id, job_id, token) VALUES ($1, 1, gen_random_uuid()::text)',
    searches: "INSERT INTO searches (user_id, name, query, seen_at) VALUES ($1, 'x', '', now())",
    setups: "INSERT INTO setups (user_id, setup) VALUES ($1, '{}')",
    kept_posts:
      "INSERT INTO kept_posts (user_id, job_id, title, company, description, facts, kept_at) VALUES ($1, 1, '', '', '', '{}', now())",
    events: "INSERT INTO events (user_id, job_id, at, what) VALUES ($1, 1, now(), 'saved')",
    notes:
      "INSERT INTO notes (user_id, job_id, key, line, question, answer, at) VALUES ($1, 1, 'k', '', '', 'x', now())",
    work: "INSERT INTO work (user_id, kind, state, started_at) VALUES ($1, 'upload', 'running', now())",
  };
  for (const [table, sql] of Object.entries(put)) {
    await db.as(ana, (q) => q(sql, [ana]));
    assert.equal((await db.as(ana, (q) => q(`SELECT * FROM ${table}`))).length, 1, table);
    assert.equal((await db.as(bo, (q) => q(`SELECT * FROM ${table}`))).length, 0, `${table} leaks`);
    await db.as(bo, (q) => q(`DELETE FROM ${table}`));
    assert.equal((await db.q(`SELECT * FROM ${table}`)).length, 1, `${table} can be deleted by others`);
    await assert.rejects(
      db.as(bo, (q) => q(sql, [ana])),
      /row-level security/,
      `${table} can be written by others`,
    );
    assert.equal((await db.as('', (q) => q(`SELECT * FROM ${table}`))).length, 0, 'nobody sees nothing');
  }
  for (const secret of ['users', 'sessions', 'tasks', 'spend'])
    await assert.rejects(
      db.as(bo, (q) => q(`SELECT * FROM ${secret}`)),
      /permission denied/,
    );
  const personal = await db.q<{ t: string; on: boolean }>(
    "SELECT c.relname AS t, c.relrowsecurity AS on FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid WHERE a.attname = 'user_id' AND c.relkind = 'r' AND c.relname <> 'sessions'",
  );
  assert.equal(personal.length, 13);
  assert.ok(
    personal.every((p) => p.on),
    'every table with a person in it is locked',
  );
});
test('deleting an account removes every trace, and needs the password', async (t) => {
  const { db, person, scan } = await engine(t);
  await scan([listing(1)]);
  const a = await person('ana'),
    [u] = await db.q<{ id: string }>('SELECT id FROM users');
  await db.as(u!.id, (q) =>
    q("INSERT INTO applications (user_id, job_id, stage, notes) VALUES ($1, 1, 'saved', 'private note')", [u!.id]),
  );
  const mine = await a('GET', '/account/data');
  assert.equal(mine.data.applications[0].notes, 'private note');
  assert.equal((await a('DELETE', '/account', { password: 'not my password' })).status, 401);
  assert.equal((await a('DELETE', '/account', { password: login.password })).status, 200);
  assert.equal((await a('GET', '/me')).data, null);
  for (const { table_name: n } of await db.q<{ table_name: string }>(
    "SELECT table_name FROM information_schema.columns WHERE column_name IN ('user_id', 'email') AND table_schema = 'public'",
  ))
    assert.equal((await db.q(`SELECT * FROM ${n}`)).length, 0, n);
});
test('the API describes itself', async (t) => {
  const { browser } = await engine(t),
    d = (await browser()('GET', '/openapi.json')).data;
  assert.equal(d.openapi, '3.1.0');
  assert.ok(d.paths['/jobs/{id}'].get && d.components.schemas.Job);
});
