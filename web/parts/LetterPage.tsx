'use client';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, take, type Job, type MyLetter, type Profile } from '../lib/api.ts';
import {
  asksFor,
  backing,
  findProof,
  fitsAnyone,
  readParagraph,
  sentences,
  whereFrom,
  type Sentence,
} from './claims.ts';
import { ChangeIt, Desk, onPaper, Spot, useSettled, Words } from './Desk.tsx';
import { usePaper } from '../lib/saving.ts';
import { GetPdf } from './ResumePage.tsx';
import type { Link as Thread } from './Thread.tsx';

type Letter = NonNullable<MyLetter['letter']>;
interface Sheet {
  greeting: string;
  paragraphs: Sentence[][];
  closing: string;
}
/** 6.5 inches of width at 96 dots an inch, and the height the engine fits a letter into. */
const WIDTH = 624,
  HEIGHT = 860;
function toSheet(l: Letter): Sheet {
  const used = new Set<string>(),
    all = l.paragraphs.map((x, i) => readParagraph(x, i, l.proof, used));
  return { greeting: l.greeting, paragraphs: all.map((x) => findProof(x, l.proof, used)), closing: l.closing };
}
const toLetter = (s: Sheet) => ({
  greeting: s.greeting.trim(),
  paragraphs: s.paragraphs
    .map((x) =>
      x
        .map((y) => y.text.trim())
        .filter(Boolean)
        .join(' '),
    )
    .filter(Boolean),
  closing: s.closing.trim(),
});

