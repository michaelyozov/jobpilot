'use client';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, take } from '../lib/api.ts';
import { howMany, joined, merged, type Draft, type Starter, type StarterLines } from '../lib/starting.ts';
import { End } from './Proof.tsx';
import { Threads } from './Thread.tsx';

type Answers = Record<string, string>;
interface Kept {
  /** Another person on the same computer never sees this. */
  who: string;
  kind: Starter['kind'] | null;
  /** Which question is open. After the last one come the lines. */
  at: number;
  answers: Partial<Record<Starter['kind'], Answers>>;
  /** The lines, and the answers they were made from. */
  made: (Omit<StarterLines, 'lines'> & { kind: Starter['kind']; from: string; lines: Draft[] }) | null;
  title: string;
  name: string;
}
const KEY = 'start';
const useEarly = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/** Everything typed stays in this tab, so a reload loses nothing. It is gone once it is saved or the tab is closed. */
function useKept(who: string) {
  const fresh: Kept = { who, kind: null, at: 0, answers: {}, made: null, title: '', name: '' },
    [x, set] = useState(fresh),
    ready = useRef(false);
  useEarly(() => {
    try {
      const was = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null;
      if (was?.who === who) set({ ...fresh, ...was });
    } catch {
      // Storage can be off. Then a reload starts over, and everything else works.
    }
  }, []);
  useEffect(() => {
    // The first run still has the empty page, not what was kept.
    if (ready.current)
      try {
        sessionStorage.setItem(KEY, JSON.stringify(x));
      } catch {
        // Same as above.
      }
    ready.current = true;
  }, [x]);
  return [x, (more: Partial<Kept>) => set((was) => ({ ...was, ...more })), () => set(fresh)] as const;
}

