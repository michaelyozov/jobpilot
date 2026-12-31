'use client';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, take } from '../lib/api.ts';

const WHY = [
  ['scam', 'It looks like a scam'],
  ['closed', 'It’s closed or gone'],
  ['wrong', 'Workterm got something wrong'],
  ['other', 'Something else'],
] as const;
type Why = (typeof WHY)[number][0];
/** Lets anyone say that a post looks wrong. Nothing about who sent it is kept. */
export function Report({ job }: { job: number }) {
  const [open, setOpen] = useState(false),
    [why, setWhy] = useState<Why | null>(null),
    [note, setNote] = useState(''),
    id = useId();
  const send = useMutation({
    mutationFn: () =>
      take(api.jobs[':id'].report.$post({ param: { id: String(job) }, json: { why: why!, note: note.trim() } })),
  });
  if (send.isSuccess)
    return (
      <div className="report-box" role="status">
        <p>
          <b>Thanks. It’s in the list to check.</b>
        </p>
        {why === 'scam' && <Scam />}
      </div>
    );
  if (!open)
    return (
      <p>
        <button className="link" onClick={() => setOpen(true)}>
          Report this job
        </button>
      </p>
    );
  return (
    <form
      className="report-box"
      onSubmit={(e) => {
        e.preventDefault();
        if (why) send.mutate();
      }}
    >
      <fieldset>
        <legend>What’s wrong with this job?</legend>
        {WHY.map(([v, name], i) => (
          <label key={v} className="report-pick">
            <input type="radio" name={id} autoFocus={!i} checked={why === v} onChange={() => setWhy(v)} />
            {name}
          </label>
        ))}
      </fieldset>
      {why === 'scam' && <Scam />}
      {why && (
        <label>
          <span>What did you see? You can leave this empty.</span>
          <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      )}
      {send.isError && (
        <p className="problem" role="alert">
          {send.error.message}
        </p>
      )}
      <div className="line">
        <button className="button slim" disabled={!why || send.isPending}>
          Send report
        </button>
        <button type="button" className="button plain slim" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      <p>
        Workterm doesn’t save who sent it, so please leave your name out. <Link href="/reports">What happens next</Link>
      </p>
    </form>
  );
}
const Scam = () => (
  <p>
    Don’t send money, your SIN or bank details. If you already did, call your bank and your local police, and tell the{' '}
    <a href="https://antifraudcentre-centreantifraude.ca/" target="_blank" rel="noreferrer">
      Canadian Anti-Fraud Centre
    </a>
    .
  </p>
);
