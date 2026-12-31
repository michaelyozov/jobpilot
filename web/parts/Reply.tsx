'use client';
import { useId, useState } from 'react';
import type { Application } from '../lib/api.ts';
import { overdue, politely } from '../lib/tracking.ts';
import { day } from '../lib/words.ts';
import { useSay } from './Providers.tsx';

const GUIDE =
  'https://www.ontario.ca/document/your-guide-employment-standards-act-0/requirements-related-publicly-advertised-job';

/** Asked right after a move to Interview. Only a real interview starts the 45 days. */
export function AskInterview({
  on,
  set,
  answer,
  undo,
}: {
  on: string;
  set: (on: string) => void;
  answer: (on: string | null) => void;
  /** Left out when they opened the question themselves. */
  undo: (() => void) | undefined;
}) {
  const id = useId();
  return (
    <form
      className="ask-kind"
      aria-labelledby={id}
      onSubmit={(e) => {
        e.preventDefault();
        answer(on);
      }}
    >
      <p id={id} role="status">
        <b>Was this an interview, or a first screening call?</b>
      </p>
      <div className="line">
        <label className="ask-day">
          Day
          <input type="date" required value={on} onChange={(e) => set(e.target.value)} />
        </label>
        <button className="button slim">An interview</button>
        <button type="button" className="button slim" onClick={() => answer(null)}>
          A screening call
        </button>
        {undo && (
          <button type="button" className="button slim plain" onClick={undo}>
            Undo the move
          </button>
        )}
      </div>
      <p className="small muted">A recorded one way video? You decide. Only an interview starts a 45 day date.</p>
    </form>
  );
}
/** The date in the row. What it means is one press away. */
export function ReplyLine({
  a,
  today,
  open,
  toggle,
}: {
  a: Application;
  today: string;
  open: boolean;
  toggle: () => void;
}) {
  const late = overdue(a, today);
  return (
    <p className="small reply-line">
      {a.interviewOn! > today ? 'Interview on' : 'Interviewed'} {day(a.interviewOn!)}.{' '}
      {a.replyBy && (
        <>
          Day 45 {late ? 'was' : 'is'} {day(a.replyBy)}.{' '}
          <button className="link" aria-expanded={open} onClick={toggle}>
            {late ? 'See a message to copy' : 'What is day 45?'}
          </button>
        </>
      )}
    </p>
  );
}
/** What the 45 days are and aren't, and once they are over, a message to copy. It is never sent from here. */
export function Reply({
  a,
  today,
  name,
  letters,
}: {
  a: Application;
  today: string;
  name: string;
  letters: Map<number, string>;
}) {
  const [text, setText] = useState(() => letters.get(a.jobId) ?? politely(a, name)),
    [copied, setCopied] = useState(false),
    say = useSay(),
    id = useId();
  return (
    <section className="app-more stack" aria-label={`Hearing back from ${a.company}`}>
      <p className="reply-rule">
        Many Ontario employers have to tell you within 45 days of your last interview if a decision was made. Some
        don’t, and a co-op term through your school may not be covered. This is not legal advice.{' '}
        <a href={GUIDE} target="_blank" rel="noreferrer">
          Read Ontario’s guide
        </a>
      </p>
      {overdue(a, today) && (
        <>
          <label className="field" htmlFor={id}>
            If you haven’t heard back, you could send this
            <textarea
              id={id}
              className="reply-text"
              value={text}
              onChange={(e) => {
                letters.set(a.jobId, e.target.value);
                setText(e.target.value);
                setCopied(false);
              }}
            />
          </label>
          <div className="line">
            <button
              className="button main-action"
              onClick={() =>
                void navigator.clipboard.writeText(text).then(
                  () => {
                    setCopied(true);
                    say('Copied');
                  },
                  () => {
                    document.getElementById(id)?.focus();
                    (document.getElementById(id) as HTMLTextAreaElement | null)?.select();
                    say('Your browser didn’t allow copying. The message is selected, so you can copy it yourself.');
                  },
                )
              }
            >
              {copied ? 'Copied' : 'Copy the message'}
            </button>
            <span className="small muted">Workterm never sends it. That’s up to you.</span>
          </div>
        </>
      )}
    </section>
  );
}
