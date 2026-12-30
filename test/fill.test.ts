import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../src/resume/render.ts';
import { fillPage, formUrl } from '../src/fill/filler.ts';
import { formName, isPrivate, NO_ANSWERS, pick, plan, workPermission, type Answers, type Field } from '../src/fill/plan.ts';
import { normalizeProfile } from '../src/resume/profile.ts';
import { loginItem } from '../src/core/autostart.ts';

const profile = normalizeProfile({ contact: { name: 'Sam Lee', email: 'sam@example.com', phone: '555-0100', location: 'Toronto ON', links: ['linkedin.com/in/sam'] }, summary: '', education: [], skills: [], projects: [], experience: [] });
const answers: Answers = { ...NO_ANSWERS, country: 'Canada', workCountries: ['Canada'], degreeLevel: "Bachelor's Degree" };
const field = (label: string, o: Partial<Field> = {}): Field => ({ ref: 'x', kind: 'text', type: 'text', label, required: true, options: [], value: '', ...o });

test('work permission is answered only when certain', () => {
  const ask = (q: string, where = ['Toronto, ON, Canada']) => workPermission(q, answers, where);
  assert.equal(ask('Are you legally eligible to work in Canada?*'), 'Yes');
  assert.equal(ask('Will you now or in the future require visa sponsorship?'), 'No');
  assert.equal(ask('Are you authorized to work in Canada without sponsorship?'), 'Yes');
  for (const q of ['Are you authorized to work in the US?', 'Which visa do you hold?', 'Are you not eligible to work in Canada?', 'Are you a Canadian citizen or permanent resident, legally?', 'Are you authorized to work or do you require sponsorship?']) assert.equal(ask(q), null, q);
  assert.equal(ask('Are you legally authorized to work?', []), null);
});

test('personal and legal questions are never answered, even with a saved answer', () => {
  for (const q of ['Gender', 'Race/Ethnicity', 'Are you a protected veteran?', 'Disability status', 'I agree to the privacy policy', 'Have you been convicted of a felony?', 'Pronouns']) {
    assert.ok(isPrivate(q), q); assert.equal(plan([field(q)], profile, { ...answers, saved: [{ question: q, answer: 'x' }] }, [])[0]!.do, 'ask');
  }
  for (const q of ['What languages do you use?', 'Current Location', 'Page URL']) assert.equal(isPrivate(q), false, q);
});

test('saved answers match the same question, and unclear choices are left alone', () => {
  const a = { ...answers, saved: [{ question: 'How did you hear about us?', answer: 'GitHub' }] };
  assert.equal(plan([field('How did you hear about us? *')], profile, a, [])[0]!.do, 'fill');
  assert.equal(plan([field('How did you hear about them?')], profile, a, [])[0]!.do, 'ask');
  assert.equal(pick([{ ref: '1', label: 'Yes, now' }, { ref: '2', label: 'Yes, later' }], 'Yes'), null);
  assert.equal(formUrl('https://jobs.lever.co/a/1'), 'https://jobs.lever.co/a/1/apply');
  assert.match(formUrl('https://stripe.com/jobs/search?gh_jid=5'), /embed\/job_app\?for=stripe&token=5/);
  assert.deepEqual([formName("ANNE O'NEIL-LEE"), formName('Ian McKay')], ["Anne O'Neil-Lee", 'Ian McKay']);
  assert.match(loginItem('/a&b/node', '/r', '/bin'), /\/a&amp;b\/node/);
});

test('fills a real form in a browser and never submits it', async () => {
  const b = await launch(); try {
    const page = await b.newPage(); await page.setContent(readFileSync(join(import.meta.dirname, 'fixtures/form.html'), 'utf8'));
    const r = await fillPage(page, { url: '', profile, answers, locations: ['Toronto, ON, Canada'], resume: { name: 'Sam_Lee_Resume.pdf', buffer: Buffer.from('%PDF') } });
    const v = (id: string) => page.locator(`#${id}`).inputValue();
    assert.deepEqual([await v('fn'), await v('ln'), await v('em'), await v('li'), await v('deg'), await v('city')], ['Sam', 'Lee', 'sam@example.com', 'https://linkedin.com/in/sam', '1', 'Toronto, Ontario, Canada']);
    assert.equal(await page.locator('input[name=w]').first().isChecked(), true);
    assert.equal(await page.locator('#r').evaluate((e: HTMLInputElement) => e.files![0]!.name), 'Sam_Lee_Resume.pdf');
    assert.deepEqual([await v('trap'), await v('pw'), await v('why')], ['', '', ''], 'hidden, password and open questions stay empty');
    assert.equal(await page.locator('#c').isChecked(), false); assert.equal(await page.locator('input[name=g]:checked').count(), 0);
    assert.deepEqual(r.left.filter((x) => x.required).map((x) => x.label), ['I agree to the privacy terms', 'Why us?*']);
    assert.equal(await page.evaluate(() => (window as any).submits), 0, 'nothing was submitted while filling');
    await page.evaluate(() => (document.getElementById('f') as HTMLFormElement).requestSubmit === undefined || (window as any).f.dispatchEvent(new Event('submit', { cancelable: true })));
    assert.equal(await page.evaluate(() => (window as any).submits), 1, 'the user can submit afterwards');
  } finally { await b.close(); }
});

test('work permission: known phrasings get the right answer and everything else stays blank', () => {
  const cases: [string, 'Yes' | 'No' | null][] = [
    ['Are you legally eligible to work in Canada?', 'Yes'], ['Are you authorised to work in Canada?*', 'Yes'], ['Are you currently legally authorized to work in Canada?', 'Yes'],
    ['Are you legally entitled to work in Canada', 'Yes'], ['Do you have the legal right to work in Canada?', 'Yes'], ['Are you legally authorized to work in the country in which the job is located?', 'Yes'],
    ['Are you authorized to work in Canada without requiring visa sponsorship?', 'Yes'], ['Are you eligible to work in Canada without sponsorship?', 'Yes'],
    ['Will you now or in the future require sponsorship?', 'No'], ['Do you require sponsorship to work in Canada?', 'No'], ['Will you require visa sponsorship now or in the future?', 'No'],
    ['Will you now or in the future require immigration sponsorship for employment with Waabi?', 'No'], ['Do you need employer sponsorship to legally work in Canada?', 'No'],
    ['Do you require a visa to work in Canada?', null], ['Do you need a work permit to work in Canada?', null], ['Do you have a work permit for Canada?', null], ['Are you currently on a work permit in Canada?', null],
    ['Are you unable to work in Canada without sponsorship?', null], ['Are you not authorized to work in Canada?', null], ['Will you not require sponsorship?', null], ['Can you work in Canada without needing sponsorship in the future?', null],
    ['Are you authorized to work in Canada or do you require sponsorship?', null], ['Are you legally authorized to work in Canada for any employer on a full-time basis?', null], ['Are you authorized to work in Canada and the United States?', null],
    ['Are you authorized to work in the United States?', null], ['Do you require sponsorship to work in the U.S.?', null], ['Is there any reason you are not eligible to work in Canada?', null],
    ['What is your work authorization status in Canada?', null], ['Are you a Canadian citizen?', null], ['Is it false that you require sponsorship to work in Canada?', null], ['Would you be able to work without sponsorship in Canada?', null],
  ];
  for (const [q, want] of cases) assert.equal(workPermission(q, answers, ['Toronto, ON, Canada']), want, q);
});
