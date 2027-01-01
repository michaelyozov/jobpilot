'use client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, take, type Job, type JobCard, type Me } from '../lib/api.ts';
import { ago, age, day, daysTo } from '../lib/words.ts';
import { arrive, Logo, tint } from './Logo.tsx';
import {
  Judge,
  Marked,
  plan,
  rowEnd,
  rowLinks,
  rowMark,
  RowNote,
  Side,
  slug,
  wordsOf,
  type FactKey,
  type Reason,
} from './Match.tsx';
import { Threads, type Link } from './Thread.tsx';
import { questionFor, ReasonNote, useAnswer, type Told } from './Verdict.tsx';
import { Report } from './Report.tsx';
import { Says } from './Says.tsx';
import '../theme/job.css';

const FACTS = [
  ['pay', 'Pay'],
  ['deadline', 'Closes'],
  ['term', 'Term'],
  ['length', 'Length'],
  ['work', 'Work type'],
] as const;
const GUESS = { lower: 'probably lower than most', typical: 'probably typical', higher: 'probably higher than most' };
const NOBODY: Me = null;

/** One line of the sheet: their words on the paper, yours in the margin beside it. */
function Beside({
  children,
  yours,
  lights,
  note,
  as: As = 'div',
  className,
}: {
  children: ReactNode;
  yours?: ReactNode;
  lights?: string;
  note?: string;
  as?: 'div' | 'li';
  className?: string;
}) {
  return (
    <As className={className ? `beside ${className}` : 'beside'} data-lights={lights}>
      <div className="theirs" data-edge>
        {children}
      </div>
      <div className="yours" id={note}>
        {yours}
      </div>
    </As>
  );
}
const Head = ({ j, place }: { j: JobCard; place: ReactNode }) => {
  const logo = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => arrive(j.id, logo.current?.querySelector<HTMLElement>('.logo') ?? null), [j.id]);
  return (
    <>
      <div className="who">
        <span ref={logo}>
          <Logo src={j.logo} name={j.company} size={48} />
        </span>
        <b>{j.company}</b>
        <span className="place">{place}</span>
      </div>
      <h1 id="job-title">{j.title}</h1>
    </>
  );
};
const where = (j: JobCard) => j.locations.join(' or ') || 'Place not stated';
/** The same page with only what the list knows, so a click never waits for the network. */
export function JobWait({ card }: { card: JobCard }) {
  const t = tint(card.hue);
  return (
    <article style={t.style} className={`sheet ${t.className ?? ''}`} aria-busy="true" aria-labelledby="job-title">
      <Beside className="top">
        <Head j={card} place={where(card)} />
        <div className="hold" aria-hidden>
          <i />
          <i />
          <i />
          <i />
        </div>
      </Beside>
    </article>
  );
}
/**
 * One job as a sheet of paper. The post is on the page, the person's own lines are in the margin, and threads join the
 * two. `lit` is the end to show strongly. Without `me` it is only the post, for people who aren't signed in yet.
 */
