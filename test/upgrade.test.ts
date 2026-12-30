import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/core/db.ts';

/** Made by running the original version (a836504) with invented data. */
const old = () => { const path = join(mkdtempSync(join(tmpdir(), 'jobpilot-')), 'jobpilot.db'), db = new DatabaseSync(path); db.exec(readFileSync(join(import.meta.dirname, 'fixtures/database-original.sql'), 'utf8')); return { path, db }; };
const TABLES = ['jobs', 'tasks', 'events', 'settings', 'applications', 'stage_events', 'reminders', 'suggestions', 'emails'];

test('a database from the original version upgrades with every row intact, and a copy is kept', () => {
  const { path, db } = old(), before = Object.fromEntries(TABLES.map((t) => [t, db.prepare(`SELECT * FROM ${t}`).all()])); db.close();
  assert.equal(before.jobs!.length, 3);

  const store = new Store(path);

  for (const t of TABLES) {
    const columns = Object.keys(before[t]![0] ?? {}).join(',') || '*';
    assert.deepEqual(store.db.prepare(`SELECT ${columns} FROM ${t}`).all(), before[t], t);
  }
  assert.equal(new Date(store.rows().find((r) => r.id === 2)!.closesAt!).toLocaleDateString('en-CA'), '2027-01-15');
  assert.ok(existsSync(`${path}.before-v5`));
  store.close(); new Store(path).close();
});
