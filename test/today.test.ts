import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import type { Application, JobCard, Setup } from '../web/lib/api.ts';
import { endOf, questions, said } from '../web/lib/questions.ts';
import { dateIn, things, visit, type Facts } from '../web/lib/today.ts';
import { comesNext, history } from '../web/lib/tracking.ts';

const TODAY = '2026-12-31';
const NOTHING: Setup = {
  year: null,
  graduates: null,
  coop: null,
  terms: [],
  months: [],
  places: [],
  status: null,
  languages: [],
  licence: null,
};
const job = (id: number, more: Partial<JobCard> = {}): JobCard => ({
  id,
  title: `Job ${id}`,
  company: `Company ${id}`,
  logo: null,
  hue: null,
  locations: ['Toronto, ON'],
  postedAt: '2026-12-20T00:00:00.000Z',
  deadline: null,
  closed: false,
  term: null,
  months: [],
  work: null,
  pay: null,
  unsure: [],
  match: null,
  verdict: { answer: 'can', reasons: [] },
  stage: null,
  ...more,
});
const app = (jobId: number, more: Partial<Application> = {}): Application => ({
  jobId,
  title: `Job ${jobId}`,
  company: `Company ${jobId}`,
  logo: null,
  hue: null,
  locations: [],
  deadline: null,
  closed: false,
  stage: 'applied',
  appliedOn: '2026-12-28',
  nextStep: '',
  nextOn: null,
  notes: '',
  seenCount: null,
  hasResume: false,
  interviewOn: null,
  replyBy: null,
  hasLetter: false,
  hasPost: false,
  timeline: [],
  savedAt: '2026-12-20T15:00:00.000Z',
  ...more,
});
const facts = (more: Partial<Facts> = {}): Facts => ({
  today: TODAY,
  applications: [],
  jobs: [],
  setup: { ...NOTHING, year: 2, terms: ['Summer 2027'], places: ['Ontario', 'Remote'] },
  questions: questions(['Ontario', 'Remote'], ['Summer 2027']),
  hasProfile: true,
  toCheck: false,
  since: { top: 0, at: '2026-12-28T17:00:00.000Z' },
  ...more,
});
const lines = (f: Facts) => things(f).map((t) => t.say.join(''));
const unsure = (kind: string, name: string, quote: string) => ({
  verdict: { answer: 'check' as const, reasons: [{ kind, name, answer: 'ask' as const, quote }] } as JobCard['verdict'],
});

