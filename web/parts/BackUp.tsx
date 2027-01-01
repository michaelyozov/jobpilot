'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, take, type Job, type Profile } from '../lib/api.ts';
import { BackTo, Tabs } from './Desk.tsx';
import { useSay } from './Providers.tsx';

type Asked = InferResponseType<(typeof api)['jobs'][':id']['questions']['$get'], 200>;
export type Question = Asked['questions'][number];
type Note = Asked['notes'][number];
/** The most an answer can hold, and the most one line on a resume can. */
const MOST = 1000,
  LINE = 400;

/** Answers being typed. They stay when the note closes or the page changes. */
interface Half {
  text: string;
  problem: string;
}
const NONE: Readonly<Record<string, Half>> = {};
let halves = NONE;
const hearing = new Set<() => void>();
const keep = (k: string, h: Half | null) => {
  const { [k]: _, ...rest } = halves;
  halves = h ? { ...rest, [k]: h } : rest;
  hearing.forEach((f) => f());
};
const listen = (f: () => void) => {
  hearing.add(f);
  return () => void hearing.delete(f);
};

/** Questions an interviewer may ask about this resume, and the notes someone wrote. Nothing waits for them. */
export function useBackUp(id: string) {
  const client = useQueryClient(),
    say = useSay(),
    key = ['questions', id],
    param = { id },
    [added, setAdded] = useState<string[]>([]),
    q = useQuery({
      queryKey: key,
      queryFn: () => take(api.jobs[':id'].questions.$get({ param })),
      refetchOnWindowFocus: false,
    }),
    typed = useSyncExternalStore(
      listen,
      () => halves,
      () => NONE,
    );
  useEffect(() => {
    if (!Object.values(typed).some((h) => h.text.trim())) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', stop);
    return () => removeEventListener('beforeunload', stop);
  }, [typed]);
  const show = async (f: (was: Asked) => Asked) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<Asked>(key, (was) => was && f(was));
    },
    again = () => client.invalidateQueries({ queryKey: key }),
    set = (x: Question, answer: string | null, skipped: boolean) => (was: Asked) => ({
      questions: was.questions.map((y) => (y.key === x.key ? { ...y, answer, skipped } : y)),
      notes: was.notes.flatMap((n) => (n.line !== x.line || n.question !== x.question ? [n] : answer ? [{ ...n, answer }] : [])), // prettier-ignore
    });
  /** Shows the answer at once. If it can't be saved, what was there comes back. */
  const answer = async (x: Question, text: string | null) => {
    await show(set(x, text, text === null));
    try {
      await take(api.jobs[':id'].questions.$put({ param, json: { key: x.key, answer: text } }));
    } catch (e) {
      await show(set(x, x.answer, x.skipped));
      throw e;
    }
    void again();
  };
  const remove = async (n: Note) => {
    const x = (q.data?.questions ?? []).find((y) => y.line === n.line && y.answer === n.answer);
    if (!x && !confirm('Delete this note? Its line has changed, so it can’t be put back.')) return;
    await show((was) => ({
      questions: was.questions.map((y) => (y.key === x?.key ? { ...y, answer: null, skipped: false } : y)),
      notes: was.notes.filter((y) => y.id !== n.id),
    }));
    try {
      await take(api.jobs[':id'].questions[':note'].$delete({ param: { id, note: String(n.id) } }));
    } catch (e) {
      say(`The note is still there. ${(e as Error).message}`);
      return void again();
    }
    if (!x) return say('Note deleted');
    say(
      'Note deleted',
      () => void answer(x, n.answer).catch((e: Error) => say(`It couldn’t be put back. ${e.message}`)),
    );
  };
  const add = async (entry: string, text: string) => {
    setAdded((was) => [...was, text]);
    try {
      await take(api.profile.lines.$post({ json: { entry, text } }));
      void client.invalidateQueries({ queryKey: ['profile'] });
      say('Added to your resume. It can be used the next time you write one');
    } catch (e) {
      setAdded((was) => was.filter((y) => y !== text));
      say(`It wasn’t added. ${(e as Error).message}`);
    }
  };
  return {
    q,
    questions: q.data?.questions ?? [],
    notes: q.data?.notes ?? [],
    typed,
    type: (k: string, text: string) => keep(k, { text, problem: '' }),
    close: (k: string) => keep(k, null),
    save: async (k: string, x: Question) => {
      const text = halves[k]?.text.trim();
      if (!text) return;
      keep(k, null);
      try {
        await answer(x, text);
      } catch (e) {
        const problem = (e as Error).message;
        keep(k, { text, problem });
        if (!document.querySelector(`[data-answer="${CSS.escape(k)}"]`)) say(`Your answer wasn’t saved. ${problem}`);
      }
    },
    skip: (k: string, x: Question) => {
      const half = halves[k];
      keep(k, null);
      answer(x, null).catch((e: Error) => {
        if (half) keep(k, half);
        say(`That didn’t save. ${e.message}`);
      });
    },
    remove,
    add,
    added,
    again,
  };
}
export type BackUp = ReturnType<typeof useBackUp>;

