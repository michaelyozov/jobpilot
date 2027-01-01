'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { belongs } from '../../server/proofs.ts';
import { api, take, type Job, type MyResume, type Profile } from '../lib/api.ts';
import { Explain, useBackUp, type Question } from './BackUp.tsx';
import {
  asksFor,
  KINDS,
  nextToGo,
  pastFacts,
  toDraft,
  toSheet,
  type Carried,
  type Kind,
  type Line,
  type Past,
  type Sheet,
} from './claims.ts';
import { ChangeIt, Desk, onPaper, Spot, useSettled, Words, type Mark } from './Desk.tsx';
import { usePaper } from '../lib/saving.ts';
import { LineProof, useProofs, type MyProof } from './MyProof.tsx';
import { useSay } from './Providers.tsx';
import type { Link as Thread } from './Thread.tsx';

type Resume = NonNullable<MyResume['resume']>;
/** The space the engine has to print in: 7.2 inches of width, and this much height, at 96 dots an inch. */
const WIDTH = 691,
  HEIGHT = 9.9 * 96 - 4;
const NAMES = { projects: 'Projects', experience: 'Experience' };
const count = (n: number, one: string, many = `${one}s`) => `${n === 1 ? 'One' : n} ${n === 1 ? one : many}`;

/** Which reworded lines someone has read, kept on this computer. Only a short code for each line is kept, not its words. */
const code = (s: string) => {
  let h = 5381;
  for (const c of s) h = (h * 33) ^ c.codePointAt(0)!;
  return (h >>> 0).toString(36);
};
function useRead(who: string) {
  const [read, set] = useState<Set<string> | null>(null);
  useLayoutEffect(() => {
    try {
      set(new Set(JSON.parse(localStorage.getItem(who) ?? '[]') as string[]));
    } catch {
      set(new Set());
    }
  }, [who]);
  const add = (text: string) =>
    set((was) => {
      const now = new Set(was).add(code(text));
      try {
        localStorage.setItem(who, JSON.stringify([...now]));
      } catch {
        /* Private windows may refuse. The page still remembers until it closes. */
      }
      return now;
    });
  return { ready: read !== null, has: (text: string) => !!read?.has(code(text)), add };
}