test('nothing to do means an empty list, not filler', () => {
  assert.deepEqual(things(facts()), []);
});
test('one of each: what needs me, what closes soon, and new jobs I can take', () => {
  const f = facts({
    applications: [app(9, { nextStep: 'Phone interview', nextOn: '2027-01-03', stage: 'interview' })],
    jobs: [job(3, { deadline: '2027-01-07', title: 'Surveyor' }), job(4), job(5)],
  });

  assert.deepEqual(lines(f), [
    'Phone interview for Company 9 is in 3 days.',
    'Surveyor at Company 3 closes in 7 days. You can take it.',
    'Three new jobs you can take came in since December 28.',
  ]);
});
test('new means it arrived since the last visit, whatever date the post has', () => {
  const f = facts({
    since: { top: 10, at: '2026-12-28T17:00:00.000Z' },
    jobs: [
      job(9, { postedAt: '2026-12-31T00:00:00.000Z' }),
      job(12, { postedAt: '2026-11-01T00:00:00.000Z' }),
      job(13, unsure('years', '2 years', 'Two years')),
      job(14, { stage: 'saved' }),
      job(15, { verdict: { answer: 'cannot', reasons: [] } }),
    ],
  });
  const [t] = things(f);

  assert.equal(t?.kind, 'fresh');
  assert.deepEqual(t?.kind === 'fresh' && t.jobs.map((j) => j.id), [12]);
  assert.equal(t?.say.join(''), 'One new job you can take came in since December 28.');
  assert.equal(t?.proof?.text, 'Second year, free Summer 2027, in Ontario or Remote');
});
test('the first visit never calls old jobs new', () => {
  assert.deepEqual(lines(facts({ since: null, jobs: [1, 2, 3, 4].map((n) => job(n)) })), [
    'You can take four open jobs. The newest three:',
  ]);
});
test('late, today and tomorrow all come before anything else, the oldest first', () => {
  const f = facts({
    applications: [
      app(1, { nextStep: 'Interview', nextOn: '2027-01-01' }),
      app(2, { nextOn: '2026-12-29' }),
      app(3, { nextStep: 'Test', nextOn: TODAY }),
      app(4, { nextOn: '2027-01-08' }),
      app(5, { nextOn: TODAY, stage: 'closed' }),
    ],
    jobs: [job(8)],
  });

  assert.deepEqual(lines(f), [
    'Your next step for Company 2 was 2 days ago. Did it happen?',
    'Test for Company 3 is today.',
    'Interview for Company 1 is tomorrow.',
    'One new job you can take came in since December 28.',
  ]);
});
test('closing soon is two weeks, never past, never applied to, and never a job they can’t take', () => {
  const f = facts({
    since: { top: 99, at: '2026-12-28T17:00:00.000Z' },
    applications: [app(5, { deadline: '2027-01-02' }), app(6, { stage: 'saved', appliedOn: null })],
    jobs: [
      job(1, { deadline: '2027-01-14' }),
      job(2, { deadline: '2027-01-15' }),
      job(3, { deadline: '2026-12-30' }),
      job(4, { deadline: '2027-01-02', verdict: { answer: 'cannot', reasons: [] } }),
      job(5, { deadline: '2027-01-02', stage: 'applied' }),
      job(6, { deadline: '2027-01-10', stage: 'saved' }),
      job(7, { deadline: TODAY, ...unsure('grades', 'a 3.5 GPA', 'GPA of 3.5') }),
    ],
  });

  assert.deepEqual(lines(f), [
    'Job 6 at Company 6 closes in 10 days. You saved it, and you haven’t applied.',
    'Job 7 at Company 7 closes today. You fit so far, with one thing to check.',
    'Job 1 at Company 1 closes in 14 days. You can take it.',
  ]);
});
test('it asks the one question that settles the most jobs, and shows the post’s own words', () => {
  const drive = unsure('licence', 'a driver’s licence', 'A valid G driver’s licence is required.'),
    year = unsure('year', 'third year', 'Open to third year students.');
  const f = facts({
    since: { top: 99, at: '2026-12-28T17:00:00.000Z' },
    jobs: [
      job(1, drive),
      job(2, drive),
      job(3, year),
      job(4, year),
      job(5, year),
      // Two unknowns: one answer wouldn't settle it, so it isn't counted.
      job(6, {
        verdict: {
          answer: 'check',
          reasons: [...drive.verdict!.reasons, ...unsure('grades', 'GPA', 'GPA').verdict!.reasons],
        },
      }),
    ],
  });
  const [t, ...rest] = things(f);

  assert.equal(t?.say.join(''), 'Two jobs ask for a driver’s licence. One answer clears that up.');
  assert.equal(t?.kind === 'question' && t.clears, 2);
  assert.deepEqual(t?.proof, {
    text: 'A valid G driver’s licence is required.',
    hit: 'driver’s licence',
    where: 'From Company 1’s post',
    own: false,
  });
  assert.deepEqual(rest, [], 'the year is already answered, so it is never asked again');
});
test('two weeks of silence gets a gentle line, thirteen days doesn’t', () => {
  assert.deepEqual(
    lines(facts({ applications: [app(1, { appliedOn: '2026-12-17' }), app(2, { appliedOn: '2026-12-18' })] })),
    ['No news from Company 1 since you applied 14 days ago. A short follow up is fine.'],
  );
});
test('someone who has said nothing is asked, and never told what they can take', () => {
  const [t, ...rest] = things(
    facts({ setup: NOTHING, hasProfile: false, jobs: [job(1, { verdict: null, deadline: '2027-01-02' })] }),
  );

  assert.equal(t?.kind, 'start');
  assert.deepEqual(rest, []);
});
test('every thread is tied to words that are really there, and ids never repeat', async () => {
  const when = fc.constantFrom(null, '2026-12-20', '2026-12-31', '2027-01-01', '2027-01-06', '2027-02-01');
  await fc.assert(
    fc.property(
      fc.array(fc.record({ nextOn: when, notes: fc.string(), nextStep: fc.string(), appliedOn: when }), {
        maxLength: 6,
      }),
      fc.array(fc.record({ deadline: when, quote: fc.string({ minLength: 1 }), can: fc.boolean() }), { maxLength: 8 }),
      (as, js) => {
        const all = things(
          facts({
            applications: as.map((a, i) => app(100 + i, a)),
            jobs: js.map((j, i) =>
              job(i + 1, { deadline: j.deadline, ...(!j.can && unsure('licence', 'a licence', j.quote)) }),
            ),
          }),
        );
        assert.equal(new Set(all.map((t) => t.id)).size, all.length);
        for (const { proof } of all) if (proof) assert.ok(proof.text.includes(proof.hit), JSON.stringify(proof));
      },
    ),
  );
});

