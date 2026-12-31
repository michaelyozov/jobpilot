'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronDown, Kanban, Rows3 } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { api, take, type Application, type Tracked } from '../lib/api.ts';
import { reminders, SORTS, sorted, STAGE, STAGES, type Sort, type StageName } from '../lib/tracking.ts';
import { day, place } from '../lib/words.ts';
import { Logo } from './Logo.tsx';
import { useSay } from './Providers.tsx';

type Change = Partial<Pick<Application, 'stage' | 'appliedOn' | 'nextStep' | 'nextOn' | 'notes' | 'seenCount'>>;
/** Changes show at once. If saving fails, they go back and say so. */
export function useTracking() {
  const client = useQueryClient(),
    say = useSay(),
    key = ['applications'],
    after = () => {
      for (const k of ['applications', 'job', 'jobs']) void client.invalidateQueries({ queryKey: [k] });
    };
  const change = useMutation({
    scope: { id: 'track' },
    mutationFn: ({ id, x }: { id: number; x: Change }) =>
      take(api.applications[':id'].$put({ param: { id: String(id) }, json: x })),
    onMutate: async ({ id, x }) => {
      await client.cancelQueries({ queryKey: key });
      const was = client.getQueryData<Tracked>(key);
      if (was)
        client.setQueryData<Tracked>(key, { ...was, all: was.all.map((a) => (a.jobId === id ? { ...a, ...x } : a)) });
      return { was };
    },
    onError: (e, _, was) => {
      if (was?.was) client.setQueryData(key, was.was);
      say(e.message);
    },
    onSettled: after,
  });
  const remove = useMutation({
    mutationFn: (id: number) => take(api.applications[':id'].$delete({ param: { id: String(id) } })),
    onError: (e) => say(e.message),
    onSettled: after,
  });
  return { change: (id: number, x: Change) => change.mutate({ id, x }), remove: remove.mutate, say };
}
function StagePick({ a, set }: { a: Application; set: (s: StageName) => void }) {
  return (
    <label className={`pick stage ${a.stage}`}>
      <span className="sr">
        Stage for {a.title} at {a.company}
      </span>
      <select value={a.stage} onChange={(e) => set(e.target.value as StageName)}>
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
export function Applications({ first }: { first: Tracked }) {
  const { data } = useQuery({
      queryKey: ['applications'],
      queryFn: () => take(api.applications.$get()),
      initialData: first,
    }),
    { change, remove, say } = useTracking(),
    [by, setBy] = useState<Sort>('applied'),
    [board, setBoard] = useState(false),
    [open, setOpen] = useState<number | null>(null),
    [over, setOver] = useState<StageName | null>(null);
  const move = (a: Application, stage: StageName) => {
    if (stage === a.stage) return;
    change(a.jobId, { stage });
    say(`Moved to ${STAGE[stage]}`, () => change(a.jobId, { stage: a.stage, appliedOn: a.appliedOn }));
  };
  const drop = (a: Application) => {
    remove(a.jobId);
    setOpen(null);
    say(`Took ${a.company} off your list`, () =>
      change(a.jobId, {
        stage: a.stage,
        appliedOn: a.appliedOn,
        nextStep: a.nextStep,
        nextOn: a.nextOn,
        notes: a.notes,
        seenCount: a.seenCount,
      }),
    );
  };
  if (!data.all.length)
    return (
      <div className="empty">
        <h2>Nothing here yet</h2>
        <p className="muted">
          Save a job, make a resume for it, or press I applied. It will show up here with its dates.
        </p>
        <Link className="button main-action" href="/jobs">
          Find a job
        </Link>
      </div>
    );
  const rows = sorted(data.all, by),
    due = reminders(data.all, data.today);
  return (
    <>
      {due.length > 0 && (
        <section className="due" aria-label="Coming up">
          <h2>
            <Bell size={17} aria-hidden />
            Coming up
          </h2>
          <ul>
            {due.map((r) => (
              <li key={r.id} className={r.late ? 'alert' : ''}>
                <button
                  className="link"
                  onClick={() => {
                    setBoard(false);
                    setOpen(r.id);
                  }}
                >
                  {r.text}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="line">
        <span className="muted">
          {data.all.filter((a) => a.appliedOn).length} applied, {data.all.filter((a) => a.stage === 'saved').length}{' '}
          saved
        </span>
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
      </div>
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
                  {STAGE[s]} <span className="muted">{here.length}</span>
                </h2>
                {here.map((a) => (
                  <div
                    key={a.jobId}
                    className="ticket"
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
                    {a.nextOn && (
                      <span className="small muted">
                        {a.nextStep || 'Next step'}, {day(a.nextOn)}
                      </span>
                    )}
                    <StagePick a={a} set={(x) => move(a, x)} />
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="table-box">
          <table className="track">
            <thead>
              <tr>
                <th>Job</th>
                <th>Stage</th>
                <th>Applied</th>
                <th>Next step</th>
                <th>
                  <span className="sr">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <Fragment key={a.jobId}>
                  <tr>
                    <td>
                      <div className="line nowrap">
                        <Logo src={a.logo} name={a.company} />
                        <Link href={`/jobs/${a.jobId}`}>
                          <b>{a.title}</b>
                          <span>
                            {a.company} · {place(a.locations)}
                            {a.closed && ' · Post is closed'}
                          </span>
                        </Link>
                      </div>
                    </td>
                    <td>
                      <StagePick a={a} set={(x) => move(a, x)} />
                    </td>
                    <td>{a.appliedOn ? day(a.appliedOn) : <span className="muted">Not yet</span>}</td>
                    <td>
                      {a.nextStep || a.nextOn ? (
                        <>
                          {a.nextStep || 'Next step'}
                          {a.nextOn && <span className="muted"> {day(a.nextOn)}</span>}
                        </>
                      ) : (
                        <span className="muted">None</span>
                      )}
                    </td>
                    <td>
                      <button
                        className="button slim plain"
                        aria-expanded={open === a.jobId}
                        aria-label={`Details for ${a.title} at ${a.company}`}
                        onClick={() => setOpen(open === a.jobId ? null : a.jobId)}
                      >
                        {open === a.jobId ? 'Close' : 'Details'}
                      </button>
                    </td>
                  </tr>
                  {open === a.jobId && (
                    <tr className="more">
                      <td colSpan={5}>
                        <Details
                          a={a}
                          save={(x) => {
                            change(a.jobId, x);
                            setOpen(null);
                            say('Saved');
                          }}
                          drop={() => drop(a)}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
function Details({ a, save, drop }: { a: Application; save: (x: Change) => void; drop: () => void }) {
  const [x, set] = useState({
      appliedOn: a.appliedOn ?? '',
      nextStep: a.nextStep,
      nextOn: a.nextOn ?? '',
      notes: a.notes,
      seen: a.seenCount === null ? '' : String(a.seenCount),
    }),
    put = (k: keyof typeof x) => (e: { target: { value: string } }) => set({ ...x, [k]: e.target.value });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          appliedOn: x.appliedOn || null,
          nextStep: x.nextStep.trim(),
          nextOn: x.nextOn || null,
          notes: x.notes,
          seenCount: x.seen === '' ? null : Number(x.seen),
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
        <Link className="button" href={`/write/${a.jobId}`}>
          {a.hasResume ? 'Open my resume' : 'Make a resume'}
        </Link>
        {a.hasLetter && (
          <Link className="button" href={`/write/${a.jobId}?letter=1`}>
            Open my letter
          </Link>
        )}
        <button type="button" className="button plain danger push" onClick={drop}>
          Take off my list
        </button>
      </div>
    </form>
  );
}
