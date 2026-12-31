'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { limitsOf } from '../../server/parts.ts';
import { skillsAt } from '../../server/skills.ts';
import { api, take, type Job, type Me } from '../lib/api.ts';
import type { Link } from './Thread.tsx';
import { useSay } from './Providers.tsx';

export type Row = NonNullable<Job['rows']>[number];
export type Reason = NonNullable<Job['verdict']>['reasons'][number];
type Span = [at: number, end: number];

// ---------------------------------------------------------------- finding the exact words

const words = (t: string) => [...t.matchAll(/[\p{L}\p{N}+#]+/gu)].map((m) => ({ w: m[0].toLowerCase(), at: m.index }));
const DULL =
  /^(?:an?|the|and|or|of|in|to|for|with|at|on|by|is|are|be|you|your|any|other|related|field|degree|program|bsc|bachelors?|science|work|working|being|canada|\d+)$/;
/** The longest run of words two texts share, like "Computer Science". Small words alone never count. */
function shared(a: string, b: string): [Span, Span] | null {
  const x = words(a),
    y = words(b);
  let best: [Span, Span] | null = null,
    most = 0;
  for (let i = 0; i < x.length; i++)
    for (let j = 0; j < y.length; j++) {
      let n = 0;
      while (x[i + n] && y[j + n] && x[i + n]!.w === y[j + n]!.w) n++;
      let from = 0;
      while (n > from && DULL.test(x[i + from]!.w) && !/science/.test(x[i + from]!.w)) from++;
      while (n > from && DULL.test(x[i + n - 1]!.w) && !/science/.test(x[i + n - 1]!.w)) n--;
      const run = x.slice(i + from, i + n);
      if (!run.some((w) => !DULL.test(w.w))) continue;
      const size = run.reduce((t, w) => t + w.w.length, 0);
      if (size <= most) continue;
      const end = (l: typeof x, k: number) => l[k]!.at + l[k]!.w.length;
      most = size;
      best = [
        [x[i + from]!.at, end(x, i + n - 1)],
        [y[j + from]!.at, end(y, j + n - 1)],
      ];
    }
  return best;
}
const TERM = /(?:winter|spring|summer|fall|autumn)(?: (?:or|and|to) (?:winter|spring|summer|fall))?,? ?20\d\d/i,
  MONTH = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\.? 20\d\d/iu,
  MONTHS = /\d+(?:\s*(?:-|–|to|or|,|\/)\s*\d+)*\s*\+?[\s-]*months?/i,
  SCHOOL = /(?:currently )?(?:enrol\w+|pursuing|studying|completing)|(?:bachelor|undergrad|master)\S*|student|degree/i;
const hit = (re: RegExp, t: string): Span | null => {
  const m = re.exec(t);
  return m && [m.index, m.index + m[0].length];
};
/** Reading a sentence is slow enough to do only once. Pointing at a row draws the page again each time. */
const known = new Map<string, { kind: string; name: string; span: Span }[]>();
function limits(t: string) {
  let all = known.get(t);
  if (!all) {
    if (known.size > 800) known.clear();
    known.set(t, (all = limitsOf(t).map((l) => ({ kind: l.kind, name: l.name, span: [l.at, l.end] }))));
  }
  return all;
}
/**
 * Reads a job's sentences before it is opened, one at a time while nothing else is happening. The first use of each
 * rule takes about a tenth of a second, and a key press shouldn't be what waits for it.
 */
export function readAhead(job: Job) {
  const left = [...(job.rows ?? []).map((r) => r.text), ...(job.verdict?.reasons ?? []).map((r) => r.quote)],
    idle = (then: () => void) =>
      typeof requestIdleCallback === 'function' ? requestIdleCallback(then) : setTimeout(then, 50);
  const next = () => {
    const t = left.shift();
    if (t === undefined) return;
    limits(t);
    idle(next);
  };
  idle(next);
}
/** The words in a sentence that a reason is about. */
export function wordsOf(quote: string, r: Pick<Reason, 'kind' | 'name'>): Span {
  const all = limits(quote),
    found =
      all.find((l) => l.name === r.name) ??
      (r.kind === 'place' || r.kind === 'subject' || r.kind === 'dates' || r.kind === 'length'
        ? null
        : all.find((l) => l.kind === r.kind));
  if (r.kind === 'place')
    for (const n of r.name.replace(/^work in /, '').split(/,\s*| or /)) {
      const at = n.length > 2 ? quote.lastIndexOf(n) : -1;
      if (at >= 0) return [at, at + n.length];
    }
  return (
    found?.span ??
    (r.kind === 'length' ? hit(MONTHS, quote) : null) ??
    (r.kind === 'dates' ? (hit(TERM, quote) ?? hit(MONTH, quote)) : null) ??
    shared(quote, r.name)?.[0] ??
    (r.kind === 'subject' ? hit(SCHOOL, quote) : null) ?? [0, quote.length]
  );
}
const KIND: [RegExp, string[]][] = [
  [/^You finish/, ['dates', 'year', 'program']],
  [/^Year/, ['year', 'program', 'years']],
  [/citizen|resident|permit/i, ['status']],
  [/^Can work \d/, ['length']],
  [/^Can work in/, ['place']],
  [/^Works in/, ['language']],
  [/licence/, ['licence']],
  [/^Free in/, ['dates']],
  [/co-op/, ['program']],
];
export const FROM_SETUP = 'Your setup';
/** Where a line of proof touches the requirement: the words on their side, and the words on yours. */
function touch(text: string, proof: Row['proof'][number]): { theirs: Span[]; mine: Span[] } {
  const whole: Span[] = [[0, proof.text.length]];
  if (proof.for.length) {
    const look = (t: string) => {
      const spans = skillsAt(t, proof.for).map((s): Span => [s.at, s.end]),
        seen = proof.for.flatMap((f) => hit(new RegExp(f.replace(/[^\p{L}\p{N} ]/gu, '\\$&'), 'i'), t) ?? []);
      return spans.length ? spans : seen.length ? [seen as Span] : [];
    };
    const theirs = look(text),
      mine = look(proof.text);
    if (theirs.length) return { theirs, mine: mine.length ? mine : whole };
  }
  if (proof.where !== FROM_SETUP) {
    const both = shared(text, proof.text);
    if (both) return { theirs: [both[0]], mine: [both[1]] };
    return {
      theirs: [limits(text).find((l) => l.kind === 'level')?.span ?? hit(SCHOOL, text) ?? [0, text.length]],
      mine: [hit(/^[^,]+/, proof.text) ?? whole[0]!],
    };
  }
  const kinds = KIND.find(([re]) => re.test(proof.text))?.[1] ?? [],
    all = limits(text),
    span = kinds.flatMap((k) => all.filter((l) => l.kind === k))[0]?.span ?? hit(SCHOOL, text) ?? [0, text.length];
  return { theirs: [span as Span], mine: [hit(MONTH, proof.text) ?? whole[0]!] };
}

// ---------------------------------------------------------------- where everything goes on the page

export const slug = (r: Pick<Reason, 'kind' | 'name'>) => `${r.kind} ${r.name}`;
const flat = (t: string) => t.replace(/\s+/g, ' ').trim();
export type FactKey = 'place' | 'term' | 'length';
export interface Plan {
  /** Reasons the headline names: what fails, or else what to check. */
  reasons: Reason[];
  /** Reasons that only the job list gives, next to the fact they are about. */
  facts: { key: FactKey; reason: Reason }[];
  /** Sentences that aren't one of the requirements, each with every reason it holds. */
  own: { quote: string; reasons: Reason[] }[];
  rows: { row: Row; i: number; reasons: Reason[] }[];
  judge: Row[];
}
/** Puts each reason next to its words. `kept` are ones answered a moment ago, so they don't vanish while being read. */
export function plan(job: Job, kept: Reason[] = []): Plan {
  const v = job.verdict,
    reasons = v ? v.reasons.filter((r) => r.answer === (v.answer === 'cannot' ? 'no' : 'ask')) : [],
    all = [...reasons, ...kept.filter((k) => !reasons.some((r) => slug(r) === slug(k)))],
    rows = (job.rows ?? []).map((row, i) => ({ row, i, reasons: [] as Reason[] })),
    facts: Plan['facts'] = [],
    own: Plan['own'] = [];
  for (const r of all) {
    if (/^Listed (?:as|in) /.test(r.quote)) {
      facts.push({ key: r.kind === 'place' ? 'place' : r.kind === 'length' ? 'length' : 'term', reason: r });
      continue;
    }
    const q = flat(r.quote),
      at = rows.find(({ row }) => flat(row.text).includes(q)) ?? rows.find(({ row }) => q.includes(flat(row.text)));
    if (at) at.reasons.push(r);
    else {
      const same = own.find((o) => o.quote === r.quote);
      if (same) same.reasons.push(r);
      else own.push({ quote: r.quote, reasons: [r] });
    }
  }
  const shown = rows.filter((x) => x.row.state !== 'judge' || x.reasons.length);
  return {
    reasons,
    facts,
    own,
    rows: [...shown.filter((x) => x.reasons.length), ...shown.filter((x) => !x.reasons.length)],
    judge: rows.filter((x) => !shown.includes(x)).map((x) => x.row),
  };
}

// ---------------------------------------------------------------- words with a thread on them

interface Mark {
  id: string;
  spans: Span[];
  note?: string;
  ask?: boolean;
}
/** A sentence with some of its words tied to a note. The first one of each can be reached with the keyboard. */
export function Marked({ text, marks, stop }: { text: string; marks: Mark[]; stop: string | null }) {
  const cuts: { at: number; end: number; mark: Mark; first: boolean }[] = [];
  for (const mark of marks)
    mark.spans.forEach(([at, end]) => {
      if (end > at && !cuts.some((c) => at < c.end && end > c.at))
        cuts.push({ at, end, mark, first: !cuts.some((c) => c.mark === mark) });
    });
  cuts.sort((a, b) => a.at - b.at);
  const out: ReactNode[] = [];
  let from = 0;
  for (const { at, end, mark, first } of cuts) {
    out.push(text.slice(from, at));
    out.push(
      <span
        key={at}
        data-end={mark.id}
        data-lights={mark.id}
        className={mark.ask ? 'words ask' : 'words'}
        {...(first && {
          role: 'button',
          tabIndex: stop === mark.id ? 0 : -1,
          ...(mark.note && { 'aria-describedby': mark.note }),
        })}
      >
        {text.slice(at, end)}
      </span>,
    );
    from = end;
  }
  out.push(text.slice(from));
  return <>{out}</>;
}
const Plain = ({ text, spans, id }: { text: string; spans: Span[]; id: string }) => {
  const out: ReactNode[] = [];
  let from = 0;
  for (const [at, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (at < from) continue;
    out.push(
      text.slice(from, at),
      <span key={at} data-end={id}>
        {text.slice(at, end)}
      </span>,
    );
    from = end;
  }
  return (
    <>
      {out}
      {text.slice(from)}
    </>
  );
};
const SHAPE = {
  have: <circle cx="6" cy="6" r="5" fill="currentColor" stroke="none" />,
  partly: (
    <>
      <circle cx="6" cy="6" r="5" />
      <path d="M6 1a5 5 0 0 1 0 10z" fill="currentColor" stroke="none" />
    </>
  ),
  check: <circle cx="6" cy="6" r="5" strokeDasharray="2.2 2" />,
  none: <circle cx="6" cy="6" r="5" />,
  no: <path d="M2 2l8 8M10 2l-8 8" strokeWidth="1.8" />,
};
/** Full, half, dashed or empty circle, and a cross. Always next to words that say the same. */
export const Shape = ({ of }: { of: keyof typeof SHAPE }) => (
  <svg className="shape" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
    {SHAPE[of]}
  </svg>
);

// ---------------------------------------------------------------- one requirement and its note

/** The missing parts that adding a line could fix. Years, grades and dates aren't among them. */
const lacking = (r: Row) => r.missing.filter((m) => r.skills.includes(m));
const few = (names: string[], join: string) =>
  names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(join);
/** Leaves out half words, which would only confuse. */
const whole = (r: Row) =>
  r.check.filter((c) => {
    const at = r.text.indexOf(c);
    return at < 1 || !/[\p{L}\p{N}]/u.test(r.text[at - 1]!);
  });
/** The lines worth showing. With a question about the same sentence, what the setup said would only be in the way. */
const proofs = (r: Row, asked: boolean) => {
  const seen = r.proof.some((p) => p.where !== FROM_SETUP && /20\d\d/.test(p.text));
  return r.proof.filter((p) => p.where !== FROM_SETUP || !(asked || (seen && /^You finish/.test(p.text)))).slice(0, 2);
};
type Placed = Plan['rows'][number];
export const rowEnd = (i: number) => `row ${i}`;
export function rowLinks({ row, i, reasons }: Placed): Link[] {
  return proofs(row, reasons.length > 0).map((_, k) => ({
    from: rowEnd(i),
    to: `row ${i} proof ${k}`,
    state: 'solid',
  }));
}
/** Which words of the requirement the person's lines answer. */
export const rowMark = ({ row, i, reasons }: Placed): Mark => ({
  id: rowEnd(i),
  spans: proofs(row, reasons.length > 0).flatMap((p) => touch(row.text, p).theirs),
  note: `note-${i}`,
});
const drafts = new Map<string, string>();
/** The person's side of one requirement: their own lines, and what those lines show. */
export function RowNote({
  row: r,
  i,
  job,
  asked,
  before = [],
}: {
  row: Row;
  i: number;
  job: number;
  asked: boolean;
  /** The rows above this one, so the same gap isn't pointed out twice. */
  before?: Row[];
}) {
  const key = `${job} ${r.text}`,
    [adding, setAdding] = useState(() => !!drafts.get(key)),
    mine = proofs(r, asked),
    can = lacking(r).length > 0 && r.state !== 'have',
    check = whole(r),
    where = (p: Row['proof'][number]) => (p.where === FROM_SETUP ? 'You told us' : p.where);
  const have = can && !adding && (
    <button className="link" onClick={() => setAdding(true)}>
      I have this
    </button>
  );
  const again = r.state === 'none' && can && lacking(r).every((m) => before.some((b) => lacking(b).includes(m)));
  if (again && !adding) return null;
  if (r.state === 'judge' || (asked && !mine.length && r.state !== 'none')) return null;
  return (
    <>
      {mine.map((p, k) => (
        <div key={p.text} className="mine">
          <p className={p.where === FROM_SETUP ? 'said' : 'own'}>
            <Plain text={p.text} spans={touch(r.text, p).mine} id={`row ${i} proof ${k}`} />
          </p>
          {k < mine.length - 1 && <p className="state">{where(p)}</p>}
        </div>
      ))}
      {r.state === 'none' ? (
        <p className="state">
          <Shape of="none" />
          <span>
            Not on your resume{can ? `: ${few(lacking(r), r.any ? ' or ' : ', ')}` : ''}. {have}
          </span>
        </p>
      ) : asked && r.state !== 'have' ? (
        <p className="state">{mine.length > 0 && where(mine.at(-1)!)}</p>
      ) : (
        <p className={`state ${r.state}`}>
          <Shape of={r.state} />
          <span>
            <b>{r.state === 'have' ? 'You have it.' : r.state === 'partly' ? 'Partly.' : 'Check'}</b>{' '}
            {r.state === 'have'
              ? mine.length > 0 && where(mine.at(-1)!)
              : r.missing.length
                ? `Not on your resume: ${few(r.missing, r.any ? ' or ' : ', ')}. `
                : check.length > 0 && `${few(check, ', ')}. `}
            {have}
          </span>
        </p>
      )}
      {adding && <Add row={r} job={job} draft={key} close={() => setAdding(false)} />}
    </>
  );
}
function Add({ row, job, draft, close }: { row: Row; job: number; draft: string; close: () => void }) {
  const say = useSay(),
    client = useQueryClient(),
    [text, setText] = useState(() => drafts.get(draft) ?? ''),
    [entry, setEntry] = useState(''),
    mine = useQuery({ queryKey: ['profile'], queryFn: () => take(api.profile.$get()) }),
    p = mine.data?.profile;
  const done = () => {
    drafts.delete(draft);
    close();
  };
  const add = useMutation({
    mutationFn: () => take(api.profile.lines.$post({ json: { entry: entry || first, text, looking: lacking(row) } })),
    onSuccess: ({ counts }) => {
      say(
        counts.length
          ? `Added. ${counts.join(' and ')} now ${counts.length === 1 ? 'counts' : 'count'}`
          : `Added to your resume. It doesn’t name ${lacking(row).join(' or ')}, so this row stays the same`,
      );
      for (const k of [['job', job], ['jobs'], ['profile']]) void client.invalidateQueries({ queryKey: k });
      done();
    },
  });
  const places = [...(p?.projects ?? []), ...(p?.experience ?? [])],
    first = places[0]?.id ?? 'skills';
  return (
    <form
      className="add stack"
      onKeyDown={(e) => e.key === 'Escape' && close()}
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
    >
      <label className="field">
        What did you do with {lacking(row).join(' or ')}?
        <textarea
          className="own"
          required
          minLength={3}
          maxLength={400}
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            drafts.set(draft, e.target.value);
          }}
          placeholder="In your own words. Only what’s true."
        />
      </label>
      <label className="field">
        Where?
        <select value={entry || first} onChange={(e) => setEntry(e.target.value)}>
          {places.map((x) => (
            <option key={x.id} value={x.id}>
              {[x.title, x.org].filter(Boolean).join(', ')}
            </option>
          ))}
          <option value="skills">Just list it as a skill</option>
        </select>
      </label>
      {add.isError && (
        <p className="problem" role="alert">
          {add.error.message}
        </p>
      )}
      <div className="line">
        <button className="button main-action slim" disabled={add.isPending || !p}>
          Add to my resume
        </button>
        <button type="button" className="button plain slim" onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}
/** What only the person can judge, folded away. */
export function Judge({ rows, open }: { rows: Row[]; open: boolean }) {
  if (!rows.length) return null;
  return (
    <details className="judge" open={open}>
      <summary>{open ? 'Only you can judge these' : `${rows.length} more only you can judge`}</summary>
      <ul>
        {rows.map((r) => (
          <li key={r.text}>{r.text}</li>
        ))}
      </ul>
    </details>
  );
}
const YEARS = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth'];
/** The top of the margin: whose side this is, and how much of the post it answers. */
export function Side({ job, me, year }: { job: Job; me: Me; year: number | null }) {
  const { data } = useQuery({
      queryKey: ['profile'],
      queryFn: () => take(api.profile.$get()),
      enabled: !!me?.hasProfile,
    }),
    p = data?.profile,
    study = p?.education[0]?.degree.replace(/^.*? (?:of|in) /, ''),
    shown = (job.rows ?? []).filter((r) => r.state !== 'judge'),
    part = shown.filter((r) => r.state === 'partly').length;
  if (!me?.hasProfile)
    return (
      <div className="side">
        <b className="own">Your side</b>
        <p>Add your resume, and your own lines show up here, next to what they ask for.</p>
      </div>
    );
  return (
    <div className="side">
      <b className="own">{p?.contact.name || 'Your side'}</b>
      <p className="state">
        {year ? `${YEARS[year] ?? `${year}th`} year${study ? ', ' : ''}` : ''}
        {study}
      </p>
      {job.match ? (
        <p>
          You have {job.match.met} of the {job.match.of} {job.match.of === 1 ? 'thing' : 'things'} they name
          {part ? `, and part of ${part} more` : ''}.
        </p>
      ) : (
        job.detail === 'read' && <p>They don’t name anything a resume can show.</p>
      )}
    </div>
  );
}