test('a reload is the same visit, and the next day is a new one', () => {
  const at = (iso: string) => new Date(iso),
    one = visit(undefined, at('2026-12-28T12:00:00Z'), 40),
    again = visit(one.keep, at('2026-12-28T13:00:00Z'), 42),
    next = visit(again.keep, at('2026-12-31T12:00:00Z'), 50),
    reload = visit(next.keep, at('2026-12-31T12:01:00Z'), 50);

  assert.equal(one.since, null);
  assert.equal(again.since, null);
  assert.deepEqual(next.since, { top: 42, at: '2026-12-28T13:00:00.000Z' });
  assert.deepEqual(reload.since, next.since, 'new jobs are still new after a reload');
});
test('a broken or future visit cookie counts as a first visit', () => {
  for (const bad of ['', '~', 'x~y', '9.9~9', '~5.99999999999999', '<script>'])
    assert.equal(visit(bad, new Date('2026-12-31T12:00:00Z'), 1).since, null, bad);
});
test('the date in a sentence is found however it is written', () => {
  for (const [quote, hit] of [
    ['Application Deadline: January 7, 2027', 'January 7, 2027'],
    ['Apply by Jan. 7th', 'Jan. 7th'],
    ['Closes 7 January 2027 at noon', '7 January 2027'],
    ['Closes 2027-01-07', '2027-01-07'],
    ['Apply by next Thursday', 'Apply by next Thursday'],
    ['Posted January 17, closing soon', 'Posted January 17, closing soon'],
  ] as const)
    assert.equal(dateIn(quote, '2027-01-07'), hit);
});
test('a graduation month is offered only when the resume says one', () => {
  assert.equal(endOf('Sept 2025 to Apr 2029'), '2029-04');
  assert.equal(endOf('September 2025 - December 2028'), '2028-12');
  for (const no of ['2025 to 2029', 'Sept 2025 to present', '', 'May 2026, on leave'])
    assert.equal(endOf(no), null, no);
});
test('answers read back as words', () => {
  const all = questions(['Ontario', 'Remote'], ['Summer 2027']),
    a: Setup = { ...NOTHING, year: 6, licence: true, graduates: '2029-04', months: [4, 8] },
    say = (k: string) =>
      said(
        all.find((q) => q.key === k)!,
        a,
      );

  assert.deepEqual(['year', 'licence', 'graduates', 'months', 'coop'].map(say), [
    'Fifth or later',
    'Yes',
    'April 2029',
    '4 months, 8 months',
    null,
  ]);
});