/** No experience? Start here. A few questions about one real thing become up to three short true lines. */
export function Start({
  starters,
  named,
  who,
  next,
}: {
  starters: Starter[];
  /** Workterm knows their name already. */
  named: boolean;
  who: string;
  next: string | null;
}) {
  const client = useQueryClient(),
    [x, put, clear] = useKept(who),
    [busy, setBusy] = useState<'lines' | 'save' | null>(null),
    [wrong, setWrong] = useState<string | null>(null),
    [waits, setWaits] = useState(false),
    [done, setDone] = useState<{ added: number; all: number } | null>(null),
    [knows, setKnows] = useState(named),
    [lit, setLit] = useState(0),
    top = useRef<HTMLElement>(null),
    moved = useRef(false),
    // Going back while the lines are made means the answer is no longer wanted.
    asking = useRef(0);
  const s = starters.find((k) => k.kind === x.kind),
    a = (s && x.answers[s.kind]) ?? {},
    told = JSON.stringify(a),
    made = s && x.made?.kind === s.kind ? x.made : null,
    at = s ? Math.min(x.at, made ? s.questions.length : s.questions.length - 1) : 0,
    q = s?.questions[at],
    stage = done ? 'done' : !s ? 'pick' : q ? `ask ${at}` : 'lines';
  useEffect(() => {
    if (moved.current) (top.current?.querySelector('textarea') ?? top.current?.querySelector('h1'))?.focus();
  }, [stage]);
  const go = (more: Partial<Kept>) => {
    moved.current = true;
    asking.current++;
    setBusy(null);
    setWrong(null);
    setWaits(false);
    put(more);
  };
  const make = async () => {
    if (!s || busy) return;
    if (!Object.values(a).some((t) => t.trim())) return setWrong('Answer at least one question first.');
    if (made && made.from === told) return go({ at: s.questions.length });
    const mine = ++asking.current;
    setWrong(null);
    setBusy('lines');
    try {
      const r = await take(api.starters.$post({ json: { kind: s.kind, answers: a } }));
      if (mine !== asking.current) return;
      go({
        at: s.questions.length,
        made: { ...r, kind: s.kind, from: told, lines: merged(made?.lines ?? [], r.lines, Object.values(a)) },
        title: x.title || r.title || '',
      });
    } catch (e) {
      if (mine !== asking.current) return;
      setBusy(null);
      setWrong((e as Error).message);
    }
  };
  const lines = made?.lines ?? [],
    kept = lines.filter((l) => l.keep && l.text.trim()),
    edit = (i: number, more: Partial<Draft>) => {
      setWrong(null);
      put({ made: made && { ...made, lines: lines.map((l, n) => (n === i ? { ...l, ...more } : l)) } });
    };
  const save = async () => {
    if (!made || busy) return;
    const missing = !x.title.trim() ? 'title' : !knows && !x.name.trim() ? 'name' : null;
    if (missing) {
      setWrong(missing === 'title' ? 'Say what it’s called first.' : 'Your name goes at the top, so add it first.');
      document.getElementById(`start-${missing}`)?.focus();
      return;
    }
    setBusy('save');
    setWrong(null);
    try {
      const [have, reading] = await Promise.all([take(api.profile.$get()), take(api.profile.reading.$get())]);
      // Saving would throw away a resume that is being read or waits to be checked.
      if (reading && reading.state !== 'failed') {
        setWaits(true);
        setBusy(null);
        return;
      }
      const profile = joined(have?.profile ?? null, {
        name: x.name.trim(),
        section: made.section,
        title: x.title.trim(),
        lines: kept.map((l) => l.text.trim()),
      });
      await take(api.profile.$put({ json: { profile, version: have?.version ?? 0 } }));
      for (const k of ['me', 'profile', 'jobs', 'job']) void client.invalidateQueries({ queryKey: [k] });
      moved.current = true;
      setKnows(true);
      setDone({ added: kept.length, all: howMany(profile) });
      clear();
    } catch (e) {
      setWrong((e as Error).message);
    }
    setBusy(null);
  };
  const problem = (wrong || waits) && (
    <p className="problem" role="alert">
      {waits ? (
        <>
          The resume you added comes first. <Link href="/resume?next=/start">Check it</Link>, and these lines stay here.
        </>
      ) : (
        wrong
      )}
    </p>
  );

  if (done)
    return (
      <section ref={top} className="leaf plain-leaf">
        <div className="leaf-row letter-top start-done">
          <h1 tabIndex={-1}>{done.added === 1 ? 'Your line is saved' : `Your ${done.added} lines are saved`}</h1>
          <p className="big-words">
            You have {done.all} true {done.all === 1 ? 'line' : 'lines'} so far. They’re{' '}
            <Link href="/resume">on your resume</Link>, and you can change them there.
          </p>
          <div className="line">
            <Link className="button big main-action" href={next ?? '/jobs?take=yes'}>
              {next ? 'Go on' : 'See jobs'}
            </Link>
            <button
              className="button big"
              onClick={() => {
                moved.current = true;
                setDone(null);
              }}
            >
              Add another
            </button>
          </div>
          {next && (
            <p>
              <Link href="/jobs">See open jobs</Link>
            </p>
          )}
        </div>
      </section>
    );
  if (!s)
    return (
      <section ref={top} className="leaf plain-leaf">
        <div className="leaf-row letter-top start-pick">
          <h1 tabIndex={-1}>Start with something real</h1>
          <p className="big-words">
            It doesn’t have to be a job. Pick one, and a few short questions turn it into lines.
          </p>
          <ul className="start-kinds">
            {starters.map((k) => (
              <li key={k.kind}>
                <button className="button big" onClick={() => go({ kind: k.kind, at: 0, title: '' })}>
                  {k.name}
                </button>
              </li>
            ))}
          </ul>
          <p>
            <Link href={next ?? '/jobs'}>{next ? 'Skip this for now' : 'See open jobs'}</Link>
          </p>
        </div>
      </section>
    );
  if (q) {
    const last = at === s.questions.length - 1,
      before = s.questions.flatMap((o, i) => (i !== at && a[o.id]?.trim() ? [{ ...o, i }] : []));
    return (
      <section ref={top} className="leaf letter first-run">
        <div className="leaf-row">
          <form
            className="one-ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (last) void make();
              else go({ at: at + 1 });
            }}
          >
            <p className="muted">
              {s.name}, question {at + 1} of {s.questions.length}
            </p>
            <h1>
              <label htmlFor="start-answer">{q.ask}</label>
            </h1>
            <textarea
              id="start-answer"
              className="own-words"
              rows={3}
              maxLength={1000}
              value={a[q.id] ?? ''}
              onChange={(e) => {
                // What they type now is newer than what is being shortened.
                if (busy) {
                  asking.current++;
                  setBusy(null);
                }
                setWrong(null);
                put({ answers: { ...x.answers, [s.kind]: { ...a, [q.id]: e.target.value } } });
              }}
            />
            {last && (
              <p className="small muted">
                Your answers go to Claude, an AI, to be shortened. Nothing is saved until you say so.
              </p>
            )}
            {problem}
            {busy === 'lines' && (
              <p role="status">Shortening your own words. This can take up to 20 seconds. You can still change them.</p>
            )}
            <div className="line thumb">
              <button className="button big main-action" aria-disabled={busy === 'lines'}>
                {last ? (busy ? 'Making your lines' : 'Make my lines') : a[q.id]?.trim() ? 'Next' : 'Skip'}
              </button>
              <button
                type="button"
                className="button big plain"
                onClick={() => go(at ? { at: at - 1 } : { kind: null, at: 0 })}
              >
                Back
              </button>
            </div>
          </form>
          <aside className="leaf-note so-far" aria-label="What you said">
            {before.length ? (
              <>
                <h2>What you said</h2>
                <ul>
                  {before.map((o) => (
                    <li key={o.id}>
                      <button className="start-said" onClick={() => go({ at: o.i })}>
                        <span className="muted">{o.ask}</span>
                        <span className="own-words">{a[o.id]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted">Write it like you’d tell a friend. Skip what doesn’t fit.</p>
            )}
          </aside>
        </div>
      </section>
    );
  }
  const back = () => go({ at: s.questions.length - 1 });
  return (
    <section ref={top}>
      <Threads
        className="leaf letter"
        lit={`line ${lit}`}
        links={lines.flatMap((l, i) =>
          l.keep ? [{ from: `line ${i}`, to: `said ${i}`, state: l.text === l.was ? 'solid' : 'loose' } as const] : [],
        )}
      >
        <header className="leaf-row letter-top">
          <div>
            <p className="muted">{s.name}</p>
            <h1 tabIndex={-1}>
              {!lines.length
                ? 'No lines yet'
                : lines.length === 1
                  ? 'One line from your words'
                  : 'Lines from your words'}
            </h1>
            {made!.problem && <p className="big-words">{made!.problem}</p>}
          </div>
        </header>
        {lines.map((l, i) => (
          <OneLine key={l.was} l={l} i={i} light={() => setLit(i)} edit={(more) => edit(i, more)} />
        ))}
        {made!.left.length > 0 && (
          <section className="leaf-row thing" aria-label="Left out">
            <div>
              <h2>Left out</h2>
              <ul className="start-left">
                {made!.left.map((l, i) => (
                  <li key={i}>
                    <span className="own-words">{l.text}</span>
                    <span className="muted">{l.why}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
        <form
          className="leaf-row letter-end"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="stack">
            {kept.length > 0 && (
              <>
                <label className="field">
                  {s.section === 'experience'
                    ? 'What you were, like “Cashier” or “Volunteer”'
                    : 'What it’s called, like “Quiz app”'}
                  <input
                    id="start-title"
                    value={x.title}
                    maxLength={100}
                    required
                    onChange={(e) => put({ title: e.target.value })}
                  />
                </label>
                {!knows && (
                  <label className="field">
                    Your name, for the top of your resume
                    <input
                      id="start-name"
                      value={x.name}
                      maxLength={100}
                      required
                      autoComplete="name"
                      onChange={(e) => put({ name: e.target.value })}
                    />
                  </label>
                )}
              </>
            )}
            {problem}
            <div className="line">
              {kept.length > 0 && (
                <button className="button big main-action" aria-disabled={busy === 'save'}>
                  {busy === 'save'
                    ? 'Saving'
                    : kept.length === 1
                      ? 'Save this line'
                      : `Save these ${kept.length} lines`}
                </button>
              )}
              <button
                type="button"
                className={kept.length ? 'button big plain' : 'button big main-action'}
                onClick={back}
              >
                Change my answers
              </button>
            </div>
          </div>
        </form>
      </Threads>
    </section>
  );
}
/** A line they can change or drop, beside the words it came from. */
function OneLine({
  l,
  i,
  light,
  edit,
}: {
  l: Draft;
  i: number;
  light: () => void;
  edit: (more: Partial<Draft>) => void;
}) {
  const [open, setOpen] = useState(false),
    changed = l.text !== l.was;
  return (
    <section
      className="leaf-row thing"
      aria-label={`Line ${i + 1}`}
      onMouseEnter={light}
      onFocus={light}
      onClick={light}
    >
      <div className="leaf-edge" data-edge>
        {open ? (
          <textarea
            className="own-words"
            aria-label={`Line ${i + 1}`}
            autoFocus
            maxLength={400}
            value={l.text}
            onChange={(e) => edit({ text: e.target.value.replace(/\n/g, ' ') })}
          />
        ) : (
          <p className={l.keep ? 'own-words big-words' : 'own-words big-words start-dropped'}>
            {l.keep ? <End id={`line ${i}`}>{l.text || 'Empty, so it won’t be saved'}</End> : l.text}
          </p>
        )}
      </div>
      <aside className="leaf-note" aria-label="Your words">
        {l.from.map((f, n) => (
          <p key={n} className="own-words">
            {n === 0 ? <End id={`said ${i}`}>{f}</End> : f}
          </p>
        ))}
        <p className="from">
          {changed ? 'You typed this. You changed the line since, so only you know if it’s true' : 'You typed this'}
        </p>
      </aside>
      <div className="thing-act line">
        {l.keep && (
          <button
            className="button slim"
            aria-label={`${open ? 'Done with' : 'Edit'} line ${i + 1}`}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Done' : 'Edit'}
          </button>
        )}
        {l.keep && changed && (
          <button className="button slim plain" onClick={() => edit({ text: l.was })}>
            Undo my change
          </button>
        )}
        <button
          className="button slim plain"
          aria-label={`${l.keep ? 'Drop' : 'Keep'} line ${i + 1}`}
          onClick={() => {
            setOpen(false);
            edit({ keep: !l.keep });
          }}
        >
          {l.keep ? 'Drop' : 'Keep it after all'}
        </button>
      </div>
    </section>
  );
}