export function ResumePage({
  r,
  job,
  who,
  profile: latest,
  proofs,
  again,
}: {
  r: Resume;
  job: Job;
  who: string;
  /** Their resume as it is now. This page was made from it as it was then. */
  profile: Profile;
  proofs?: MyProof[] | undefined;
  again: (s: { flush: () => Promise<unknown>; drop: () => void }) => ReactNode;
}) {
  const id = String(job.id),
    key = `resume:${who}:${id}`,
    p = r.profile,
    client = useQueryClient(),
    say = useSay(),
    mine = useProofs(id, proofs),
    backUp = useBackUp(id),
    [cut, setCut] = useState(r.cut),
    [summing, setSumming] = useState(false),
    read = useRead(`read:${id}`),
    page = useRef<HTMLDivElement>(null),
    /** Lines someone typed in themselves, so there is nothing left for them to read. */
    [typed, setTyped] = useState<Set<string>>(new Set()),
    fresh = () => Math.random().toString(36).slice(2, 10);
  const [first] = useState(() => ({ value: toSheet(r.draft), version: r.version })),
    {
      value: s,
      change,
      undoable,
      saving,
    } = usePaper<Sheet>({
      name: key,
      first,
      same: (a, b) => JSON.stringify(toDraft(a)) === JSON.stringify(toDraft(b)),
      load: async () => {
        const { resume } = await take(api.jobs[':id'].resume.$get({ param: { id } }));
        if (!resume) throw new Error('There’s no resume for this job any more.');
        return { value: toSheet(resume.draft), version: resume.version };
      },
      put: async (v, version) => {
        const draft = toDraft(v),
          said = await take(api.jobs[':id'].resume.$put({ param: { id }, json: { ...draft, version } }));
        setCut(said.cut);
        client.setQueryData<MyResume>(['resume', id], (was) =>
          was?.resume ? { ...was, resume: { ...was.resume, ...said, draft } } : was,
        );
        void backUp.again();
        return said.version;
      },
    });

  // ---- what is true of each line right now
  const entries = [...p.projects, ...p.experience],
    lines = [...s.projects, ...s.experience].flatMap((e) => e.bullets),
    facts = new Map(entries.flatMap((e) => e.bullets.map((b) => [b.id, b.text] as const))),
    fromOf = (b: Line) => b.sources.map((x) => facts.get(x)).filter((x): x is string => !!x),
    asIs = (b: Line) => fromOf(b).join('. ') === b.text,
    proofOf = (k: string) => {
      const b = lines.find((l) => l.key === k);
      return b ? mine.all.filter((x) => !x.moved && b.sources.includes(belongs(p, x) ?? '')) : [];
    },
    /** Attached when the line said something else, so it doesn't count for what it says now. */
    changedOf = (b: Line) => {
      const here = proofOf(b.key);
      return mine.all.filter((x) => !here.includes(x) && b.sources.includes(x.fact));
    };
  const settled = useSettled(s),
    now = useMemo(() => pastFacts(s, p), [s, p]),
    then = useMemo(() => pastFacts(settled, p), [settled, p]),
    // A half typed word isn't judged until typing stops, but a fixed line is fine again at once.
    past = new Map([...now].filter(([k]) => then.has(k)));
  const missing = p.experience.filter(
      (e) => e.bullets.length && !s.experience.find((x) => x.id === e.id)?.bullets.some((b) => b.text.trim()),
    ),
    broken = [...past.keys()].filter(
      (k) => !k.includes('.') || lines.some((l) => l.key === k) || k.startsWith('skills'),
    ),
    newSummary = !!s.summary.trim() && s.summary !== p.summary,
    unread = !read.ready
      ? []
      : [
          ...(newSummary && !read.has(s.summary) && !typed.has('summary') ? ['summary'] : []),
          ...lines
            .filter((b) => b.text.trim() && !asIs(b) && !read.has(b.text) && !typed.has(b.key) && !past.has(b.key))
            .map((b) => b.key),
        ];

  // ---- what an interviewer may ask. It never holds up the PDF
  const askOf = (entry: string, b: Line) => backUp.questions.find((q) => q.entry === entry && q.line === b.text),
    waiting = [...s.projects, ...s.experience].flatMap((e) =>
      e.bullets
        .filter((b) => {
          const q = askOf(e.id, b);
          return q && q.answer === null && !q.skipped && !past.has(b.key) && !unread.includes(b.key);
        })
        .map((b) => b.key),
    );

  // ---- does it fit
  const [fit, setFit] = useState<{ size: number; gone: string[]; never: boolean }>({
    size: 10.5,
    gone: [],
    never: false,
  });
  useLayoutEffect(() => {
    if (!page.current) return;
    const next = onPaper(page.current, WIDTH, (copy, height) => {
      for (let size = 10.5; size > 9.5; size -= 0.25)
        if (height(size) <= HEIGHT) return { size, gone: [], never: false };
      const left = structuredClone(s),
        gone: string[] = [];
      while (height(9.5) > HEIGHT) {
        const x = nextToGo(left);
        if (!x) return { size: 9.5, gone, never: true };
        copy.querySelector(`[data-line="${CSS.escape(x.key)}"]`)?.remove();
        gone.push(x.key);
      }
      return { size: 9.5, gone, never: false };
    });
    setFit((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
  }, [s, summing]);
  // The engine makes the PDF, so once it has counted, its count is the one shown.
  const gone = useMemo(() => {
    if (saving.state !== 'saved' || cut === fit.gone.length) return fit.gone;
    const left = structuredClone(s);
    return Array.from({ length: cut }, () => nextToGo(left)?.key).filter((x) => x !== undefined);
  }, [fit, cut, saving.state, s]);

  // ---- both margins
  const groups = s.skills.map((g) => ({
      ...g,
      own: p.skills.find((x) => x.group === g.group)?.items ?? p.skills.flatMap((x) => x.items),
    })),
    shownSkills = new Set(s.skills.flatMap((g) => g.items.map((x) => x.trim().toLowerCase())));
  const carried: Carried[] = [
    ...lines.map((b) => ({ spot: b.key, from: fromOf(b), text: b.text })),
    ...p.education
      .map((e) => ({
        spot: e.id,
        from: [[e.degree, e.dates].filter(Boolean).join(', '), ...e.details],
        text: '',
      }))
      .map((c) => ({ ...c, text: c.from.join('\n') })),
    ...p.skills.flatMap((g) =>
      groups.flatMap((x, i) =>
        x.items.some((y) => g.items.some((z) => z.toLowerCase() === y.trim().toLowerCase()))
          ? [{ spot: `skills.${i}`, from: [g.items.join(', ')], text: x.items.join(', ') }]
          : [],
      ),
    ),
    ...KINDS.flatMap((k) =>
      s[k].flatMap((e) => {
        const x = p[k].find((y) => y.id === e.id);
        return x
          ? [
              {
                spot: `head:${e.id}`,
                from: [x.note, [x.title, x.dates].filter(Boolean).join(', ')],
                text: `${x.note}\n${x.title}`,
              },
            ]
          : [];
      }),
    ),
    ...(s.summary ? [{ spot: 'summary', from: [p.summary], text: s.summary }] : []),
  ];
  const { asks, off, lacks } = asksFor(job.rows, carried);
  /** The person's own words shown beside a line. */
  const ownOf = (at: string): string[] => {
    const b = lines.find((l) => l.key === at),
      e = p.education.find((x) => x.id === at);
    if (b) return fromOf(b);
    if (e) return [[e.degree, e.dates].filter(Boolean).join(', ')];
    if (at.startsWith('skills.')) return [groups[Number(at.slice(7))]?.own.join(', ') ?? ''];
    return at === 'summary' && p.summary ? [p.summary] : [];
  };
  const threads = (at: string | null): Thread[] => {
    const quiet = [
      ...broken.filter((k) => k !== at).map((k) => ({ from: k, to: '', state: 'broken' as const })),
      ...unread.filter((k) => k !== at).map((k) => ({ from: k, to: '', state: 'loose' as const })),
    ];
    if (!at) return quiet;
    const state: Thread['state'] = past.has(at) ? 'broken' : unread.includes(at) ? 'loose' : 'solid';
    return [
      ...(state === 'broken'
        ? []
        : asks
            .filter((a) => a.spots.includes(at))
            .map((a) => ({ from: at, to: `ask:${a.name}`, state: 'solid' as const }))),
      ...(state === 'broken'
        ? [{ from: at, to: '', state } as const]
        : [
            ...ownOf(at).map((_, i): Thread => ({ from: at, to: `from:${i}`, state })),
            ...proofOf(at).map((x): Thread => ({
              from: at,
              to: `proof:${x.id}`,
              state: x.broken ? 'broken' : state,
            })),
          ]),
      ...quiet,
    ];
  };

  // ---- what people can do
  const find = (d: Sheet, k: string) =>
    [...d.projects, ...d.experience].flatMap((e) => e.bullets).find((b) => b.key === k);
  const put = (k: string, text: string) =>
    change((d) => {
      const b = find(d, k);
      if (b) b.text = text;
    });
  const byHand = (k: string) => setTyped((was) => (was.has(k) ? was : new Set(was).add(k)));
  const takeOut = (k: Kind, entry: string, b: Line, was = b.text) => {
    const at = s[k].find((e) => e.id === entry)!.bullets.findIndex((x) => x.key === b.key);
    undoable(
      'Line taken out',
      (d) => {
        const e = d[k].find((x) => x.id === entry);
        if (e) e.bullets = e.bullets.filter((x) => x.key !== b.key);
      },
      (d) => {
        const e = d[k].find((x) => x.id === entry),
          line = { ...b, key: `${entry}.${fresh()}`, text: was };
        if (e) e.bullets.splice(at, 0, line);
        else d[k].push({ id: entry, bullets: [line] });
      },
    );
  };
  /** Their own lines in this one's place. One that is already on the page isn't said twice. */
  const putBack = (k: Kind, entry: string, b: Line, back: NonNullable<Question['back']>) => {
    const at = s[k].find((e) => e.id === entry)!.bullets.findIndex((x) => x.key === b.key),
      rows = back.map((x, i) => ({ ...x, key: i ? `${entry}.${fresh()}` : b.key })),
      added = rows.slice(1).map((x) => x.key),
      bullets = (d: Sheet, f: (all: Line[]) => Line[]) => {
        const e = d[k].find((x) => x.id === entry);
        if (e) e.bullets = f(e.bullets);
      };
    undoable(
      back.length ? 'Your words are back' : 'Your words are already on the page, so this line is gone',
      (d) => bullets(d, (all) => all.flatMap((x) => (x.key === b.key ? rows : [x]))),
      (d) =>
        bullets(d, (all) => {
          const rest = all.filter((x) => x.key !== b.key && !added.includes(x.key));
          return rest.toSpliced(at, 0, b);
        }),
    );
  };
  const myWords = (b: Line) => {
    const was = b.text;
    const to = (text: string) => (d: Sheet) => {
      const x = find(d, b.key);
      if (x) x.text = text;
    };
    undoable('Your words are back', to(fromOf(b).join('. ')), to(was));
  };
  const keep = (text: string, k: string, go: (id: string) => void) => {
    read.add(text);
    const rest = unread.filter((x) => x !== k);
    if (rest.length) go(rest[0]!);
    else say('That was the last one. Every reworded line is read');
  };
  const goRef = useRef<(id: string) => void>(() => {});
  const bringBack = (k: Kind, entry: string, f: { id: string; text: string }) =>
    change((d) => {
      const line = { key: `${entry}.${fresh()}`, text: f.text, sources: [f.id] },
        e = d[k].find((x) => x.id === entry);
      if (e) e.bullets.push(line);
      else d[k].push({ id: entry, bullets: [line] });
    });
  const bringEntry = (k: Kind, e: Profile['projects'][number]) =>
    change((d) => {
      d[k] = [
        ...d[k].filter((x) => x.id !== e.id),
        {
          id: e.id,
          bullets: e.bullets.map((b) => ({ key: `${e.id}.${fresh()}`, text: b.text, sources: [b.id] })),
        },
      ];
    });

  // ---- the notes
  const own = (from: string[]) =>
    from.map((t, i) => (
      <p className="own" key={t}>
        <span data-end={`from:${i}`}>{t}</span>
      </p>
    ));
  const bad = (x: Past) => <p className="said no">{x.say}.</p>;
  const lineNote = (k: Kind, entry: string, b: Line): ReactNode => {
    const x = past.get(b.key),
      isNew = unread.includes(b.key),
      from = fromOf(b),
      q = x || isNew ? undefined : askOf(entry, b);
    return (
      <>
        {x && bad(x)}
        {own(from)}
        <p className="said">
          {asIs(b)
            ? 'Word for word from your resume'
            : isNew
              ? 'Your words. The line was reworded for this job'
              : 'Your words, on your resume'}
        </p>
        {gone.includes(b.key) && <p className="said no">The page is full, so the PDF leaves this line out.</p>}
        <div className="line">
          {isNew && (
            <button className="button slim on" onClick={() => keep(b.text, b.key, goRef.current)}>
              Keep the new line
            </button>
          )}
          {!asIs(b) && from.length > 0 && (
            <button className="button slim" onClick={() => (q?.back ? putBack(k, entry, b, q.back) : myWords(b))}>
              Use my words
            </button>
          )}
          <ChangeIt id={b.key} />
          <button className="button slim plain" onClick={() => takeOut(k, entry, b)}>
            Take it out
          </button>
        </div>
        {q && <Explain key={b.key} k={`${id}:${b.key}`} x={q} mine={backUp} profile={latest} />}
        <LineProof facts={b.sources} mine={mine} here={proofOf(b.key)} changed={changedOf(b)} />
      </>
    );
  };
  const exact = (
    <p className="said">
      Copied exactly. <Link href="/resume">Change it on your resume</Link>
    </p>
  );
  const bullet = (k: Kind, entry: string, title: string, b: Line, j: number) => {
    const mark: Mark | null = past.has(b.key)
      ? { text: 'Goes past your resume', kind: 'no' }
      : gone.includes(b.key)
        ? { text: 'Left out of the PDF', kind: 'no' }
        : unread.includes(b.key)
          ? { text: 'Reworded', kind: 'open' }
          : proofOf(b.key).some((x) => x.broken)
            ? { text: 'A link stopped working', kind: 'no' }
            : changedOf(b).some((x) => x.moved)
              ? { text: 'You changed this line since', kind: 'open' }
              : waiting.includes(b.key)
                ? { text: 'You may be asked about this' }
                : proofOf(b.key)[0]
                  ? { text: proofOf(b.key)[0]!.label }
                  : null;
    return (
      <Spot
        key={b.key}
        as="li"
        id={b.key}
        line={b.key}
        className={gone.includes(b.key) ? 'gone' : ''}
        mark={mark}
        note={lineNote(k, entry, b)}
      >
        <Words
          id={b.key}
          label={`${title}, line ${j + 1}`}
          value={b.text}
          set={(text) => {
            put(b.key, text);
            byHand(b.key);
          }}
          done={(was) => {
            if (!b.text.trim()) takeOut(k, entry, b, was);
            else read.add(b.text);
          }}
          hint="Leave it empty to take this line out"
        />
      </Spot>
    );
  };
  const section = (k: Kind) => {
    const out = p[k].filter((x) => x.bullets.length && !s[k].some((e) => e.id === x.id));
    if (!s[k].length && !out.length) return null;
    return (
      <>
        <Spot
          id={`all:${k}`}
          mark={out.length ? { text: `${out.map((x) => x.title).join(', ')} left out`, tab: true } : null}
          note={
            out.length > 0 && (
              <>
                <p className="said">Not on this page</p>
                {out.map((x) => (
                  <div key={x.id} className="line">
                    <b>{[x.title, x.org].filter(Boolean).join(', ')}</b>
                    <button className="button slim" onClick={() => bringEntry(k, x)}>
                      Bring back {x.title}
                    </button>
                  </div>
                ))}
              </>
            )
          }
        >
          <h2>{NAMES[k]}</h2>
        </Spot>
        {s[k].map((e) => {
          const src = p[k].find((x) => x.id === e.id)!,
            used = new Set(e.bullets.flatMap((b) => b.sources)),
            left = src.bullets.filter((b) => !used.has(b.id));
          return (
            <div key={e.id} className="job-entry">
              <Spot
                id={`head:${e.id}`}
                mark={left.length ? { text: `${count(left.length, 'line')} left out` } : null}
                note={
                  <>
                    {left.length > 0 && (
                      <ul className="left">
                        {left.map((f) => (
                          <li key={f.id}>
                            <span className="own">{f.text}</span>
                            <button className="button slim" onClick={() => bringBack(k, e.id, f)}>
                              Bring it back
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {exact}
                    {k === 'projects' && (
                      <button
                        className="button slim plain"
                        onClick={() => {
                          const at = s[k].findIndex((x) => x.id === e.id);
                          undoable(
                            `${src.title} left out`,
                            (d) => {
                              d[k] = d[k].filter((x) => x.id !== e.id);
                            },
                            (d) => {
                              d[k].splice(at, 0, e);
                            },
                          );
                        }}
                      >
                        Leave out {src.title}
                      </button>
                    )}
                  </>
                }
              >
                <div className="cv-pair" tabIndex={0} role="group" data-focus aria-label={`${src.title}, ${src.dates}`}>
                  <b data-end={`head:${e.id}`}>{[src.title, src.org].filter(Boolean).join(', ')}</b>
                  <i>{src.dates}</i>
                </div>
                {src.note && <i>{src.note}</i>}
              </Spot>
              <ul>{e.bullets.map((b, j) => bullet(k, e.id, src.title, b, j))}</ul>
            </div>
          );
        })}
      </>
    );
  };
  const outGroups = p.skills.filter((g) => g.items.every((x) => !shownSkills.has(x.toLowerCase()))),
    c = p.contact,
    start =
      broken[0] ??
      unread[0] ??
      asks.flatMap((a) => a.spots).find((x) => lines.some((l) => l.key === x)) ??
      lines[0]?.key ??
      null;
  const title = missing.length
    ? `${missing[0]!.title} is missing. Every job stays on a resume`
    : broken.length
      ? `${count(broken.length, 'line has', 'lines have')} lost ${broken.length === 1 ? 'its' : 'their'} proof`
      : unread.length
        ? `${count(unread.length, 'line is', 'lines are')} reworded. Read ${unread.length === 1 ? 'it' : 'them'} first`
        : read.ready
          ? 'Every line points to where it came from'
          : 'Your resume for this job';
  return (
    <Desk
      job={job}
      letter={false}
      title={title}
      bad={
        broken[0] ??
        (missing[0]
          ? s.experience.some((e) => e.id === missing[0]!.id)
            ? `head:${missing[0].id}`
            : 'all:experience'
          : null)
      }
      full={
        fit.never
          ? 'This is too much for one page. Take something out, then it will save.'
          : gone.length > 0 &&
            `It’s too long for one page, so the PDF leaves out ${count(gone.length, 'line').toLowerCase()}. Take out what matters least to choose for yourself.`
      }
      start={start}
      asks={asks}
      off={off}
      lacks={lacks}
      threads={threads}
      past={new Map([...past].map(([k, v]) => [k, v.words]))}
      saving={saving}
      again={
        <>
          {waiting.length > 0 && !unread.length && (
            <button className="button plain" onClick={() => goRef.current(waiting[0]!)}>
              Be ready to explain {waiting.length === 1 ? 'one line' : `${waiting.length} lines`}
            </button>
          )}
          {backUp.notes.length > 0 && (
            <Link className="button plain" href={`/write/${id}?notes=1`}>
              Interview notes
            </Link>
          )}
          {again(saving)}
        </>
      }
      main={(go) => {
        goRef.current = go;
        return unread.length ? (
          <button className="button main-action" onClick={() => go(unread[0]!)}>
            Read {unread.length === 1 ? 'the new line' : `${unread.length} new lines`}
          </button>
        ) : (
          <GetPdf flush={saving.flush} href={`/api/jobs/${id}/resume/pdf`} />
        );
      }}
    >
      <div
        className="cv"
        data-edge
        ref={page}
        role="group"
        aria-label={`${c.name}’s resume`}
        style={{ '--size': fit.size } as React.CSSProperties}
      >
        <div className="cv-in">
          <Spot
            id="top"
            mark={
              !s.summary && !summing
                ? {
                    text: 'Add a summary',
                    tab: true,
                    go: () => {
                      setSumming(true);
                      goRef.current('summary');
                    },
                  }
                : null
            }
          >
            <p className="name">{c.name}</p>
            <p className="contact">{[c.location, c.phone, c.email, ...c.links].filter(Boolean).join(' • ')}</p>
          </Spot>
          {(s.summary || summing) && (
            <>
              <h2>Summary</h2>
              <Spot
                id="summary"
                mark={
                  past.has('summary')
                    ? { text: 'Goes past your resume', kind: 'no' }
                    : unread.includes('summary')
                      ? { text: 'New', kind: 'open' }
                      : null
                }
                note={
                  <>
                    {past.has('summary') && bad(past.get('summary')!)}
                    {p.summary && own([p.summary])}
                    <p className="said">
                      {p.summary ? 'Your words, on your resume' : 'Your resume has no summary to compare this with.'}
                    </p>
                    <div className="line">
                      {unread.includes('summary') && (
                        <button className="button slim on" onClick={() => keep(s.summary, 'summary', goRef.current)}>
                          Keep it
                        </button>
                      )}
                      {p.summary && p.summary !== s.summary && (
                        <button className="button slim" onClick={() => change((d) => void (d.summary = p.summary))}>
                          Use my words
                        </button>
                      )}
                      <ChangeIt id="summary" />
                      <button
                        className="button slim plain"
                        onClick={() => {
                          const was = s.summary;
                          setSumming(false);
                          if (was)
                            undoable(
                              'Summary taken out',
                              (d) => void (d.summary = ''),
                              (d) => void (d.summary = was),
                            );
                        }}
                      >
                        Take it out
                      </button>
                    </div>
                  </>
                }
              >
                <p>
                  <Words
                    id="summary"
                    label="Summary"
                    value={s.summary}
                    set={(t) => {
                      change((d) => void (d.summary = t));
                      byHand('summary');
                    }}
                    done={() => (s.summary.trim() ? read.add(s.summary) : setSumming(false))}
                    hint="One or two sentences about you"
                  />
                </p>
              </Spot>
            </>
          )}
          {p.education.length > 0 && <h2>Education</h2>}
          {p.education.map((e) => (
            <Spot
              key={e.id}
              id={e.id}
              className="job-entry"
              note={
                <>
                  {own([[e.degree, e.dates].filter(Boolean).join(', ')])}
                  {exact}
                </>
              }
            >
              <div className="cv-pair" tabIndex={0} role="group" data-focus aria-label={`${e.degree}, ${e.dates}`}>
                <b data-end={e.id}>{e.degree}</b>
                <i>{e.dates}</i>
              </div>
              <i>{e.school}</i>
              {e.details.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </Spot>
          ))}
          {(groups.length > 0 || outGroups.length > 0) && (
            <Spot
              id="all:skills"
              mark={
                outGroups.length ? { text: `${outGroups.map((g) => g.group).join(', ')} left out`, tab: true } : null
              }
              note={
                outGroups.length > 0 &&
                outGroups.map((g) => (
                  <div key={g.group}>
                    <p className="own">
                      {g.group}: {g.items.join(', ')}
                    </p>
                    <button
                      className="button slim"
                      onClick={() => change((d) => void d.skills.push(structuredClone(g)))}
                    >
                      Bring back {g.group}
                    </button>
                  </div>
                ))
              }
            >
              <h2>Technical skills</h2>
            </Spot>
          )}
          {groups.map((g, i) => {
            const k = `skills.${i}`,
              x = past.get(k),
              left = g.own.filter((y) => !shownSkills.has(y.toLowerCase())),
              put = (items: string[]) => change((d) => void (d.skills[i]!.items = items));
            return (
              <Spot
                key={k}
                id={k}
                mark={
                  x
                    ? { text: 'Goes past your resume', kind: 'no' }
                    : left.length
                      ? { text: `${left.join(', ')} left out` }
                      : null
                }
                note={
                  <>
                    {x &&
                      bad({
                        ...x,
                        say: `${x.words.map((w) => `“${w}”`).join(' and ')} ${x.words.length === 1 ? 'isn’t one' : 'aren’t'} of your skills`,
                      })}
                    {own([g.own.join(', ')])}
                    <p className="said">Your skills, on your resume</p>
                    <div className="line">
                      {left.map((y) => (
                        <button
                          key={y}
                          className="button slim"
                          onClick={() => put([...g.items.filter((z) => z.trim()), y])}
                        >
                          Bring back {y}
                        </button>
                      ))}
                      {x && (
                        <button
                          className="button slim"
                          onClick={() => {
                            const was = g.items;
                            undoable(
                              'Your skills are back',
                              (d) => void (d.skills[i]!.items = g.own),
                              (d) => void (d.skills[i]!.items = was),
                            );
                          }}
                        >
                          Use my words
                        </button>
                      )}
                      <ChangeIt id={k} />
                    </div>
                  </>
                }
              >
                <p>
                  <b>{g.group}:</b>{' '}
                  <Words
                    id={k}
                    label={g.group}
                    value={g.items.join(', ')}
                    set={(t) => put(t.split(', '))}
                    hint="Skills, separated by commas"
                  />
                </p>
              </Spot>
            );
          })}
          {section('projects')}
          {section('experience')}
        </div>
      </div>
    </Desk>
  );
}
/** Saves the last edit first, so it is always in the file. */
export function GetPdf({ flush, href }: { flush: () => Promise<unknown>; href: string }) {
  const [busy, set] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => set(false), 4000);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <button
      className="button main-action"
      aria-disabled={busy}
      onClick={() => {
        if (busy) return;
        set(true);
        void flush().then(
          () => location.assign(href),
          () => set(false),
        );
      }}
    >
      <Download size={16} aria-hidden />
      {busy ? 'Making your PDF' : 'Download PDF'}
    </button>
  );
}
