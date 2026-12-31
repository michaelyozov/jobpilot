'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, take, type Job, type Me, type MyLetter, type MyResume } from '../lib/api.ts';
import { Bar } from './Bar.tsx';
import { Wait } from './Resume.tsx';

type Resume = NonNullable<MyResume['resume']>;
type Draft = Resume['draft'];
type Letter = NonNullable<MyLetter['letter']>;
/** Saves a moment after typing stops. `flush` saves right now. */
function useAutosave<T>(value: T, put: (v: T) => Promise<unknown>) {
  const [state, set] = useState<'saved' | 'waiting' | 'failed'>('saved'),
    [problem, setProblem] = useState(''),
    latest = useRef(value),
    done = useRef(value),
    line = useRef<Promise<unknown>>(Promise.resolve()),
    save = useRef(put);
  latest.current = value;
  save.current = put;
  const flush = useCallback(() => {
    const next = line.current
      .catch(() => {})
      .then(async () => {
        if (done.current === latest.current) return;
        const v = latest.current;
        try {
          await save.current(v);
          done.current = v;
          if (latest.current === v) set('saved');
        } catch (e) {
          set('failed');
          setProblem((e as Error).message);
          throw e;
        }
      });
    line.current = next;
    return next;
  }, []);
  useEffect(() => {
    if (value === done.current) return;
    set('waiting');
    const t = setTimeout(() => void flush().catch(() => {}), 800);
    return () => clearTimeout(t);
  }, [value, flush]);
  useEffect(() => {
    if (state === 'saved') return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', stop);
    return () => removeEventListener('beforeunload', stop);
  }, [state]);
  return { state, problem, flush };
}
function Paper({ src, stamp }: { src: string; stamp: number }) {
  const box = useRef<HTMLDivElement>(null),
    [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const e = box.current;
    if (!e) return;
    const o = new ResizeObserver(() => {
      const s = getComputedStyle(e);
      setFit(Math.min(1, (e.clientWidth - parseFloat(s.paddingLeft) * 2) / 816));
    });
    o.observe(e);
    return () => o.disconnect();
  }, []);
  return (
    <div className="paper" ref={box} tabIndex={0} role="region" aria-label="Paper preview">
      <div style={{ height: 1056 * fit, width: 816 * fit, margin: '0 auto' }}>
        <iframe
          key={stamp}
          title="How it looks on paper"
          src={`${src}?v=${stamp}`}
          sandbox=""
          style={{ transform: `scale(${fit})` }}
        />
      </div>
    </div>
  );
}
const save = (state: string, problem: string) => (
  <span role="status" className={state === 'failed' ? 'alert small' : 'muted small'}>
    {state === 'saved' ? 'Saved' : state === 'waiting' ? 'Saving' : problem}
  </span>
);

