import { today as dayOf } from '../../server/days.ts';
import type { Application, JobCard, Setup } from './api.ts';
import { answered, said, type Key, type Question } from './questions.ts';
import { days, history, overdue, when } from './tracking.ts';
import { day } from './words.ts';

/** Where something comes from. `hit` is the part of `text` the thread is tied to. */
export interface Proof {
  text: string;
  hit: string;
  where: string;
  /** Their own words, not the post's. */
  own: boolean;
}
interface Base {
  id: string;
  /** A short sentence. The middle part is the claim, and the proof is about that. */
  say: [before: string, claim: string, after: string];
  proof: Proof | null;
}
export type Thing = Base &
  (
    | { kind: 'step' | 'quiet' | 'reply'; app: Application }
    | { kind: 'closing'; job: JobCard }
    | { kind: 'fresh'; jobs: JobCard[]; all: number }
    | { kind: 'question'; ask: Key; clears: number }
    | { kind: 'start' | 'resume' | 'check' }
  );
export interface Facts {
  /** The date where the students are. */
  today: string;
  applications: Application[];
  jobs: JobCard[];
  setup: Setup;
  questions: Question[];
  hasProfile: boolean;
  /** A resume was read and is waiting to be checked. */
  toCheck: boolean;
  /** The visit before this one, or null the first time. */
  since: Visit | null;
}
export interface Visit {
  /** The newest job there was then. Jobs are numbered as they arrive. */
  top: number;
  at: string;
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
export const count = (n: number): string => WORDS[n] ?? n.toLocaleString('en-CA');
const many = (n: number, one: string, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`;

/** Coming back within a few hours is still the same visit, so a reload doesn't make new jobs old. */
const SAME = 4 * 3_600_000;
/** Kept on the device as "top.time~top.time": the visit before this one, then this one. */
export function visit(kept: string | undefined, now: Date, top: number): { since: Visit | null; keep: string } {
  const read = (s: string | undefined): { top: number; at: number } | null => {
    const m = /^(\d{1,10})\.(\d{12,14})$/.exec(s ?? '');
    return m && Number(m[2]) <= now.getTime() ? { top: Number(m[1]), at: Number(m[2]) } : null;
  };
  const [a, b] = (kept ?? '').split('~'),
    last = read(b),
    since = last && now.getTime() - last.at < SAME ? read(a) : last,
    say = (v: { top: number; at: number } | null) => (v ? `${v.top}.${v.at}` : '');
  return {
    since: since && { top: since.top, at: new Date(since.at).toISOString() },
    keep: `${say(since)}~${say({ top: Math.max(top, last?.top ?? 0), at: now.getTime() })}`,
  };
}

/** The question a reason comes down to, when an answer in the setup could settle it. */
function questionFor(r: { kind: string; name: string }): Key | null {
  if (r.kind === 'year') return 'year';
  if (r.kind === 'licence') return 'licence';
  if (r.kind === 'language') return /\b(?:english|french)\b/i.test(r.name) ? 'languages' : null;
  if (r.kind === 'status') return 'status';
  if (r.kind === 'program') return /co-?op|internship program/i.test(r.name) ? 'coop' : null;
  if (r.kind === 'dates') return /^graduating/.test(r.name) ? 'graduates' : null;
  return null;
}
/** What to say for one job, for more, and the words in the post it is about. */
const SAY: Partial<Record<Key, [string, string, RegExp]>> = {
  year: ['asks for a certain year', 'ask for a certain year', /[\w-]+(?: (?:or|to|and) [\w-]+)? years?\b/i],
  licence: ['asks for a driver’s licence', 'ask for a driver’s licence', /(?:driver\S* )?licen[cs]e/i],
  languages: [
    'asks for a language',
    'ask for a language',
    /\b(?:english|french|bilingu\w+)(?: (?:and|or) (?:english|french))?/i,
  ],
  status: [
    'asks about your right to work',
    'ask about your right to work',
    /citizen\w*|permanent residen\w*|(?:legally )?(?:entitled|authori[sz]ed|eligible) to work|sponsor\w*|visas?|(?:work|study) permits?/i,
  ],
  coop: [
    'wants someone in a co-op program',
    'want someone in a co-op program',
    /(?:co-?op|internship)(?: \w+)? programs?|co-?op/i,
  ],
  graduates: [
    'cares when you graduate',
    'care when you graduate',
    /(?:expected )?graduat\w+(?: (?:date|in|after|by|between))*/i,
  ],
};
/** The one unanswered question that would settle the most jobs. Only jobs where nothing else is unknown count. */
function bestQuestion(f: Facts): Thing | null {
  const found = new Map<Key, { n: number; quote: string; company: string }>();
  for (const j of f.jobs) {
    if (j.verdict?.answer !== 'check' || !j.verdict.reasons.length) continue;
    const keys = new Set(j.verdict.reasons.map(questionFor));
    if (keys.size !== 1) continue;
    const [k] = keys;
    if (!k || answered(f.setup, k)) continue;
    const was = found.get(k);
    found.set(k, was ? { ...was, n: was.n + 1 } : { n: 1, quote: j.verdict.reasons[0]!.quote, company: j.company });
  }
  const [best] = [...found].sort((a, b) => b[1].n - a[1].n);
  if (!best) return null;
  const [ask, { n, quote, company }] = best;
  return {
    id: `question ${ask}`,
    kind: 'question',
    ask,
    clears: n,
    say: [`${many(n, 'job')} `, SAY[ask]![n === 1 ? 0 : 1], '. One answer clears that up.'],
    proof: { text: quote, hit: SAY[ask]![2].exec(quote)?.[0] ?? quote, where: postBy(company), own: false },
  };
}
const or = (list: string) => list.replace(/, (?=[^,]*$)/, ' or ');
/** What they told us that decides which jobs they can take. */
function told(f: Facts): Proof | null {
  const parts = (['year', 'terms', 'places'] as const).flatMap((k) => {
    const q = f.questions.find((x) => x.key === k),
      v = q && said(q, f.setup);
    return v ? [k === 'year' ? `${v} year` : k === 'terms' ? `free ${or(v)}` : `in ${or(v)}`] : [];
  });
  if (!parts.length) return null;
  const cap = (s: string) => s.replace(/^\p{L}/u, (c) => c.toUpperCase());
  return { text: cap(parts.join(', ')), hit: cap(parts[0]!), where: 'You told us', own: false };
}
export const postBy = (company: string) => `From ${company}’${/s$/i.test(company) ? '' : 's'} post`;
const closed = (a: Application) => a.stage === 'closed';
/** "Soon" is two weeks: enough time to write something good, and no reason to panic. */
const SOON = 14;

/**
 * Everything worth doing today, the most useful first. The screen shows the first three.
 * One of each kind comes before a second of any, except that dates which are due always come first.
 */
export function things(f: Facts): Thing[] {
  const { today } = f,
    mine = new Map(f.applications.map((a) => [a.jobId, a]));
  const steps = f.applications
    .flatMap((a) => (a.nextOn && !closed(a) && days(today, a.nextOn) <= 7 ? [{ a, n: days(today, a.nextOn) }] : []))
    .sort((x, y) => x.n - y.n)
    .map(({ a, n }): Thing & { n: number } => ({
      n,
      id: `step ${a.jobId}`,
      kind: 'step',
      app: a,
      say: [
        `${a.nextStep || 'Your next step'} for ${a.company} `,
        `${n < 0 ? 'was' : 'is'} ${when(n)}`,
        n < 0 ? '. Did it happen?' : '.',
      ],
      proof: {
        text: [`${a.nextStep || 'Next step'}, ${day(a.nextOn!, true)}`, a.notes.trim().split('\n')[0]]
          .filter(Boolean)
          .join('. '),
        hit: day(a.nextOn!, true),
        where: 'You wrote this',
        own: true,
      },
    }));
  const quiet = f.applications
    .flatMap((a) =>
      a.stage === 'applied' && a.appliedOn && !a.nextOn && days(a.appliedOn, today) >= 14
        ? [{ a, n: days(a.appliedOn, today) }]
        : [],
    )
    .sort((x, y) => y.n - x.n)
    .map(({ a, n }): Thing => {
      const on = day(history(a).find((s) => s.what === 'applied')?.on ?? a.appliedOn!, true);
      return {
        id: `quiet ${a.jobId}`,
        kind: 'quiet',
        app: a,
        say: [`No news from ${a.company} since `, `you applied ${n} days ago`, '. A short follow up is fine.'],
        proof: { text: `Applied ${on}`, hit: on, where: 'From your applications', own: false },
      };
    });
  // With a next date they have a plan already, and that date comes up on its own.
  const reply = f.applications
    .filter((a) => overdue(a, today) && !a.nextOn)
    .sort((x, y) => x.replyBy!.localeCompare(y.replyBy!))
    .map((a): Thing => {
      const on = day(a.interviewOn!, true);
      return {
        id: `reply ${a.jobId}`,
        kind: 'reply',
        app: a,
        say: ['It’s been ', `${days(a.interviewOn!, today)} days`, ` since your interview with ${a.company}. If you haven’t heard back, a polite question is fine.`], // prettier-ignore
        proof: { text: `Interview on ${on}`, hit: on, where: 'From your applications', own: false },
      };
    });
  const closing = f.jobs
    .flatMap((j) => {
      const n = j.deadline && !j.closed ? days(today, j.deadline) : -1,
        a = mine.get(j.id);
      return n >= 0 && n <= SOON && (!a || a.stage === 'saved') && (a || (j.verdict && j.verdict.answer !== 'cannot'))
        ? [{ j, n, saved: !!a }]
        : [];
    })
    // Something they saved comes before something they have never seen.
    .sort((x, y) => Number(y.saved) - Number(x.saved) || x.n - y.n || fits(y.j) - fits(x.j))
    .map(({ j, n, saved }): Thing => ({
      id: `closing ${j.id}`,
      kind: 'closing',
      job: j,
      say: [
        `${j.title} at ${j.company} `,
        `closes ${when(n)}`,
        saved
          ? '. You saved it, and you haven’t applied.'
          : j.verdict?.answer === 'can'
            ? '. You can take it.'
            : j.verdict?.reasons.length
              ? `. You fit so far, with ${many(j.verdict.reasons.length, 'thing').toLowerCase()} to check.`
              : '.',
      ],
      proof: null,
    }));
  const open = f.jobs.filter((j) => j.verdict?.answer === 'can' && !j.stage && !j.closed),
    jobs = f.since ? open.filter((j) => j.id > f.since!.top) : open,
    fresh: Thing[] = jobs.length
      ? [
          {
            id: 'fresh',
            kind: 'fresh',
            jobs: jobs.slice(0, 3),
            all: jobs.length,
            say: f.since
              ? [
                  `${many(jobs.length, 'new job')} `,
                  'you can take',
                  ` came in since ${day(dayOf(new Date(f.since.at)), true)}.`,
                ]
              : [
                  '',
                  'You can take',
                  ` ${many(jobs.length, 'open job').toLowerCase()}. ${jobs.length > 3 ? 'The newest three:' : ''}`.trimEnd(),
                ],
            proof: told(f),
          },
        ]
      : [];
  const ask = bestQuestion(f),
    nothing = !Object.keys(f.setup).some((k) => answered(f.setup, k as Key)),
    needs: Thing[] = [];
  if (f.toCheck)
    needs.push({
      id: 'check',
      kind: 'check',
      say: ['Your resume is read. Check the lines before Workterm uses them.', '', ''],
      proof: null,
    });
  if (nothing)
    needs.push({
      id: 'start',
      kind: 'start',
      say: ['Workterm doesn’t know which jobs you can take yet. A few quick questions fix that.', '', ''],
      proof: null,
    });
  if (ask) needs.push(ask);
  if (!f.hasProfile && !f.toCheck && !nothing)
    needs.push({
      id: 'resume',
      kind: 'resume',
      say: ['Add your resume to see your own lines next to what each job asks for.', '', ''],
      proof: null,
    });
  const due = steps.filter((s) => s.n <= 1),
    other = [...steps.filter((s) => s.n > 1), ...needs, ...reply, ...quiet],
    first = due.length ? due : other.splice(0, 1);
  return [...first, ...closing.slice(0, 1), ...fresh, ...other, ...closing.slice(1, 3)].map((t) => {
    const { n: _, ...rest } = t as Thing & { n?: number };
    return rest as Thing;
  });
}
/** What is true when nothing needs them. It only says what was really looked at. */
export const calm = (since: Visit | null): string =>
  `No date is due this week and nothing you can take closes in the next two weeks. ${
    since
      ? `No new job you can take came in since ${day(dayOf(new Date(since.at)), true)}.`
      : 'No open job is clearly one you can take yet.'
  }`;
const fits = (j: JobCard) => Number(j.verdict?.answer === 'can');

/** The words in a sentence that give the date, or the whole sentence when it is written some other way. */
export function dateIn(quote: string, iso: string): string {
  const d = Number(iso.slice(8)),
    long = new Date(`${iso}T12:00Z`).toLocaleDateString('en-CA', { month: 'long', timeZone: 'UTC' }),
    name = `${long.slice(0, 3)}[a-z]*\\.?`,
    y = `(?:,? ${iso.slice(0, 4)})?`;
  for (const p of [`${name} 0?${d}(?:st|nd|rd|th)?${y}`, `0?${d}(?:st|nd|rd|th)?(?: of)? ${name}${y}`, iso]) {
    const m = new RegExp(`\\b${p}\\b`, 'i').exec(quote);
    if (m) return m[0];
  }
  return quote;
}
