'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleDashed, CircleDot, CircleHelp } from 'lucide-react';
import { useState } from 'react';
import { api, take, type Job } from '../lib/api.ts';
import { useSay } from './Providers.tsx';

type Row = NonNullable<Job['rows']>[number];
const SAY = { have: 'You have it', check: 'Check this', partly: 'Partly', none: 'Not shown' } as const,
  ICON = { have: CircleCheck, check: CircleHelp, partly: CircleDot, none: CircleDashed } as const;
/** The missing parts that adding a line could fix. Years, grades and dates aren't among them. */
const lacking = (r: Row) => r.missing.filter((m) => r.skills.includes(m));
/** What the post asks for next to the person's own lines. */
export function Match({ job }: { job: Job }) {
  const [adding, setAdding] = useState<string | null>(null),
    rows = job.rows;
  if (!rows) return null;
  const shown = rows.filter((r): r is Row & { state: keyof typeof SAY } => r.state !== 'judge'),
    judge = rows.filter((r) => r.state === 'judge');
  if (!rows.length)
    return (
      <section>
        <h2 className="gap-below">Your match</h2>
        <p className="note">
          {job.detail === 'read'
            ? 'This post doesn’t list requirements Workterm can compare. Read it below.'
            : 'There’s nothing to compare until the post can be read.'}
        </p>
      </section>
    );
  return (
    <section aria-label="Your match">
      <div className="section-head">
        <h2>Your match</h2>
        {job.match && (
          <span className="muted">
            You have {job.match.met} of the {job.match.of} {job.match.of === 1 ? 'thing' : 'things'} a resume can show
          </span>
        )}
      </div>
      <ul className="needs">
        {shown.map((r) => {
          const Icon = ICON[r.state];
          return (
            <li key={r.text} className={r.state}>
              <Icon size={18} aria-hidden />
              <span>
                <span className="long">{r.text}</span>
                {!r.must && <small className="muted">Nice to have</small>}
              </span>
              <span>
                <span className="state">{SAY[r.state]}</span>
                {r.proof.map((p) => (
                  <span key={p.text}>
                    <q>{p.text}</q>
                    <small>{p.where}</small>
                  </span>
                ))}
                {r.missing.length > 0 && (
                  <span className="small muted block">
                    {r.state === 'partly' ? 'Missing: ' : 'Nothing on your resume shows '}
                    {r.missing.join(r.any ? ' or ' : ', ')}
                  </span>
                )}
                {r.check.length > 0 && (
                  <span className="small muted block">Not on your resume, so check: {r.check.join(', ')}</span>
                )}
                {lacking(r).length > 0 && r.state !== 'have' && adding !== r.text && (
                  <button className="link small" onClick={() => setAdding(r.text)}>
                    I have this
                  </button>
                )}
              </span>
              {adding === r.text && <Add row={r} job={job.id} close={() => setAdding(null)} />}
            </li>
          );
        })}
      </ul>
      {judge.length > 0 && (
        <details className="judge">
          <summary>{judge.length} more only you can judge</summary>
          <ul>
            {judge.map((r) => (
              <li key={r.text}>{r.text}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
function Add({ row, job, close }: { row: Row; job: number; close: () => void }) {
  const say = useSay(),
    client = useQueryClient(),
    [text, setText] = useState(''),
    [entry, setEntry] = useState(''),
    mine = useQuery({ queryKey: ['profile'], queryFn: () => take(api.profile.$get()) }),
    p = mine.data?.profile;
  const add = useMutation({
    mutationFn: () => take(api.profile.lines.$post({ json: { entry: entry || first, text, looking: lacking(row) } })),
    onSuccess: ({ counts }) => {
      say(
        counts.length
          ? `Added. ${counts.join(' and ')} now ${counts.length === 1 ? 'counts' : 'count'}`
          : `Added to your resume. It doesn’t name ${lacking(row).join(' or ')}, so this row stays the same`,
      );
      void client.invalidateQueries({ queryKey: ['job', job] });
      void client.invalidateQueries({ queryKey: ['jobs'] });
      void client.invalidateQueries({ queryKey: ['profile'] });
      close();
    },
  });
  const places = [...(p?.projects ?? []), ...(p?.experience ?? [])],
    first = places[0]?.id ?? 'skills';
  return (
    <form
      className="add stack"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
    >
      <label className="field">
        What did you do with {lacking(row).join(' or ')}?
        <textarea
          required
          minLength={3}
          maxLength={400}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Say it in your own words. Only add what’s true."
        />
      </label>
      <label className="field">
        Where did you do it?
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
        <button className="button main-action" disabled={add.isPending || !p}>
          Add to my resume
        </button>
        <button type="button" className="button plain" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