export function LetterPage({
  l,
  version,
  swap,
  job,
  who,
  profile: p,
  today,
  again,
}: {
  l: Letter;
  version: string;
  swap: MyLetter['swap'];
  job: Job;
  who: string;
  profile: Profile;
  today: string;
  again: (s: { flush: () => Promise<unknown>; drop: () => void }) => ReactNode;
}) {
  const id = String(job.id),
    key = `letter:${who}:${id}`,
    client = useQueryClient(),
    [first] = useState(() => ({ value: toSheet(l), version })),
    page = useRef<HTMLDivElement>(null),
    made = useRef(0),
    looked = useRef(0),
    goRef = useRef<(id: string) => void>(() => {}),
    c = p.contact;
  const {
    value: s,
    change,
    undoable,
    saving,
  } = usePaper<Sheet>({
    name: key,
    first,
    same: (a, b) => JSON.stringify(toLetter(a)) === JSON.stringify(toLetter(b)),
    load: async () => {
      const now = await take(api.jobs[':id'].letter.$get({ param: { id } }));
      if (!now.letter || !now.version) throw new Error('There’s no letter for this job any more.');
      return { value: toSheet(now.letter), version: now.version };
    },
    put: async (v, from) => {
      const json = toLetter(v);
      if (!json.paragraphs.length) throw new Error('The letter is empty. Write one sentence, then it will save.');
      const said = await take(api.jobs[':id'].letter.$put({ param: { id }, json: { ...json, version: from } }));
      client.setQueryData<MyLetter>(['letter', id], (was) =>
        was?.letter ? { ...was, version: said.version, letter: { ...was.letter, ...json } } : was,
      );
      // The swap test reads the saved words again. The letter being typed in is never touched.
      const mine = ++looked.current;
      void take(api.jobs[':id'].letter.$get({ param: { id } })).then(
        (now) =>
          mine === looked.current &&
          client.setQueryData<MyLetter>(['letter', id], (was) => (was ? { ...was, swap: now.swap } : was)),
        () => {},
      );
      return said.version;
    },
  });
  const put = (k: string, text: string) =>
    change((d) => {
      const x = d.paragraphs.flat().find((y) => y.key === k);
      if (x) x.text = text;
    });
  const settled = useSettled(s),
    check = (x: Sheet) => new Map(x.paragraphs.flat().map((y) => [y.key, backing(y, p, job)])),
    now = useMemo(() => check(s), [s, p, job]),
    then = useMemo(() => check(settled), [settled, p, job]),
    all = s.paragraphs.flat(),
    past = new Map(
      all.flatMap((x) => {
        const v = now.get(x.key)?.past;
        return v && then.get(x.key)?.past ? [[x.key, v] as const] : [];
      }),
    ),
    fromOf = (k: string) => now.get(k)?.from ?? [];
  const [fit, setFit] = useState({ size: 11, over: 0 });
  useLayoutEffect(() => {
    if (!page.current) return;
    const next = onPaper(page.current, WIDTH, (_, height) => {
      for (let size = 11; ; size -= 0.5) {
        const h = height(size);
        if (h <= HEIGHT) return { size, over: 0 };
        if (size <= 9.5) return { size, over: Math.ceil((h - HEIGHT) / ((size * 4 * 1.5) / 3)) };
      }
    });
    setFit((was) => (was.size === next.size && was.over === next.over ? was : next));
  }, [s]);

  const { asks, lacks } = asksFor(
    job.rows,
    all.map((x) => ({ spot: x.key, from: fromOf(x.key), text: x.text })),
  );
  const threads = (at: string | null): Thread[] => {
    const quiet = [...past.keys()].filter((k) => k !== at).map((k) => ({ from: k, to: '', state: 'broken' as const }));
    if (!at) return quiet;
    if (past.has(at)) return [{ from: at, to: '', state: 'broken' }, ...quiet];
    return [
      ...asks
        .filter((a) => a.spots.includes(at))
        .map((a) => ({ from: at, to: `ask:${a.name}`, state: 'solid' as const })),
      ...fromOf(at).map((_, i) => ({ from: at, to: `from:${i}`, state: 'solid' as const })),
      ...quiet,
    ];
  };
  const takeOut = (x: Sentence, was = x.text) => {
    const i = s.paragraphs.findIndex((y) => y.some((z) => z.key === x.key)),
      j = s.paragraphs[i]!.findIndex((z) => z.key === x.key);
    undoable(
      'Sentence taken out',
      (d) => {
        d.paragraphs[i] = d.paragraphs[i]!.filter((z) => z.key !== x.key);
      },
      (d) => void (d.paragraphs[i] ??= []).splice(j, 0, { ...x, text: was }),
    );
  };
  /** When someone leaves a sentence: an empty one goes, and extra ones typed after it get their own place. */
  const done = (x: Sentence, was: string) => {
    if (!x.text.trim()) return takeOut(x, was);
    const parts = sentences(x.text);
    if (parts.length < 2 || sentences(x.first).length > 1) return;
    change((d) => {
      const line = d.paragraphs.find((y) => y.some((z) => z.key === x.key))!,
        i = line.findIndex((z) => z.key === x.key);
      line[i]!.text = parts[0]!;
      line.splice(
        i + 1,
        0,
        ...parts.slice(1).map((text) => ({ key: `${x.key}.${++made.current}`, text, from: [], first: text })),
      );
    });
  };
  const note = (x: Sentence): ReactNode => {
    const bad = past.get(x.key),
      from = fromOf(x.key),
      fits = bad ? null : fitsAnyone(x.text, swap),
      answers = asks.find((a) => a.spots.includes(x.key));
    return (
      <>
        {bad && <p className="said no">{bad.say}.</p>}
        {from.map((t, i) => (
          <div key={t}>
            <p className="own">
              <span data-end={`from:${i}`}>{t}</span>
            </p>
            <p className="said">
              {whereFrom(t, p) === 'your resume' ? 'On your resume' : `${whereFrom(t, p)}, on your resume`}
            </p>
          </div>
        ))}
        {!from.length && !bad && <p className="said">This makes no claim about you, so it needs no proof.</p>}
        {fits?.anyone && (
          <div className="fits-any">
            <p>
              {answers
                ? `You could send this to any company that asks for ${answers.name}.`
                : `You could send this to any company. Nothing in it is only about ${job.company} or this job.`}
            </p>
            <p className="said">
              {from.length > 0
                ? 'Try adding which part of this job it helps with.'
                : 'Try naming one thing from their post that you want to work on.'}{' '}
              <Link href={`/jobs/${id}`}>Read the post</Link>
            </p>
          </div>
        )}
        {fits && !fits.anyone && (
          <p className="said">Only fits this job, because of {fits.because.slice(0, 3).join(', ')}.</p>
        )}
        <div className="line">
          {x.text !== x.first && (
            <button
              className="button slim"
              onClick={() => {
                const was = x.text;
                const to = (text: string) => (d: Sheet) => {
                  const y = d.paragraphs.flat().find((z) => z.key === x.key);
                  if (y) y.text = text;
                };
                undoable('Put back', to(x.first), to(was));
              }}
            >
              Put it back
            </button>
          )}
          <ChangeIt id={x.key} />
          <button className="button slim plain" onClick={() => takeOut(x)}>
            Take it out
          </button>
        </div>
      </>
    );
  };
  const line = (k: 'greeting' | 'closing', label: string) => (
    <Spot id={k} as="span" note={<ChangeIt id={k} />}>
      <Words id={k} label={label} value={s[k]} set={(t) => change((d) => void (d[k] = t))} hint={label} />
    </Spot>
  );
  const n = past.size,
    any = all.filter((x) => !past.has(x.key) && fitsAnyone(x.text, swap)?.anyone).map((x) => x.key),
    /** The next one after the line someone is on, so pressing it again goes through them all. */
    nextAny = () => {
      const at = document.querySelector('.spot.on')?.getAttribute('data-spot') ?? '';
      goRef.current(any[(any.indexOf(at) + 1) % any.length]!);
    };
  return (
    <Desk
      job={job}
      letter
      title={
        n
          ? `${n === 1 ? 'One sentence has' : `${n} sentences have`} no proof on your resume`
          : 'Every claim points to a line on your resume'
      }
      bad={[...past.keys()][0] ?? null}
      full={
        fit.over > 0 &&
        `This runs onto a second page by about ${fit.over === 1 ? 'one line' : `${fit.over} lines`}. Take something out to keep it to one.`
      }
      start={
        [...past.keys()][0] ?? all.find((x) => asks.some((a) => a.spots.includes(x.key)))?.key ?? all[0]?.key ?? null
      }
      asks={asks}
      off={[]}
      lacks={lacks}
      threads={threads}
      past={new Map([...past].map(([k, v]) => [k, v.words]))}
      saving={saving}
      again={
        <>
          {any.length > 0 && (
            <button className="button plain any-company" onClick={nextAny}>
              {any.length === 1 ? 'One sentence fits' : `${any.length} sentences fit`} any company
            </button>
          )}
          {again(saving)}
        </>
      }
      main={(go) => {
        goRef.current = go;
        return <GetPdf flush={saving.flush} href={`/api/jobs/${id}/letter/pdf`} />;
      }}
    >
      <div
        className="cv letter-paper"
        data-edge
        ref={page}
        role="group"
        aria-label={`${c.name}’s cover letter`}
        style={{ '--size': fit.size } as React.CSSProperties}
      >
        <div className="cv-in">
          <p className="name">{c.name}</p>
          <p className="contact">{[c.location, c.phone, c.email, ...c.links].filter(Boolean).join(' • ')}</p>
          <p className="gap" suppressHydrationWarning>
            {today}
          </p>
          <div className="para">{line('greeting', 'Greeting')}</div>
          {s.paragraphs.map((x, i) =>
            x.length ? (
              <div className="para" key={i}>
                {x.map((y) => (
                  <Spot
                    key={y.key}
                    id={y.key}
                    as="span"
                    mark={
                      past.has(y.key)
                        ? { text: 'No proof', kind: 'no' }
                        : fitsAnyone(y.text, swap)?.anyone
                          ? { text: 'Fits any company' }
                          : null
                    }
                    note={note(y)}
                  >
                    <Words
                      id={y.key}
                      label={`Paragraph ${i + 1}, sentence ${x.indexOf(y) + 1}`}
                      value={y.text}
                      set={(t) => put(y.key, t)}
                      done={(was) => done(y, was)}
                      hint="Leave it empty to take it out"
                    />{' '}
                  </Spot>
                ))}
              </div>
            ) : null,
          )}
          <div className="para">
            {line('closing', 'Ending')}
            <br />
            {c.name}
          </div>
        </div>
      </div>
    </Desk>
  );
}