const ev = (at: string, what: string, detail = '') => ({ at, what, detail });
test('the timeline shows the day they applied, even when they wrote it down later', () => {
  const a = app(1, {
    appliedOn: '2026-12-10',
    timeline: [ev('2026-12-20T15:00:00Z', 'saved'), ev('2026-12-20T15:01:00Z', 'applied', 'saved')],
  });

  assert.deepEqual(history(a), [{ what: 'applied', on: '2026-12-10' }]);
});
test('the timeline uses the students’ day, not London’s', () => {
  assert.deepEqual(
    history(app(1, { stage: 'saved', appliedOn: null, timeline: [ev('2026-12-21T03:30:00Z', 'saved')] })),
    [{ what: 'saved', on: '2026-12-20' }],
  );
});
test('an application from before timelines still has one', () => {
  assert.deepEqual(history(app(1)), [
    { what: 'saved', on: '2026-12-20' },
    { what: 'applied', on: '2026-12-28' },
  ]);
});
test('going straight from saved to interview still shows the day they applied', () => {
  const a = app(1, {
    stage: 'interview',
    timeline: [ev('2026-12-20T15:00:00Z', 'saved'), ev('2026-12-30T15:00:00Z', 'interview', 'saved')],
  });

  assert.deepEqual(
    history(a).map((s) => `${s.what} ${s.on}`),
    ['saved 2026-12-20', 'applied 2026-12-28', 'interview 2026-12-30'],
  );
});
test('what comes next is a date someone gave, or clearly only a suggestion', () => {
  const next = (more: Partial<Application>) => comesNext(app(1, more), TODAY);

  assert.deepEqual(next({ nextStep: 'Call', nextOn: '2026-12-30' }), {
    text: 'Call',
    on: '2026-12-30',
    late: true,
    sure: true,
  });
  assert.deepEqual(next({ stage: 'saved', deadline: '2027-01-07' }), {
    text: 'Apply by',
    on: '2027-01-07',
    late: false,
    sure: true,
  });
  assert.equal(next({ stage: 'saved', deadline: '2027-01-07', closed: true })?.text, 'The post has closed');
  assert.equal(next({ appliedOn: '2026-12-11' })?.text, 'Quiet for 20 days. A short follow up is fine');
  assert.equal(next({})?.sure, false);
  assert.equal(next({ stage: 'closed', nextStep: 'Call' }), null);
});
test('the timeline shows the day of the interview when they write it down later', () => {
  const had = (interviewOn: string) =>
    history(app(1, { stage: 'interview', appliedOn: '2026-11-01', interviewOn, timeline: [{ at: '2026-12-31T15:00:00Z', what: 'interview', detail: 'applied' }] })).map((s) => s.on); // prettier-ignore

  assert.deepEqual(had('2026-11-15'), ['2026-11-01', '2026-11-15']);
  assert.deepEqual(had('2027-01-15'), ['2026-11-01', '2026-12-31'], 'one that is still to come has not happened');
  assert.deepEqual(had('2026-10-15'), ['2026-11-01', '2026-12-31'], 'never before they applied');
});
test('45 days after an interview it is fair to ask, from the day after, and only while nothing is decided', () => {
  const at = (more: Partial<Application>) =>
      lines(facts({ applications: [app(1, { stage: 'interview', interviewOn: '2026-11-15', ...more })] })),
    asks = [
      'It’s been 46 days since your interview with Company 1. If you haven’t heard back, a polite question is fine.',
    ];

  assert.deepEqual(at({ replyBy: '2026-12-30' }), asks);
  assert.deepEqual(at({ replyBy: TODAY }), [], 'day 45 itself is still theirs');
  assert.deepEqual(at({ replyBy: null }), [], 'outside Ontario there is no date');
  assert.deepEqual(at({ replyBy: '2026-12-30', stage: 'offer' }), []);
  assert.deepEqual(at({ replyBy: '2026-12-30', stage: 'closed' }), []);
  assert.deepEqual(at({ replyBy: '2026-12-30', nextOn: '2027-01-20' }), [], 'they have a plan already');
});
