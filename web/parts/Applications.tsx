'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Kanban, Rows3 } from 'lucide-react';
import Link from 'next/link';
import { memo, useEffect, useRef, useState } from 'react';
import { api, take, type Application, type Tracked } from '../lib/api.ts';
import {
  comesNext,
  days,
  history,
  later,
  overdue,
  reminders,
  SORTS,
  sorted,
  STAGE,
  STAGES,
  waiting,
  type Reminder,
  type Sort,
  type StageName,
} from '../lib/tracking.ts';
import { day, place } from '../lib/words.ts';
import { KeptPost } from './KeptPost.tsx';
import { Logo, tint } from './Logo.tsx';
import { useSay } from './Providers.tsx';
import { AskInterview, Reply, ReplyLine } from './Reply.tsx';

type Change = Partial<
  Pick<Application, 'stage' | 'appliedOn' | 'nextStep' | 'nextOn' | 'notes' | 'seenCount' | 'interviewOn'>
>;
/** The same line the engine will write, so the timeline doesn't wait for it. */
function moved(a: Application, x: Change, today: string): Application {
  const to = x.stage;
  // Whether the job is in Ontario is for the engine to say. A date it already gave moves along at once.
  if (x.interviewOn !== undefined)
    a = { ...a, replyBy: a.replyBy && x.interviewOn ? later(x.interviewOn, days(a.interviewOn!, a.replyBy)) : null };
  if (!to || to === a.stage) return { ...a, ...x };
  const last = a.timeline.at(-1),
    slip = last?.what === a.stage && last.detail === to && Date.now() - Date.parse(last.at) < 60_000;
  return {
    ...a,
    appliedOn: a.appliedOn ?? (to === 'saved' || to === 'closed' ? null : today),
    ...x,
    timeline: slip
      ? a.timeline.slice(0, -1)
      : [...a.timeline, { at: new Date().toISOString(), what: to, detail: a.stage }],
  };
}
/** Changes show at once. If saving fails, they go back and say so. Each one answers whether it was saved. */
export function useTracking() {
  const client = useQueryClient(),
    say = useSay(),
    key = ['applications'],
    after = () => {
      for (const k of ['applications', 'job', 'jobs']) void client.invalidateQueries({ queryKey: [k] });
    },
    ok = (saving: Promise<unknown>) =>
      saving.then(
        () => true,
        () => false,
      );
  const change = useMutation({
    scope: { id: 'track' },
    mutationFn: ({ id, x }: { id: number; x: Change }) =>
      take(api.applications[':id'].$put({ param: { id: String(id) }, json: x })),
    onMutate: async ({ id, x }) => {
      await client.cancelQueries({ queryKey: key });
      const was = client.getQueryData<Tracked>(key);
      if (was)
        client.setQueryData<Tracked>(key, {
          ...was,
          all: was.all.map((a) => (a.jobId === id ? moved(a, x, was.today) : a)),
        });
      return { was };
    },
    onError: (e, _, was) => {
      if (was?.was) client.setQueryData(key, was.was);
      say(e.message);
    },
    onSettled: after,
  });
  const remove = useMutation({
    scope: { id: 'track' },
    mutationFn: (id: number) => take(api.applications[':id'].$delete({ param: { id: String(id) } })),
    onMutate: async (id) => {
      await client.cancelQueries({ queryKey: key });
      const was = client.getQueryData<Tracked>(key);
      if (was) client.setQueryData<Tracked>(key, { ...was, all: was.all.filter((a) => a.jobId !== id) });
      return { was };
    },
    onError: (e, _, was) => {
      if (was?.was) client.setQueryData(key, was.was);
      say(e.message);
    },
    onSettled: after,
  });
  return {
    change: (id: number, x: Change) => ok(change.mutateAsync({ id, x })),
    remove: (id: number) => ok(remove.mutateAsync(id)),
    say,
  };
}
/** The keyboard goes back here when the question beside it is gone. */
const pickOf = (id: number) => document.querySelector<HTMLElement>(`[data-stage="${id}"]`);
function StagePick({ a, set }: { a: Application; set: (s: StageName) => void }) {
  return (
    <label className={`pick stage ${a.stage}`}>
      <span className="sr">
        Stage for {a.title} at {a.company}
      </span>
      <select data-stage={a.jobId} value={a.stage} onChange={(e) => set(e.target.value as StageName)}>
        {STAGES.map((s) => (
          <option key={s} value={s}>
            {STAGE[s]}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden />
    </label>
  );
}
/** What happened, then what comes next, in the company's color. */
function Timeline({ a, today }: { a: Application; today: string }) {
  const next = comesNext(a, today);
  return (
    <>
      <ol className="went" aria-label={`Timeline for ${a.title} at ${a.company}`}>
        {history(a).map((s, i) => (
          <li key={i}>
            <b>{STAGE[s.what]}</b>
            <span>{day(s.on)}</span>
          </li>
        ))}
        {next?.sure && (
          <li className={next.late ? 'next late' : 'next'}>
            <b>{next.text}</b>
            <span>{next.on ? `${day(next.on)}${next.late ? ', past' : ''}` : 'No date yet'}</span>
          </li>
        )}
      </ol>
      {next && !next.sure && <p className="small muted">{next.text}</p>}
    </>
  );
}
/** More than this at once is a list nobody reads. The rest are one press away. */
const FEW = 4;
const Due = ({ all, show }: { all: Reminder[]; show: (id: number) => void }) => (
  <ul>
    {all.map((r) => (
      <li key={r.id} className={r.late ? 'alert' : ''}>
        <button className="link" onClick={() => show(r.id)}>
          {r.text}
        </button>
      </li>
    ))}
  </ul>
);
export function Applications({ first, name }: { first: Tracked; name: string }) {
  const { data } = useQuery({
      queryKey: ['applications'],
      queryFn: () => take(api.applications.$get()),
      initialData: first,
    }),
    { change, remove, say } = useTracking(),
    [by, setBy] = useState<Sort>('applied'),
    [board, setBoard] = useState(false),
    [open, setOpen] = useState<number | null>(null),
    [post, setPost] = useState<Application | null>(null),
    [over, setOver] = useState<StageName | null>(null),
    // The question about an interview, by job, with the day in its box. Two moves in a row are two questions.
    [asking, setAsking] = useState<Record<number, Asking>>({}),
    [reply, setReply] = useState<number | null>(null),
    // What was typed and not saved, so closing the details or going to the board never loses it.
    drafts = useRef(new Map<number, Draft>()),
    letters = useRef(new Map<number, string>());
  const find = (id: number) => {
      setBoard(false);
      requestAnimationFrame(() =>
        document.getElementById(`job-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'auto' }),
      );
    },
    show = (id: number) => {
      setOpen(id);
      find(id);
    },
    showReply = (id: number) => {
      setReply(id);
      find(id);
    },
    ask = (id: number, q: Asking | null) => setAsking(({ [id]: _, ...rest }) => (q ? { ...rest, [id]: q } : rest));
  // Today links here with the job it means.
  useEffect(() => {
    const [, what, id] = /^#(job|reply)-(\d+)$/.exec(location.hash) ?? [];
    if (what === 'job') show(Number(id));
    else if (what) showReply(Number(id));
  }, []);
  const move = (a: Application, stage: StageName) => {
    if (stage === a.stage) return;
    const undo = () => {
      ask(a.jobId, null);
      pickOf(a.jobId)?.focus();
      void change(a.jobId, { stage: a.stage, appliedOn: a.appliedOn, interviewOn: a.interviewOn });
    };
    // The question comes with the move, and has its own undo, so no message lies on top of its buttons.
    ask(a.jobId, stage === 'interview' ? { on: a.interviewOn ?? data.today, undo } : null);
    void change(a.jobId, { stage }).then((ok) => {
      if (!ok) ask(a.jobId, null);
      else if (stage !== 'interview') say(`Moved to ${STAGE[stage]}`, undo);
    });
  };
  /** A screening call starts nothing, so there is nothing to save. */
  const answer = (a: Application, on: string | null) => {
    const was = asking[a.jobId];
    ask(a.jobId, null);
    pickOf(a.jobId)?.focus();
    if (on) void change(a.jobId, { interviewOn: on }).then((ok) => ok || ask(a.jobId, was ?? { on }));
  };
  const drop = (a: Application) => {
    setOpen(null);
    void remove(a.jobId).then(
      (ok) =>
        ok &&
        say(
          `Took ${a.company} off your list`,
          () =>
            void change(a.jobId, {
              stage: a.stage,
              appliedOn: a.appliedOn,
              nextStep: a.nextStep,
              nextOn: a.nextOn,
              notes: a.notes,
              seenCount: a.seenCount,
              interviewOn: a.interviewOn,
            }),
        ),
    );
  };
  // One steady object, so changing one application draws one row again and not four hundred.
  const latest = useRef({ move, drop, change, say, answer });
  latest.current = { move, drop, change, say, answer };
  const [act] = useState<Act>(() => ({
    move: (a, s) => latest.current.move(a, s),
    drop: (a) => latest.current.drop(a),
    open: (id) => setOpen((was) => (was === id ? null : id)),
    post: setPost,
    ask,
    answer: (a, on) => latest.current.answer(a, on),
    reply: (id) => setReply((was) => (was === id ? null : id)),
    showReply,
    save: async (a, x) => {
      setOpen(null);
      if (await latest.current.change(a.jobId, x)) {
        drafts.current.delete(a.jobId);
        latest.current.say('Saved');
      } else setOpen(a.jobId);
    },
  }));
  if (!data.all.length)
    return (
      <div className="leaf plain-leaf">
        <div className="leaf-row letter-top">
          <div>
            <h1>Nothing here yet</h1>
            <p className="big-words">
              Save a job or press “I applied”, and it shows up here. When you apply, Workterm keeps a copy of the post
              if it can, because posts often disappear before the interview.
            </p>
            <div className="line gap-top">
              <Link className="button main-action" href="/jobs">
                Find a job
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  const rows = sorted(data.all, by),
    due = reminders(data.all, data.today),
    n = (f: (a: Application) => unknown) => data.all.filter(f).length;
  return (
    <>
      <header className="track-top">
        <h1>Applications</h1>
        <p className="muted">
          {n((a) => a.appliedOn)} applied, {n((a) => a.stage === 'saved')} saved
        </p>
        <span className="push line">
          {!board && (
            <label className="pick">
              <span className="sr">Sort by</span>
              <select value={by} onChange={(e) => setBy(e.target.value as Sort)}>
                {Object.entries(SORTS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} aria-hidden />
            </label>
          )}
          <button
            className={board ? 'button slim' : 'button slim on'}
            aria-pressed={!board}
            onClick={() => setBoard(false)}
          >
            <Rows3 size={15} aria-hidden />
            List
          </button>
          <button
            className={board ? 'button slim on' : 'button slim'}
            aria-pressed={board}
            onClick={() => setBoard(true)}
          >
            <Kanban size={15} aria-hidden />
            Board
          </button>
        </span>
      </header>
      <div className={board ? 'tracked wide' : 'tracked'}>
        {due.length > 0 && (
          <section className="coming" aria-label="Coming up">
            <h2>Coming up</h2>
            <Due all={due.slice(0, FEW)} show={show} />
            {due.length > FEW && (
              <details>
                <summary>{due.length - FEW} more</summary>
                <Due all={due.slice(FEW)} show={show} />
              </details>
            )}
          </section>
        )}
        {board ? (
          <div className="board" tabIndex={0} role="region" aria-label="Board">
            {STAGES.map((s) => {
              const here = rows.filter((a) => a.stage === s);
              return (
                <section
                  key={s}
                  className={over === s ? 'over' : ''}
                  aria-label={STAGE[s]}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(s);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setOver(null);
                    const a = rows.find((x) => String(x.jobId) === e.dataTransfer.getData('text/plain'));
                    if (a) move(a, s);
                  }}
                >
                  <h2>
                    {STAGE[s]} <span className="muted num">{here.length}</span>
                  </h2>
                  {here.map((a) => (
                    <Ticket key={a.jobId} a={a} today={data.today} asking={asking[a.jobId]} act={act} />
                  ))}
                </section>
              );
            })}
          </div>
        ) : (
          <ul className="apps" aria-label="Applications">
            {rows.map((a) => (
              <Row
                key={a.jobId}
                a={a}
                today={data.today}
                open={open === a.jobId}
                asking={asking[a.jobId]}
                reply={reply === a.jobId}
                name={name}
                drafts={drafts.current}
                letters={letters.current}
                act={act}
              />
            ))}
          </ul>
        )}
      </div>
      {post && <KeptPost a={post} close={() => setPost(null)} />}
    </>
  );
}
interface Asking {
  /** The day in its box. */
  on: string;
  /** Takes the move back, when a move asked it. */
  undo?: () => void;
}
interface Act {
  move: (a: Application, s: StageName) => void;
  drop: (a: Application) => void;
  open: (id: number) => void;
  post: (a: Application) => void;
  ask: (id: number, q: Asking | null) => void;
  answer: (a: Application, on: string | null) => void;
  reply: (id: number) => void;
  showReply: (id: number) => void;
  save: (a: Application, x: Change) => void;
}
const Row = memo(function Row({
  a,
  today,
  open,
  asking,
  reply,
  name,
  drafts,
  letters,
  act,
}: {
  a: Application;
  today: string;
  open: boolean;
  /** The question about their interview, while it waits for an answer. */
  asking: Asking | undefined;
  reply: boolean;
  name: string;
  drafts: Map<number, Draft>;
  letters: Map<number, string>;
  act: Act;
}) {
  const t = tint(a.hue);
  return (
    <li id={`job-${a.jobId}`} style={t.style} className={`app ${t.className ?? ''} ${a.stage}`}>
      <div className="app-job">
        <Logo src={a.logo} name={a.company} size={44} />
        <Link href={`/jobs/${a.jobId}`}>
          <b>{a.title}</b>
          <span>
            {a.company}, {place(a.locations)}
          </span>
        </Link>
      </div>
      <div className="app-went">
        <Timeline a={a} today={today} />
        {waiting(a) && <ReplyLine a={a} today={today} open={reply} toggle={() => act.reply(a.jobId)} />}
        <p className="app-links">
          {a.stage === 'interview' && !a.interviewOn && asking === undefined && (
            <button className="link" onClick={() => act.ask(a.jobId, { on: today })}>
              Add the interview day
            </button>
          )}
          {a.hasPost && (
            <button className="link" onClick={() => act.post(a)}>
              The post you applied to
            </button>
          )}
          {(a.hasResume || a.stage === 'saved') && (
            <Link href={`/write/${a.jobId}`}>{a.hasResume ? 'My resume' : 'Make a resume'}</Link>
          )}
          {a.hasLetter && <Link href={`/write/${a.jobId}?letter=1`}>My letter</Link>}
          {a.closed && <span className="muted">The post is closed</span>}
        </p>
      </div>
      <div className="app-act">
        <StagePick a={a} set={(x) => act.move(a, x)} />
        <button
          className="button slim plain"
          aria-expanded={open}
          aria-label={`Details for ${a.title} at ${a.company}`}
          onClick={() => act.open(a.jobId)}
        >
          {open ? 'Close' : 'Details'}
        </button>
      </div>
      {asking !== undefined && (
        <AskInterview
          {...asking}
          undo={asking.undo}
          set={(on) => act.ask(a.jobId, { ...asking, on })}
          answer={(on) => act.answer(a, on)}
        />
      )}
      {reply && waiting(a) && a.replyBy && <Reply a={a} today={today} name={name} letters={letters} />}
      {open && <Details a={a} drafts={drafts} save={(x) => act.save(a, x)} drop={() => act.drop(a)} />}
    </li>
  );
});
function Ticket({ a, today, asking, act }: { a: Application; today: string; asking: Asking | undefined; act: Act }) {
  const t = tint(a.hue),
    next = comesNext(a, today),
    last = history(a).at(-1)!;
  return (
    <div
      className={`ticket ${t.className ?? ''}`}
      style={t.style}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', String(a.jobId))}
    >
      <div className="line nowrap">
        <Logo src={a.logo} name={a.company} size={28} />
        <Link href={`/jobs/${a.jobId}`}>
          <b>{a.title}</b>
          <span>{a.company}</span>
        </Link>
      </div>
      <p className={next?.late ? 'small alert' : 'small'}>
        {next?.sure
          ? `${next.text}${next.on ? `, ${day(next.on)}${next.late ? ', past' : ''}` : ''}`
          : `${STAGE[last.what]} ${day(last.on)}`}
      </p>
      {a.hasPost && (
        <button className="link small" onClick={() => act.post(a)}>
          The post you applied to
        </button>
      )}
      {overdue(a, today) && (
        <button className="link small" onClick={() => act.showReply(a.jobId)}>
          Over 45 days since your interview
        </button>
      )}
      <StagePick a={a} set={(x) => act.move(a, x)} />
      {asking !== undefined && (
        <AskInterview
          {...asking}
          undo={asking.undo}
          set={(on) => act.ask(a.jobId, { ...asking, on })}
          answer={(on) => act.answer(a, on)}
        />
      )}
    </div>
  );
}
interface Draft {
  appliedOn: string;
  nextStep: string;
  nextOn: string;
  notes: string;
  seen: string;
  /** Left out until they touch it, because the question in the row can set it while this is open. */
  interviewOn?: string;
}
function Details({
  a,
  drafts,
  save,
  drop,
}: {
  a: Application;
  drafts: Map<number, Draft>;
  save: (x: Change) => void;
  drop: () => void;
}) {
  const [x, set] = useState<Draft>(
      () =>
        drafts.get(a.jobId) ?? {
          appliedOn: a.appliedOn ?? '',
          nextStep: a.nextStep,
          nextOn: a.nextOn ?? '',
          notes: a.notes,
          seen: a.seenCount === null ? '' : String(a.seenCount),
        },
    ),
    put = (k: keyof Draft) => (e: { target: { value: string } }) => {
      const n = { ...x, [k]: e.target.value };
      drafts.set(a.jobId, n);
      set(n);
    };
  return (
    <form
      className="app-more stack"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          appliedOn: x.appliedOn || null,
          nextStep: x.nextStep.trim(),
          nextOn: x.nextOn || null,
          notes: x.notes,
          seenCount: x.seen === '' ? null : Number(x.seen),
          ...(x.interviewOn !== undefined && { interviewOn: x.interviewOn || null }),
        });
      }}
    >
      <div className="fields">
        <label className="field">
          Next step
          <input value={x.nextStep} maxLength={200} placeholder="Phone interview" onChange={put('nextStep')} />
        </label>
        <label className="field">
          When
          <input type="date" value={x.nextOn} onChange={put('nextOn')} />
        </label>
        <label className="field">
          Date applied
          <input type="date" value={x.appliedOn} onChange={put('appliedOn')} />
        </label>
        <label className="field">
          Last interview, not a screening call
          <input type="date" value={x.interviewOn ?? a.interviewOn ?? ''} onChange={put('interviewOn')} />
        </label>
        <label className="field">
          Applicants, if you saw a number
          <input type="number" min={0} max={1000000} value={x.seen} onChange={put('seen')} />
        </label>
      </div>
      <label className="field">
        Notes
        <textarea
          value={x.notes}
          maxLength={5000}
          placeholder="Who you talked to, what they asked"
          onChange={put('notes')}
        />
      </label>
      <div className="line">
        <button className="button main-action">Save</button>
        <button type="button" className="button plain danger push" onClick={drop}>
          Take off my list
        </button>
      </div>
    </form>
  );
}