export function Write({
  job,
  me,
  letter: isLetter,
  resume: r0,
  first,
}: {
  job: Job;
  me: Me;
  letter: boolean;
  resume: MyResume | null;
  first: MyLetter | null;
}) {
  const client = useQueryClient(),
    id = String(job.id),
    key = [isLetter ? 'letter' : 'resume', id],
    what = isLetter ? 'cover letter' : 'resume';
  const q = useQuery<MyResume | MyLetter>({
      queryKey: key,
      queryFn: () =>
        isLetter
          ? take(api.jobs[':id'].letter.$get({ param: { id } }))
          : take(api.jobs[':id'].resume.$get({ param: { id } })),
      initialData: (isLetter ? first : r0)!,
      refetchInterval: (x) => (x.state.data?.work?.state === 'running' ? 1500 : false),
      refetchOnWindowFocus: false,
    }),
    d = q.data,
    running = d.work?.state === 'running';
  const make = useMutation({
    mutationFn: () =>
      isLetter
        ? take(api.jobs[':id'].letter.$post({ param: { id } }))
        : take(api.jobs[':id'].resume.$post({ param: { id } })),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const wrong = make.error?.message ?? (d.work?.state === 'failed' ? d.work.problem : null),
    mine = 'resume' in d ? d.resume : d.letter;
  const again = (
    <button
      className="button"
      disabled={make.isPending}
      onClick={() => {
        if (confirm(`Write a new ${what}? Your edits to this one will be replaced.`)) make.mutate();
      }}
    >
      Write it again
    </button>
  );
  const head = (
    <>
      <Link className="link line small" href={`/jobs/${id}`}>
        <ArrowLeft size={15} aria-hidden />
        Back to the job
      </Link>
      <div>
        <h1>{job.title}</h1>
        <p className="muted">{job.company}</p>
      </div>
      <nav className="tabs" aria-label="What to write">
        <Link href={`/write/${id}`} aria-current={!isLetter ? 'page' : undefined}>
          Resume
        </Link>
        <Link href={`/write/${id}?letter=1`} aria-current={isLetter ? 'page' : undefined}>
          Cover letter
        </Link>
      </nav>
      {wrong && !running && (
        <p className="problem" role="alert">
          {wrong}
        </p>
      )}
    </>
  );
  if (running)
    return (
      <>
        <Bar me={me} />
        <main className="page">
          {head}
          <Wait since={d.work!.startedAt}>Writing your {what}</Wait>
        </main>
      </>
    );
  if (!mine)
    return (
      <>
        <Bar me={me} />
        <main className="page">
          {head}
          <div className="stack narrow">
            <p className="lead">
              {isLetter
                ? 'A short letter from the lines on your resume. Every claim shows which line it came from.'
                : 'One page for this job, using only the lines on your resume. You can change every word.'}
            </p>
            <button className="button main-action big" disabled={make.isPending} onClick={() => make.mutate()}>
              Write my {what}
            </button>
          </div>
        </main>
      </>
    );
  return (
    <>
      <Bar me={me} />
      <main className="write">
        {'resume' in d ? (
          <EditResume key={d.resume!.updatedAt + d.work?.startedAt} r={d.resume!} id={id} head={head} again={again} />
        ) : (
          <EditLetter key={`l${d.work?.startedAt}`} l={d.letter!} id={id} head={head} again={again} />
        )}
      </main>
    </>
  );
}
interface Common {
  id: string;
  head: React.ReactNode;
  again: React.ReactNode;
}
function Tools({
  get,
  name,
  again,
  state,
  problem,
}: {
  get: () => void;
  name: string;
  again: React.ReactNode;
  state: string;
  problem: string;
}) {
  return (
    <div className="line">
      <button className="button main-action" onClick={get}>
        <Download size={16} aria-hidden />
        {name}
      </button>
      {again}
      {save(state, problem)}
    </div>
  );
}
function EditResume({ r, id, head, again }: Common & { r: Resume }) {
  const [d, set] = useState<Draft>(r.draft),
    [said, setSaid] = useState({ cut: r.cut, warnings: r.warnings }),
    [stamp, setStamp] = useState(0);
  const { state, problem, flush } = useAutosave(d, async (v) => {
    setSaid(await take(api.jobs[':id'].resume.$put({ param: { id }, json: v })));
    setStamp((n) => n + 1);
  });
  const change = (f: (d: Draft) => void) => {
      const n = structuredClone(d);
      f(n);
      set(n);
    },
    warn = (where: string) => said.warnings.filter((w) => w.where === where).map((w) => w.problem);
  const part = (k: 'projects' | 'experience', title: string) => (
    <section className="part">
      <h2>{title}</h2>
      {d[k].map((e, i) => {
        const src = r.profile[k].find((x) => x.id === e.id)!,
          used = new Set(e.bullets.flatMap((b) => b.sources)),
          out = src.bullets.filter((b) => !used.has(b.id));
        return (
          <div key={e.id} className="entry">
            <div className="line">
              <b>{[src.title, src.org].filter(Boolean).join(', ')}</b>
              {k === 'projects' && (
                <button
                  className="link small push"
                  onClick={() =>
                    change((n) => {
                      n[k].splice(i, 1);
                    })
                  }
                >
                  Leave out
                </button>
              )}
            </div>
            {e.bullets.map((b, j) => {
              const from = src.bullets.filter((f) => b.sources.includes(f.id)).map((f) => f.text),
                w = warn(`${e.id}.${j}`);
              return (
                <div key={j} className="written">
                  <textarea
                    rows={1}
                    aria-label={`${src.title}, line ${j + 1}`}
                    value={b.text}
                    onChange={(x) =>
                      change((n) => {
                        n[k][i]!.bullets[j]!.text = x.target.value;
                      })
                    }
                  />
                  <button
                    className="icon"
                    aria-label={`Remove line ${j + 1} of ${src.title}`}
                    onClick={() =>
                      change((n) => {
                        n[k][i]!.bullets.splice(j, 1);
                      })
                    }
                  >
                    <X size={16} aria-hidden />
                  </button>
                  {w.length > 0 ? (
                    <small className="warn">Goes past your resume: {w.join(', ')}</small>
                  ) : (
                    from.join() !== b.text && (
                      <small>
                        From: {from.join(' … ')}{' '}
                        <button
                          className="link"
                          onClick={() =>
                            change((n) => {
                              n[k][i]!.bullets[j]!.text = from.join('. ');
                            })
                          }
                        >
                          Use my words
                        </button>
                      </small>
                    )
                  )}
                </div>
              );
            })}
            {out.length > 0 && (
              <ul className="left-out">
                {out.map((f) => (
                  <li key={f.id}>
                    {f.text}
                    <button
                      className="link"
                      onClick={() =>
                        change((n) => {
                          n[k][i]!.bullets.push({ text: f.text, sources: [f.id] });
                        })
                      }
                    >
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {r.profile[k]
        .filter((x) => x.bullets.length && !d[k].some((e) => e.id === x.id))
        .map((x) => (
          <button
            key={x.id}
            className="button slim plain add-more"
            onClick={() =>
              change((n) => {
                n[k].push({ id: x.id, bullets: x.bullets.map((b) => ({ text: b.text, sources: [b.id] })) });
              })
            }
          >
            Add {x.title}
          </button>
        ))}
    </section>
  );
  const extra = said.warnings.filter((w) => !/\.\d+$/.test(w.where) && w.where !== 'summary');
  return (
    <>
      <div className="write-left">
        {head}
        <Tools
          get={() =>
            void flush().then(
              () => location.assign(`/api/jobs/${id}/resume/pdf`),
              () => {},
            )
          }
          name="Download PDF"
          again={again}
          state={state}
          problem={problem}
        />
        {said.cut > 0 && (
          <p className="problem">
            It’s too long for one page, so the PDF leaves out {said.cut} {said.cut === 1 ? 'line' : 'lines'}. Remove
            what matters least to choose for yourself.
          </p>
        )}
        {extra.map((w) => (
          <p key={w.where + w.problem} className="problem">
            {w.problem[0]!.toUpperCase() + w.problem.slice(1)}.
          </p>
        ))}
        <section className="part">
          <label className="field">
            Summary, if you want one
            <textarea
              rows={2}
              value={d.summary}
              onChange={(e) =>
                change((n) => {
                  n.summary = e.target.value;
                })
              }
            />
          </label>
          {warn('summary').length > 0 && (
            <small className="alert">Goes past your resume: {warn('summary').join(', ')}</small>
          )}
        </section>
        {part('projects', 'Projects')}
        {part('experience', 'Experience')}
        <section className="part">
          <h2>Skills</h2>
          {d.skills.map((g, i) => (
            <label key={i} className="field">
              {g.group}
              <input
                value={g.items.join(', ')}
                onChange={(e) =>
                  change((n) => {
                    n.skills[i]!.items = e.target.value.split(', ');
                  })
                }
              />
            </label>
          ))}
        </section>
      </div>
      <Paper src={`/api/jobs/${id}/resume/preview`} stamp={stamp} />
    </>
  );
}
function EditLetter({ l, id, head, again }: Common & { l: Letter }) {
  const [d, set] = useState({ greeting: l.greeting, paragraphs: l.paragraphs, closing: l.closing }),
    [stamp, setStamp] = useState(0),
    { state, problem, flush } = useAutosave(d, async (json) => {
      await take(api.jobs[':id'].letter.$put({ param: { id }, json }));
      setStamp((n) => n + 1);
    });
  return (
    <>
      <div className="write-left">
        {head}
        <Tools
          get={() =>
            void flush().then(
              () => location.assign(`/api/jobs/${id}/letter/pdf`),
              () => {},
            )
          }
          name="Download PDF"
          again={again}
          state={state}
          problem={problem}
        />
        <section className="part">
          <label className="field">
            Greeting
            <input value={d.greeting} onChange={(e) => set({ ...d, greeting: e.target.value })} />
          </label>
          {d.paragraphs.map((x, i) => (
            <label key={i} className="field">
              Paragraph {i + 1}
              <textarea
                value={x}
                onChange={(e) => set({ ...d, paragraphs: d.paragraphs.map((y, n) => (n === i ? e.target.value : y)) })}
              />
            </label>
          ))}
          <label className="field">
            Ending
            <input value={d.closing} onChange={(e) => set({ ...d, closing: e.target.value })} />
          </label>
        </section>
        <section className="part">
          <h2>Where each claim came from</h2>
          <ul className="proofs">
            {l.proof.map((x) => (
              <li key={x.text}>
                {x.text}
                <span>Your resume: {x.from.join('. ')}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <Paper src={`/api/jobs/${id}/letter/preview`} stamp={stamp} />
    </>
  );
}
