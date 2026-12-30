// Each test here failed on commit bdbf696. The ones marked todo are not fixed yet; see prompts/00-brief.md.
// If a fix changes a function's shape, update the call. Never loosen what is expected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/core/db.ts';
import { scan } from '../src/core/discovery.ts';
import { jobKey, locationMatches } from '../src/core/matching.ts';
import { DEFAULTS } from '../src/core/app.ts';
import { boards, kindFromTitle } from '../src/sources/listings/boards.ts';
import { isPrivate, NO_ANSWERS, workPermission } from '../src/fill/plan.ts';
import { mentions } from '../src/resume/screening.ts';
import { normalizeProfile, type Draft } from '../src/resume/profile.ts';
import { repair, unsupported, validateDraft } from '../src/resume/validate.ts';
import type { HttpClient } from '../src/core/types.ts';

test('one broken company board does not lose the other boards', { todo: 'bug 2' }, async () => {
  const http = {
    json: async (url: string) => {
      if (url.includes('typo')) throw new Error('HTTP 404');
      const board = url.includes('second') ? 'second' : 'first';
      return { jobs: [{ title: 'Software Intern', absolute_url: `https://boards.greenhouse.io/${board}/jobs/1`, location: { name: 'Toronto' }, content: 'x' }] };
    },
  } as unknown as HttpClient;
  const store = new Store(':memory:');
  const result = await scan(store, http, [boards], {
    ...DEFAULTS.search, kinds: [],
    boards: [{ provider: 'greenhouse', board: 'first' }, { provider: 'lever', board: 'typo' }, { provider: 'greenhouse', board: 'second' }],
  });
  assert.equal(store.jobs().length, 2);
  assert.equal(result.errors.length, 1, 'the broken board is still reported');
});

test('places understand provinces, regions and remote', { todo: 'bug 3' }, () => {
  const at = (location: string, places: string[], remoteCountry: string | null = null) => locationMatches(location, { places, remoteCountry });
  assert.ok(at('Toronto, ON, Canada', ['Ontario']), 'Ontario includes Toronto');
  assert.ok(at('Markham, ON, Canada', ['GTA']), 'GTA includes Markham');
  assert.ok(at('Mississauga, ON, Canada', ['Greater Toronto Area']));
  assert.ok(at('Remote - CA-ON', [], 'Canada'));
  assert.ok(!at('Ontario, CA, USA', ['Ontario, Canada']), 'Ontario, California is not Ontario, Canada');
  assert.ok(!at('Vancouver, BC, Canada', ['Ontario']));
});

test('a question about needing a visa is never answered Yes for someone who does not need one', { todo: 'bug 1' }, () => {
  const a = { ...NO_ANSWERS, country: 'Canada', workCountries: ['Canada'] };
  for (const q of ['Do you require a visa to work in Canada?', 'Do you need a work permit to work in Canada?', 'Are you currently on a work permit in Canada?'])
    assert.notEqual(workPermission(q, a, ['Toronto, Canada']), 'Yes', q);
  assert.equal(workPermission('Are you legally authorized to work in Canada?', a, []), 'Yes');
});

test('work term questions are not treated as legal questions', { todo: 'bug 7' }, () => {
  assert.ok(!isPrivate('Which work terms are you available for?'));
  assert.ok(isPrivate('I agree to the terms and conditions'));
  assert.ok(isPrivate('Do you identify as Black?'));
});

test('job type is read from the role, not from any matching word', { todo: 'bug 6' }, () => {
  assert.notEqual(kindFromTitle('Student Success Manager'), 'internship');
  assert.notEqual(kindFromTitle('Intern Program Manager'), 'internship');
  assert.equal(kindFromTitle('Software Developer, PEY'), 'internship');
  assert.notEqual(kindFromTitle('Summer Analyst 2027'), 'full_time', 'unsure should be unknown, not full time');
});

test('one Greenhouse job has one key on every link', { todo: 'bug 8' }, () => {
  const keys = ['https://boards.greenhouse.io/acme/jobs/123', 'https://job-boards.greenhouse.io/acme/jobs/123', 'https://boards.greenhouse.io/embed/job_app?for=acme&token=123'].map((u) => jobKey(u));
  assert.equal(new Set(keys).size, 1);
});

test('short skill names do not match ordinary words', { todo: 'bug 9' }, () => {
  assert.ok(!mentions('I like to go outside', 'Go'));
  assert.ok(!mentions('Worked in R&D', 'R'));
  assert.ok(!mentions('Objective-C', 'C'));
  assert.ok(mentions('Services written in Go', 'Go'));
});

test('invented claims are caught even when they contain no listed word', { todo: 'bug 4' }, () => {
  const fact = 'Built and tested Python software that connects to BLE sensors.';
  for (const claim of [
    'Built Python software used by customers across the company.',
    'Doubled the speed of Python software for BLE sensors.',
    'Built Python software with elixir, solidity and prometheus for BLE sensors.',
    'Solely built Python software for BLE sensors, saving the team weeks.',
    'Built Python software with zero downtime.',
  ]) assert.notDeepEqual(unsupported(claim, fact), [], claim);
  assert.deepEqual(unsupported('Tested and built Python software for BLE sensors.', fact), [], 'honest rewording still passes');
});

test('a job the model leaves out is noticed and kept on the resume', { todo: 'bug 5' }, () => {
  const p = normalizeProfile({ contact: { name: 'Sam Lee', email: '', phone: '', location: '', links: [] }, summary: 'Student.', education: [], skills: [{ group: 'Languages', items: ['Java'] }], projects: [],
    experience: [{ title: 'Intern', org: 'X', dates: '2026', note: '', bullets: ['Built Java apps.'] }, { title: 'Crew Chief', org: 'Y', dates: '2025', note: '', bullets: ['Led a crew.'] }] });
  const draft: Draft = { summary: 'Student.', skills: p.skills, projects: [], experience: [{ id: 'e1', bullets: [{ text: 'Built Java apps.', sources: ['f1'] }] }] };
  assert.ok(validateDraft(draft, p).length > 0);
  assert.deepEqual(repair(draft, p).experience.map((e) => e.id), ['e1', 'e2']);
});
