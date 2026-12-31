'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { api, take, type Job, type JobCard, type Me, type Setup } from '../lib/api.ts';
import { nextTerms } from '../lib/words.ts';
import { Shape, slug, type Reason } from './Match.tsx';
import { useSay } from './Providers.tsx';

type Change = Partial<Setup>;
/** A question the setup can hold the answer to. */
export interface Question {
  ask: string;
  /** Pick one, and it saves. */
  one?: [say: string, change: Change][];
  /** Pick any, then save. */
  many?: {
    field: 'terms' | 'months' | 'languages';
    options: (string | number)[];
    label: (x: string | number) => string;
  };
  month?: true;
  note?: string;
}
const YEARS = ['First', 'Second', 'Third', 'Fourth', 'Fifth or later'];
const FINISH: Question = { ask: 'When do you graduate?', month: true };
/** The question that would settle this, or null when the setup has nothing for it. Nothing is ever filled in for them. */
export function questionFor(r: Reason, me: Setup): Question | null {
  const months = (options: number[], ask: string): Question => ({
    ask,
    many: { field: 'months', options, label: (n) => `${n} months` },
  });
  switch (r.kind) {
    case 'licence':
      return me.licence === null && /licen[cs]e/.test(r.name)
        ? { ask: 'Can you drive on your own?', one: [['Yes', { licence: true }], ['No', { licence: false }]] } // prettier-ignore
        : null;
    case 'program':
      if (me.coop === null && /co-op|internship program/.test(r.name))
        return { ask: 'Are you in a co-op program at your school?', one: [['Yes', { coop: true }], ['No', { coop: false }]] }; // prettier-ignore
      return !me.graduates && /going back to school/.test(r.name) ? FINISH : null;
    case 'year':
      if (/final|second last/.test(r.name)) return me.graduates ? null : FINISH;
      return me.year === null
        ? { ask: 'What year are you in?', one: YEARS.map((y, i) => [y, { year: i + 1 }] as [string, Change]) }
        : null;
    case 'dates':
      if (/^graduating|finished degree/.test(r.name)) return me.graduates ? null : FINISH;
      return me.terms.length
        ? null
        : { ask: 'Which terms are you free?', many: { field: 'terms', options: nextTerms(new Date()), label: String } };
    case 'length': {
      if (!me.months.length) return months([4, 8, 12, 16], 'How long can you work?');
      const n = (r.name.match(/\d+/g) ?? []).map(Number).filter((x) => x > 0 && x <= 24 && !me.months.includes(x));
      return !n.length
        ? null
        : n.length > 1
          ? months(n, 'Which of these could you work?')
          : { ask: `Can you work ${n[0]} months?`, one: [['Yes, I can', { months: [...me.months, n[0]!] }]] };
    }
    case 'language':
      return me.languages.length
        ? null
        : {
            ask: 'Which can you work in?',
            many: {
              field: 'languages',
              options: [...new Set(['English', 'French', ...(r.name.match(/\b[A-Z]\p{L}+/gu) ?? [])])],
              label: String,
            },
          };
    case 'status':
      return me.status
        ? null
        : {
            ask: 'Which fits you?',
            one: [
              ['Citizen', { status: 'citizen' }],
              ['Permanent resident', { status: 'resident' }],
              ['Study or work permit', { status: 'permit' }],
              ['Something else', { status: 'other' }],
            ],
            note: 'Only you see this.',
          };
    default:
      return null;
  }
}
const list = (all: (string | number)[], join = 'or') =>
  all.length < 2 ? String(all[0] ?? '') : `${all.slice(0, -1).join(', ')} ${join} ${all.at(-1)}`;