/** One question with room for an answer. `k` is the line's own key, so words typed here stay with the line. */
export function Answer({ k, x, mine, profile }: { k: string; x: Question; mine: BackUp; profile: Profile }) {
  const half = mine.typed[k],
    open = half !== undefined || (x.answer === null && !x.skipped),
    box = useRef<HTMLTextAreaElement>(null),
    change = useRef<HTMLButtonElement>(null),
    asked = useRef(false),
    note = mine.notes.find((n) => n.line === x.line && n.question === x.question),
    onResume =
      x.answer !== null &&
      (mine.added.includes(x.answer) ||
        [...profile.projects, ...profile.experience].some((e) => e.bullets.some((b) => b.text === x.answer)));
  useEffect(() => {
    if (!asked.current) return;
    asked.current = false;
    (open ? box : change).current?.focus();
  }, [open]);
  const then = (f: () => void) => {
    asked.current = true;
    f();
  };
  const ask = <p className="explain-ask">{x.question}</p>;
  if (!open)
    return (
      <>
        {ask}
        {x.answer === null ? (
          <p className="said">You skipped this one.</p>
        ) : (
          <>
            <p className="own explain-said">{x.answer}</p>
            <p className="said">Your interview note. Only you see it.</p>
          </>
        )}
        <div className="line">
          <button ref={change} className="button slim" onClick={() => then(() => mine.type(k, x.answer ?? ''))}>
            {x.answer === null ? 'Answer it' : 'Change my answer'}
          </button>
          {note && (
            <button className="button slim plain" onClick={() => void mine.remove(note)}>
              Delete<span className="sr"> my answer</span>
            </button>
          )}
        </div>
        {x.answer !== null &&
          (onResume ? (
            <p className="said">This is also a line on your resume.</p>
          ) : x.answer.length <= LINE ? (
            <p className="said">
              <button className="link" onClick={() => void mine.add(x.entry, x.answer!)}>
                Add it to my resume too
              </button>{' '}
              as a new line under {x.where}.
            </p>
          ) : null)}
      </>
    );
  return (
    <form
      className="explain-form"
      data-answer={k}
      onSubmit={(e) => {
        e.preventDefault();
        then(() => void mine.save(k, x));
      }}
    >
      <label className="field">
        <span className="explain-ask">{x.question}</span>
        <textarea
          ref={box}
          className="own"
          rows={3}
          required
          maxLength={MOST}
          value={half?.text ?? ''}
          placeholder="In your own words"
          onChange={(e) => mine.type(k, e.target.value)}
        />
      </label>
      {half?.problem && (
        <p className="said no" role="alert">
          Not saved. {half.problem}
        </p>
      )}
      <div className="line">
        <button className="button slim">Save my answer</button>
        {x.answer === null ? (
          <button type="button" className="button slim plain" onClick={() => then(() => mine.skip(k, x))}>
            Skip
          </button>
        ) : (
          <button type="button" className="button slim plain" onClick={() => then(() => mine.close(k))}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
/** In the margin of a line: why it may come up, and the question. */
export const Explain = (p: { k: string; x: Question; mine: BackUp; profile: Profile }) => (
  <section className="explain" aria-label="An interviewer may ask about this">
    <p>
      <b>An interviewer may ask about this</b>
    </p>
    <p className="said">{p.x.why.map((w) => w.text).join(' ')}</p>
    <Answer {...p} />
  </section>
);

/** Everything they wrote for this job, to read before the interview. */
export function NotesPage({ job, profile }: { job: Job; profile: Profile }) {
  const mine = useBackUp(String(job.id)),
    { q, notes, questions } = mine;
  return (
    <>
      <div className="desk-strip">
        <div>
          <h1>Your interview notes</h1>
          <p>
            <BackTo job={job} />
          </p>
        </div>
      </div>
      <div className="desk-grid share-grid">
        <Tabs id={job.id} on="notes" />
        <section className="shared-sheet" aria-label="Interview notes">
          {q.isError && !q.data ? (
            <div role="alert">
              <p className="alert">{q.error.message}</p>
              <button className="button slim" onClick={() => void q.refetch()}>
                Try again
              </button>
            </div>
          ) : q.isPending ? (
            <p role="status">Getting your notes</p>
          ) : notes.length === 0 ? (
            <p className="shared-none">
              Nothing here yet. Some lines on your resume come with a question. What you answer is kept here.
            </p>
          ) : (
            <ul className="explain-notes">
              {notes.map((n) => {
                const x = questions.find((y) => y.line === n.line && y.question === n.question);
                return (
                  <li key={n.id}>
                    <p className="said">On your resume: {n.line}</p>
                    {x ? (
                      <Answer k={`note:${n.id}`} x={x} mine={mine} profile={profile} />
                    ) : (
                      <>
                        <p className="explain-ask">{n.question}</p>
                        <p className="own explain-said">{n.answer}</p>
                        <p className="said">That line has changed since, so this note can’t be edited.</p>
                        <button className="button slim plain" onClick={() => void mine.remove(n)}>
                          Delete<span className="sr"> my answer</span>
                        </button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