export function JobView({
  job: j,
  me = NOBODY,
  also,
  lit: asked = null,
  light = () => {},
}: {
  job: Job;
  me?: Me;
  also?: ReactNode;
  lit?: string | null;
  light?: (end: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null),
    [told, setTold] = useState<Record<string, Told>>({}),
    sheet = useRef<HTMLElement>(null),
    { data } = useQuery({ queryKey: ['setup'], queryFn: () => take(api.setup.$get()), enabled: !!me }),
    setup = data?.setup ?? null,
    { save, say } = useAnswer(),
    t = tint(j.hue),
    left = j.deadline ? daysTo(j.deadline) : null,
    p = plan(
      j,
      Object.values(told).map((x) => x.reason),
    );

  const answer = async (r: Reason, change: Parameters<typeof save>[0], said: string) => {
    const key = slug(r);
    setTold((all) => ({ ...all, [key]: { reason: r, said, was: null } }));
    light(key);
    // The button that was pressed is gone now, so the keyboard goes to the words it was about.
    requestAnimationFrame(() =>
      sheet.current?.querySelector<HTMLElement>(`[role="button"][data-end="${CSS.escape(key)}"]`)?.focus({
        preventScroll: true,
      }),
    );
    try {
      const was = await save(change);
      setTold((all) => ({ ...all, [key]: { reason: r, said, was } }));
    } catch (e) {
      forget(key);
      say(`That didn’t save. ${(e as Error).message}`);
    }
  };
  const forget = (key: string) => setTold(({ [key]: _, ...rest }) => rest);
  const again = async (r: Reason) => {
    const before = told[slug(r)];
    if (!before?.was) return;
    forget(slug(r));
    try {
      await save(before.was);
    } catch (e) {
      setTold((all) => ({ ...all, [slug(r)]: before }));
      say(`That didn’t change. ${(e as Error).message}`);
    }
  };
  const note = (r: Reason) => (
    <ReasonNote key={slug(r)} reason={r} job={j.id} me={setup} told={told[slug(r)]} answer={answer} again={again} />
  );
  /** "Proficient in French and English" is two reasons and one question. The second one points at the first. */
  const asks = (r: Reason) => (setup && r.answer === 'ask' && !told[slug(r)] ? questionFor(r, setup)?.ask : undefined),
    leader = (r: Reason, all: Reason[]) => {
      const q = asks(r);
      return (q && all.find((x) => asks(x) === q)) || r;
    },
    notes = (all: Reason[]) => all.filter((r) => leader(r, all) === r).map(note);

  const first = p.reasons[0],
    lit =
      open ??
      asked ??
      (first ? slug(first) : (p.rows.map((r) => (r.row.proof.length ? rowEnd(r.i) : null)).find(Boolean) ?? null)),
    show = (end: string | null | undefined) => {
      if (!end || end === lit) return;
      setOpen(null);
      light(end);
    };
  const state = (r: Reason): Link['state'] => (r.answer === 'no' ? 'broken' : told[slug(r)] ? 'solid' : 'loose'),
    ties = (r: Reason, all = [r]): Link => ({ from: slug(r), to: `note ${slug(leader(r, all))}`, state: state(r) }),
    links: Link[] = !me
      ? open
        ? [{ from: open, to: `${open} source`, state: 'solid' }]
        : []
      : [
          ...(open ? [{ from: open, to: `${open} source`, state: 'solid' } as const] : []),
          ...p.facts.map((f) => ties(f.reason)),
          ...p.own.flatMap((o) => o.reasons.map((r) => ties(r, o.reasons))),
          ...p.rows.flatMap((r) => [...r.reasons.map((x) => ties(x, r.reasons)), ...rowLinks(r)]),
        ];

  const docs = j.facts.documents.length
    ? {
        value: j.facts.documents.map((d) => d.value).join(', '),
        quote: [...new Set(j.facts.documents.map((d) => d.quote))].join(' … '),
      }
    : null;
  const facts = [
      ...FACTS.map(([k, name]) => ({ k: k as string, name, fact: j.facts[k] })),
      { k: 'documents', name: 'Send with it', fact: docs },
    ],
    shown = facts.find((f) => `fact ${f.k}` === open),
    onFact = (k: FactKey) => p.facts.find((f) => f.key === k)?.reason;
  const value = (k: string, v: string) =>
    k === 'deadline'
      ? `${day(v, true)}${left === 0 ? ', today' : left === 1 ? ', tomorrow' : left && left > 0 && left < 15 ? `, in ${left} days` : ''}`
      : v;
  const about = (r: Reason, text: string) => (
    <span data-end={slug(r)} data-lights={slug(r)} className={r.answer === 'ask' ? 'words ask' : 'words'}>
      {text}
    </span>
  );
  const must = p.rows.filter((r) => r.row.must || r.reasons.length),
    nice = p.rows.filter((r) => !must.includes(r));
  const rows = (all: typeof p.rows) => (
    <ul>
      {all.map((r, at) => (
        <Beside
          as="li"
          key={r.row.text}
          className="need"
          lights={r.reasons[0] ? slug(r.reasons[0]) : r.row.proof.length ? rowEnd(r.i) : undefined}
          note={`note-${r.i}`}
          yours={
            <>
              {notes(r.reasons)}
              <RowNote
                row={r.row}
                i={r.i}
                job={j.id}
                asked={r.reasons.length > 0}
                before={[...(all === nice ? must : []), ...all.slice(0, at)].map((x) => x.row)}
              />
            </>
          }
        >
          <p>
            <Marked
              text={r.row.text}
              stop={lit}
              marks={[
                ...r.reasons.map((x) => ({
                  id: slug(x),
                  spans: [wordsOf(r.row.text, x)],
                  note: `note-${r.i}`,
                  ask: x.answer === 'ask' && !told[slug(x)],
                })),
                rowMark(r),
              ]}
            />
          </p>
        </Beside>
      ))}
    </ul>
  );

  // Without anything lit yet, the first words still have to be reachable with Tab.
  useEffect(() => {
    const all = sheet.current?.querySelectorAll<HTMLElement>('.words[role="button"]');
    if (all?.length && ![...all].some((w) => w.tabIndex === 0)) all[0]!.tabIndex = 0;
  });
  return (
    <article
      ref={sheet}
      style={t.style}
      className={`sheet ${t.className ?? ''} ${me === NOBODY && !also ? 'alone' : ''}`}
      aria-labelledby="job-title"
      onPointerOver={(e) => {
        if (e.pointerType !== 'mouse') return;
        show((e.target as Element).closest<HTMLElement>('[data-lights]')?.dataset.lights);
      }}
      onClick={(e) => show((e.target as Element).closest<HTMLElement>('[data-lights]')?.dataset.lights)}
      onFocus={(e) => show((e.target as Element).closest<HTMLElement>('[data-lights]')?.dataset.lights)}
      onKeyDown={(e) => {
        const on = e.target as HTMLElement;
        if (!on.matches('.words[role="button"]')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          on.click();
        }
        const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!by) return;
        e.preventDefault();
        const all = [...sheet.current!.querySelectorAll<HTMLElement>('.words[role="button"]')],
          next = all[all.indexOf(on) + by];
        next?.focus({ preventScroll: true });
        next?.scrollIntoView({ block: 'nearest' });
      }}
    >
      <Threads links={links} lit={lit}>
        <Beside className="top" yours={also || me ? <Side job={j} me={me} year={setup?.year ?? null} /> : null}>
          <Head j={j} place={onFact('place') ? about(onFact('place')!, where(j)) : where(j)} />
          {also}
        </Beside>
        <Beside
          className="known"
          yours={
            <>
              {p.facts.map((f) => (
                <div key={slug(f.reason)} data-lights={slug(f.reason)}>
                  {note(f.reason)}
                </div>
              ))}
              {shown?.fact && (
                <p className="source" role="status">
                  <span data-end={`${open} source`}>
                    {/^Listed as/.test(shown.fact.quote) ? shown.fact.quote : <>The post says: “{shown.fact.quote}”</>}
                  </span>
                </p>
              )}
            </>
          }
        >
          <dl className="facts" aria-label="Facts">
            {facts.map(({ k, name, fact }) => {
              const r = k === 'term' || k === 'length' ? onFact(k) : undefined,
                id = `fact ${k}`;
              return (
                <div className="fact" key={k}>
                  <dt>{name}</dt>
                  {fact ? (
                    <dd>
                      <button
                        data-end={id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(open === id ? null : id);
                        }}
                        onFocus={(e) => e.stopPropagation()}
                        aria-expanded={open === id}
                        title="Show where this comes from"
                      >
                        {r ? about(r, value(k, fact.value)) : value(k, fact.value)}
                      </button>
                    </dd>
                  ) : (
                    <dd className="unknown">
                      {j.detail === 'read' ? 'Not stated' : j.detail === 'waiting' ? 'Not read yet' : 'See the post'}
                    </dd>
                  )}
                </div>
              );
            })}
          </dl>
        </Beside>
        {p.own.length > 0 && (
          <section aria-labelledby="decides">
            <Beside className="title">
              <h2 id="decides">What decides it</h2>
            </Beside>
            <ul>
              {p.own.map((o, i) => (
                <Beside
                  as="li"
                  key={o.quote}
                  className="need"
                  lights={slug(o.reasons[0]!)}
                  note={`own-${i}`}
                  yours={notes(o.reasons)}
                >
                  <p>
                    <Marked
                      text={o.quote}
                      stop={lit}
                      marks={o.reasons.map((r) => ({
                        id: slug(r),
                        spans: [wordsOf(o.quote, r)],
                        note: `own-${i}`,
                        ask: r.answer === 'ask' && !told[slug(r)],
                      }))}
                    />
                  </p>
                </Beside>
              ))}
            </ul>
          </section>
        )}
        {(must.length > 0 || p.judge.length > 0) && (
          <section aria-labelledby="asks">
            <Beside className="title">
              <h2 id="asks">What they ask for</h2>
            </Beside>
            {rows(must)}
            {nice.length > 0 && (
              <>
                <Beside className="title">
                  <h2>Good to have</h2>
                </Beside>
                {rows(nice)}
              </>
            )}
            {p.judge.length > 0 && (
              <Beside>
                <Judge rows={p.judge} open={!p.rows.length} />
              </Beside>
            )}
          </section>
        )}
        <section aria-labelledby="full">
          <Beside className="title">
            <h2 id="full">
              {j.post.length ? 'The full post' : j.detail === 'waiting' ? 'Not read yet' : 'We couldn’t read this one'}
            </h2>
          </Beside>
          <Beside>
            {j.post.length ? (
              <div className="post">
                {j.post.map((b, i) =>
                  b.kind === 'heading' ? (
                    <h3 key={i}>{b.text}</h3>
                  ) : b.kind === 'list' ? (
                    <ul key={i}>
                      {b.items.map((x, n) => (
                        <li key={n}>{x}</li>
                      ))}
                    </ul>
                  ) : (
                    <p key={i}>{b.text}</p>
                  ),
                )}
              </div>
            ) : (
              <p className="post">
                {j.detail === 'waiting'
                  ? 'Workterm hasn’t got to it yet. It usually takes a few minutes.'
                  : j.detail === 'blocked'
                    ? 'Their site only lets people read its posts. Open it, and check the year and the dates yourself.'
                    : 'Something went wrong on their site. Open the post there.'}
              </p>
            )}
          </Beside>
        </section>
        {j.says && (
          <section aria-labelledby="says">
            <Beside className="title">
              <h2 id="says">What this post says</h2>
            </Beside>
            <Beside>
              <Says says={j.says} />
            </Beside>
          </section>
        )}
        <Beside className="foot">
          <p>
            Competition: {GUESS[j.guess.level]}, but it’s a guess.
            {j.guess.reasons.map((r) => ` ${r.text}.`)}
          </p>
          {j.changes.length > 0 && (
            <ul className="changes">
              {j.changes.map((c) => (
                <li key={c.at + c.what}>
                  {day(c.at)}: {c.what}
                  {c.was ? ` was ${c.was}, now ${c.now ?? 'not stated'}` : c.now ? `. ${c.now}` : ''}
                </li>
              ))}
            </ul>
          )}
          <p suppressHydrationWarning>
            Posted {age(j.postedAt).replace('Today', 'today')}.{' '}
            {j.checkedAt ? `Checked ${ago(j.checkedAt)}` : 'Not checked yet'}. Found on{' '}
            {j.sources.map((s, i) => (
              <span key={s.name}>
                {i > 0 && ' and '}
                {s.credit ? (
                  <a href={s.credit} target="_blank" rel="noreferrer">
                    {s.name}
                  </a>
                ) : (
                  s.name
                )}
              </span>
            ))}
            {j.sources.some((s) => s.credit) && ' (CC BY 4.0)'}.
          </p>
          <Report key={j.id} job={j.id} />
        </Beside>
      </Threads>
    </article>
  );
}
