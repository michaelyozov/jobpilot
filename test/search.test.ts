import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { Store } from '../src/core/db.ts';
import { blocks } from '../src/core/blocks.ts';
import { jobText } from '../src/core/text.ts';
import { workIn } from '../src/core/work.ts';
import type { Listing } from '../src/core/types.ts';

const job = (n: number, o: Partial<Listing> = {}): Listing => ({ source: 'a', company: `Company ${n}`, title: 'Software Intern', url: `https://jobs.lever.co/acme/${n}`, locations: ['Toronto, ON'], kind: 'internship', terms: [], degrees: [], category: null, postedAt: n, ...o });
const store = (...text: string[]) => { const s = new Store(':memory:'); text.forEach((description, i) => s.upsertJob(job(i + 1, { description }))); return s; };

test('search finds words in the description, together with the title, company and place', () => {
  const s = store('You will write Python every day.', 'You will write Java.');
  assert.deepEqual(s.search('python'), [1]); assert.deepEqual(s.search('PYTH'), [1], 'while he is still typing');
  assert.deepEqual(s.search('python toronto intern "company 1"'), [1]); assert.deepEqual(s.search('python java'), [], 'every word must be there');
});

test('search knows C++ from C, finds words without their accents, and takes any typing', () => {
  const s = store('Modern C++ and Node.js in Montréal', 'Plain C on small boards', 'A place to go far', 'Google scale');
  assert.deepEqual(s.search('c++'), [1]); assert.deepEqual(s.search('c'), [2], 'one letter is a whole word'); assert.deepEqual(s.search('node.js montreal'), [1]); assert.deepEqual(s.search('go'), [3]);
  for (const odd of ['', '   ', '"', "'", '*', 'a"b', 'NEAR(', 'title:x', '- OR', '((', '&', '東京', '\0']) assert.ok(Array.isArray(s.search(odd)), odd);
});

test('search follows a description that is added, changed or taken away', () => {
  const s = store('Python'); s.setDescription(1, 'Rust now'); assert.deepEqual([s.search('python'), s.search('rust')], [[], [1]]);
  s.db.exec('UPDATE jobs SET description=NULL'); assert.deepEqual(s.search('rust'), []); s.upsertJob(job(1, { title: 'Haskell Intern' })); assert.deepEqual(s.search('haskell'), [1]);
});

test('remote, hybrid and on site are read only when the post says so', () => {
  const at = (l: string[], d = '', t = 'Software Intern') => workIn(l, t, d);
  assert.equal(at(['Remote in Canada']), 'remote'); assert.equal(at(['Toronto, ON (Hybrid)']), 'hybrid'); assert.equal(at(['Toronto'], '', 'Intern (Remote)'), 'remote');
  assert.equal(at(['Toronto'], 'This is a hybrid role with our team.'), 'hybrid'); assert.equal(at(['Toronto'], 'You will be in the office 3 days a week.'), 'hybrid'); assert.equal(at(['Toronto'], 'Work arrangement: On-site'), 'onsite');
  assert.equal(at(['Toronto'], 'This position is fully remote.'), 'remote'); assert.equal(at(['Toronto'], 'This position is 100% on-site.'), 'onsite');
  assert.equal(at(['Toronto, ON', 'Remote in Canada']), null, 'either one, so it does not say which');
  for (const no of ['We build hybrid cloud software.', 'Monitor remote sensors on hybrid vehicles.', 'Hybrid mobile apps with React', 'This role is not remote.', 'Support remote teams', 'Remote work is not available']) assert.equal(at(['Toronto'], no), null, no);
});

test('remote, hybrid and on site in the words real posts use', () => {
  const cases = { hybrid: ['Remote Position: Hybrid Region: Americas', 'This role will be in-office on a hybrid schedule. Team Members will be expected to work in the office at least 3 days per week.', 'Work hybrid from our Toronto office', 'You can work hybrid from one of our offices', 'Able to work from our Toronto office on a hybrid schedule', 'Work Location Type: Hybrid', 'Modèle de travail : Hybride Numéro de demande : 1',
      'This role requires on-site presence (3 days per week) at our Mississauga site.', 'This position is eligible for the Hybrid Work Program, with a minimum requirement of three (3) days per week onsite.', 'Join us. #LI-SJ1 #LI-Hybrid'],
    remote: ['Remote Position: Yes Region: Americas', 'With a fully remote workplace, we provide flexibility. We build a hybrid human + AI model.', 'Location:\u00a0Remote (Global) Type:\u00a0Internship'], onsite: ['Location: This role is on-site in Toronto, ON.', 'This role is for Fully Onsite work.', 'Reliable transportation to work onsite at our Bobcaygeon location every day'],
    none: ['Remote Position: No', 'Our approach, supporting office, remote, and hybrid work based on business needs.', 'Participate in video and in-person interviews', 'On-site cafeteria and free refreshments', 'Location: Toronto (in person or hybrid)', 'Pay may vary in line with our hybrid working policy', '#LI-Hybrid #LI-Onsite'] };
  for (const [want, posts] of Object.entries(cases)) for (const p of posts) assert.equal(workIn(['Toronto, ON'], 'Intern', p) ?? 'none', want, p);
});

test('headings and lists from a job page are kept', () => {
  const t = jobText('<h2>About us</h2><p>We build bridges.</p><p><strong>What you will do</strong></p><ul><li>Write code</li><li>Test <b>it</b></li></ul><p><b>Note:</b> bring lunch.</p>');
  assert.deepEqual(blocks(t), [{ kind: 'heading', text: 'About us' }, { kind: 'text', text: 'We build bridges.' }, { kind: 'heading', text: 'What you will do' }, { kind: 'list', items: ['Write code', 'Test it'] }, { kind: 'text', text: 'Note: bring lunch.' }]);
});

test('headings and lists are found in text he pasted', () => {
  const t = 'About the role\nYou will join a team that builds tools for thousands of students across the whole country.\n\nWhat you bring:\n- Java\n* Git\n• SQL\n\nToronto, ON\nPay: $30 an hour';
  assert.deepEqual(blocks(t).map((b) => b.kind === 'list' ? b.items : `${b.kind}: ${b.text}`), ['heading: About the role', 'text: You will join a team that builds tools for thousands of students across the whole country.', 'heading: What you bring:', ['Java', 'Git', 'SQL'], 'text: Toronto, ON\nPay: $30 an hour']);
});

test('no word of a description is ever lost or moved when it is laid out', async () => {
  const line = fc.constantFrom('About us', '## Duties', '• Write code', '- Test it', '* Ship', '', '', 'What you bring:', 'We build tools that thousands of people use every single day at work.', '•', '- ', '##', '1. First', 'Pay: $30', '—', 'Ünïcode 東京');
  const words = (t: string) => t.match(/[\p{L}\p{N}$]+/gu) ?? [];
  await fc.assert(fc.property(fc.array(fc.oneof(line, fc.string()), { maxLength: 40 }), (l) => {
    const text = l.join('\n'); assert.deepEqual(words(blocks(text).map((b) => b.kind === 'list' ? b.items.join('\n') : b.text).join('\n')), words(text));
  }), { numRuns: 500 });
});