const month = (m: string) => new Date(`${m}-15T12:00`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
/** What they said in the setup about this, in one line. Null when they said nothing. */
export function saidAbout(r: Reason, me: Setup): string | null {
  const finish = me.graduates && `You finish in ${month(me.graduates)}`;
  switch (r.kind) {
    case 'licence':
      return me.licence === null || !/licen[cs]e/.test(r.name) ? null : me.licence ? 'You can drive on your own' : 'You don’t have a licence'; // prettier-ignore
    case 'program':
      return /co-op|internship program/.test(r.name) && me.coop !== null
        ? `You’re ${me.coop ? '' : 'not '}in a co-op program`
        : finish || null;
    case 'year':
      return /final|second last/.test(r.name) && finish
        ? finish
        : me.year
          ? `You’re in ${(YEARS[me.year - 1] ?? 'Fifth or later').toLowerCase()} year`
          : null;
    case 'dates':
      return /^graduating|finished degree/.test(r.name)
        ? finish || null
        : me.terms.length
          ? `You’re free in ${list(me.terms)}`
          : null;
    case 'length':
      return me.months.length ? `You can work ${list(me.months)} months` : null;
    case 'place':
      return me.places.length ? `You can work in ${me.places.length > 3 ? `${me.places.slice(0, 2).join(', ')} and ${me.places.length - 2} more areas` : list(me.places)}` : null; // prettier-ignore
    case 'language':
      return me.languages.length ? `You work in ${list(me.languages, 'and')}` : null;
    case 'status':
      return me.status
        ? { citizen: 'You’re a citizen', resident: 'You’re a permanent resident', permit: 'You’re on a permit', other: 'You said something else fits' }[me.status] // prettier-ignore
        : null;
    default:
      return null;
  }
}
/** Saves one answer: reads the setup first, and changes only that field. */
export function useAnswer() {
  const client = useQueryClient(),
    say = useSay();
  const save = useMutation({
    scope: { id: 'setup' },
    mutationFn: async (change: Change) => {
      const { setup } = await take(api.setup.$get()),
        was = Object.fromEntries(Object.keys(change).map((k) => [k, setup[k as keyof Setup]])) as Change,
        saved = await take(api.setup.$put({ json: { ...setup, ...change } }));
      client.setQueryData(['setup'], saved);
      return was;
    },
    onSuccess: () => {
      for (const k of ['job', 'jobs', 'me']) void client.invalidateQueries({ queryKey: [k] });
    },
  });
  return { save: save.mutateAsync, say };
}
export interface Told {
  reason: Reason;
  said: string;
  /** What the setup had before. Null while saving. */
  was: Change | null;
}
/** One reason in the margin: what they said, or the question that would settle it, right there. */
export function ReasonNote({
  reason: r,
  job,
  me,
  told,
  answer,
  again,
}: {
  reason: Reason;
  job: number;
  me: Setup | null;
  told: Told | undefined;
  answer: (r: Reason, change: Change, said: string) => void;
  again: (r: Reason) => void;
}) {
  const id = `note ${slug(r)}`;
  if (told)
    return (
      <div className="mine">
        <p className="said">
          <span data-end={id}>{told.said}</span>
        </p>
        <p className={r.answer === 'no' ? 'state no' : 'state have'}>
          <Shape of={r.answer === 'no' ? 'no' : 'have'} />
          <span>
            <b>{r.answer === 'no' ? 'Doesn’t fit.' : told.was ? 'Saved.' : 'Saving'}</b>{' '}
            {told.was && (
              <button className="link" onClick={() => again(r)}>
                Change
              </button>
            )}
          </span>
        </p>
      </div>
    );
  if (!me) return <p className="said wait-line">&nbsp;</p>;
  const said = saidAbout(r, me);
  if (r.answer === 'no')
    return (
      <div className="mine">
        <p className="said">
          <span data-end={id}>{said ?? 'You told us this doesn’t fit'}</span>
        </p>
        <p className="state no">
          <Shape of="no" />
          <span>
            <b>Doesn’t fit.</b> <a href={`/setup?next=/jobs/${job}`}>Change</a>
          </span>
        </p>
      </div>
    );
  const q = questionFor(r, me);
  if (q) return <Ask q={q} me={me} id={id} answer={(change, say) => answer(r, change, say)} />;
  return (
    <div className="mine">
      <p className="said">
        <span data-end={id}>{said ?? 'Only you can check this one'}</span>
      </p>
      {said && (
        <p className="state check">
          <Shape of="check" />
          <span>The post isn’t clear. Check it yourself.</span>
        </p>
      )}
    </div>
  );
}
function Ask({ q, me, id, answer }: { q: Question; me: Setup; id: string; answer: (c: Change, said: string) => void }) {
  const [picked, setPicked] = useState<(string | number)[]>([]),
    [when, setWhen] = useState(''),
    many = q.many;
  return (
    <fieldset className="ask-me">
      <legend>
        <span data-end={id}>{q.ask}</span>
      </legend>
      <div className="line">
        {q.one?.map(([say, change]) => (
          <button key={say} type="button" className="button slim" onClick={() => answer(change, sayIt(q, say, change))}>
            {say}
          </button>
        ))}
        {many?.options.map((x) => (
          <button
            key={x}
            type="button"
            className={picked.includes(x) ? 'button slim on' : 'button slim'}
            aria-pressed={picked.includes(x)}
            onClick={() => setPicked(picked.includes(x) ? picked.filter((y) => y !== x) : [...picked, x])}
          >
            {many.label(x)}
          </button>
        ))}
        {q.month && (
          <input
            type="month"
            min="2025-01"
            max="2040-12"
            aria-label={q.ask}
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        )}
        {(many || q.month) && (
          <button
            type="button"
            className="button slim main-action"
            disabled={many ? !picked.length : !/^20\d\d-\d\d$/.test(when)}
            onClick={() => {
              const change = many
                ? ({ [many.field]: [...(many.field === 'months' ? me.months : []), ...picked] } as Change)
                : { graduates: when };
              answer(change, sayIt(q, '', change));
            }}
          >
            Save answer
          </button>
        )}
      </div>
      {q.note && <p className="state">{q.note}</p>}
    </fieldset>
  );
}
function sayIt(q: Question, say: string, c: Change): string {
  if (c.graduates) return `You finish in ${month(c.graduates)}`;
  if (c.terms) return `You’re free in ${list(c.terms)}`;
  if (c.months) return `You can work ${list(c.months)} months`;
  if (c.languages) return `You work in ${list(c.languages, 'and')}`;
  if (c.licence !== undefined) return c.licence ? 'You can drive on your own' : 'You can’t drive on your own';
  if (c.coop !== undefined) return c.coop ? 'You’re in a co-op program' : 'You’re not in a co-op program';
  if (c.year) return `You’re in ${say.toLowerCase()} year`;
  return `You said: ${say}`;
}

// ---------------------------------------------------------------- the headline

const COUNT = ['', 'One thing', 'Two things', 'Three things', 'Four things', 'Five things', 'Six things'];
const curly = (t: string) => t.replace(/'/g, '’');
/** A reason as it reads inside "You can’t take this one: …". */
function clause(r: Reason): [before: string, name: string] {
  const n = curly(r.name).replace(/^work in /, '');
  if (r.kind === 'length') return ['it’s ', n];
  if (r.kind === 'place') return ['it’s in ', n];
  if (r.kind === 'dates' && /^(?:Winter|Spring|Summer|Fall|Autumn)\b/.test(n)) return ['it’s for ', n];
  if (/^graduating/.test(n)) return ['it’s for people ', n];
  return ['it needs ', n];
}
const topic = (r: Reason) =>
  (r.kind === 'place'
    ? r.name === 'Canada'
      ? 'where in '
      : 'working in '
    : r.kind === 'length'
      ? 'the length, '
      : r.kind === 'dates' && /\d{4}$/.test(r.name) && !/^grad/.test(r.name)
        ? 'the dates, '
        : '') + curly(r.name).replace(/^work in /, '');
/** The line above the job that answers "can I take this one?". Every reason leads to its sentence. */
export function Headline({ job, me, go }: { job: Job | JobCard; me: Me; go: (end: string) => void }) {
  const v = job.verdict,
    full = 'detail' in job ? job : null,
    link = (r: Reason, say: string) => (
      <button className="why" onClick={() => go(slug(r))}>
        {say}
      </button>
    ),
    joined = (parts: [string, Reason, string][], more: number) =>
      parts.map(([before, r, say], i) => (
        <Fragment key={slug(r)}>
          {i > 0 && (i === parts.length - 1 && !more ? ' and ' : ', ')}
          {before}
          {link(r, say)}
        </Fragment>
      ));
  let tone = 'open',
    body;
  if (job.closed) {
    tone = 'cannot';
    body = <b>This job is closed.</b>;
  } else if (!v)
    body = (
      <>
        <b>Can you take this one?</b> {me ? 'Answer a few questions to find out.' : 'Sign in to find out.'}
      </>
    );
  else if (v.answer === 'cannot') {
    tone = 'cannot';
    const no = v.reasons.filter((r) => r.answer === 'no'),
      shown = no.slice(0, 3);
    let last = '';
    body = (
      <>
        <b>You can’t take this one:</b>{' '}
        {joined(
          shown.map((r) => {
            const [before, name] = clause(r),
              same = before === last;
            last = before;
            return [same ? '' : before, r, name];
          }),
          no.length - shown.length,
        )}
        {no.length > 3 && ` and ${no.length - 3} more`}
      </>
    );
  } else if (full && full.detail !== 'read')
    body = (
      <>
        <b>Read the post first.</b> {full.detail === 'waiting' ? 'Workterm hasn’t yet.' : 'Workterm couldn’t.'}
      </>
    );
  else if (v.answer === 'check') {
    tone = 'check';
    const ask = v.reasons.filter((r) => r.answer === 'ask'),
      shown = ask.slice(0, 3);
    body = ask.length ? (
      <>
        <b>{COUNT[ask.length] ?? `${ask.length} things`} to check:</b>{' '}
        {joined(
          shown.map((r) => ['', r, topic(r)]),
          ask.length - shown.length,
        )}
        {ask.length > 3 && ` and ${ask.length - 3} more`}
      </>
    ) : (
      <b>Read the post first.</b>
    );
  } else {
    tone = 'can';
    body = (
      <>
        <b>You can apply.</b> Nothing in the post rules you out.
      </>
    );
  }
  return (
    <section className={`verdict ${tone}`} aria-label="Can I take this job?" aria-live="polite">
      <p>{body}</p>
    </section>
  );
}
/** The same answer in two words, for the list. */
export function short(j: JobCard): [say: string, tone: string] | null {
  if (!j.verdict) return null;
  const ask = j.verdict.reasons.filter((r) => r.answer === 'ask').length;
  return j.verdict.answer === 'can'
    ? ['Can apply', 'can']
    : j.verdict.answer === 'cannot'
      ? ['Can’t take', 'cannot']
      : ask
        ? [`${ask} to check`, 'check']
        : ['Not read', 'open'];
}
