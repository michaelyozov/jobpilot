'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileUp, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import { api, take, type Profile, type Reading, type SavedProfile } from '../lib/api.ts';
import { useSay } from './Providers.tsx';

type Draft = Omit<Profile, 'education' | 'projects' | 'experience'> & {
  education: (Omit<Profile['education'][number], 'id'> & { id?: string })[];
  projects: Entry[];
  experience: Entry[];
};
type Entry = Omit<Profile['projects'][number], 'id' | 'bullets'> & {
  id?: string;
  bullets: { id?: string; text: string }[];
};
const EMPTY: Draft = {
  contact: { name: '', email: '', phone: '', location: '', links: [] },
  summary: '',
  education: [{ degree: '', school: '', dates: '', details: [] }],
  skills: [{ group: 'Skills', items: [] }],
  projects: [],
  experience: [],
};
const blank = (): Entry => ({ title: '', org: '', dates: '', note: '', bullets: [{ text: '' }] });

/** Add a resume, check every line that was read from it, and keep it up to date. */
export function Resume({
  saved: first,
  reading: started,
  next,
}: {
  saved: SavedProfile;
  reading: Reading;
  next: string | null;
}) {
  const client = useQueryClient(),
    [byHand, setByHand] = useState(false),
    [again, setAgain] = useState(false);
  const saved = useQuery({
    queryKey: ['profile'],
    queryFn: () => take(api.profile.$get()),
    initialData: first,
    staleTime: Infinity,
  }).data;
  const reading = useQuery({
    queryKey: ['reading'],
    queryFn: () => take(api.profile.reading.$get()),
    initialData: started,
    refetchInterval: (q) => (q.state.data?.state === 'running' ? 1500 : false),
  }).data;
  const drop = useMutation({
    mutationFn: () => take(api.profile.reading.$delete()),
    onSuccess: () => client.setQueryData(['reading'], null),
  });
  if (reading?.state === 'running') return <Wait since={reading.startedAt} />;
  if (reading?.state === 'done' && reading.read)
    return (
      <Edit
        key="read"
        start={reading.read.profile}
        version={saved?.version ?? 0}
        check={reading.read.unverified}
        next={next}
        fresh
        cancel={() => {
          drop.mutate();
          setAgain(false);
        }}
      />
    );
  if (saved && !again)
    return (
      <>
        <Edit key={saved.version} start={saved.profile} version={saved.version} check={[]} next={null} />
        {
          <p className="muted">
            Have a newer resume?{' '}
            <button className="link" onClick={() => setAgain(true)}>
              Read a new file
            </button>
          </p>
        }
      </>
    );
  if (byHand)
    return (
      <Edit
        key="hand"
        start={EMPTY}
        version={saved?.version ?? 0}
        check={[]}
        next={next}
        fresh
        cancel={() => setByHand(false)}
      />
    );
  return (
    <Upload
      problem={reading?.state === 'failed' ? reading.problem : null}
      byHand={() => setByHand(true)}
      cancel={saved ? () => setAgain(false) : null}
    />
  );
}
function Upload({
  problem,
  byHand,
  cancel,
}: {
  problem: string | null;
  byHand: () => void;
  cancel: (() => void) | null;
}) {
  const client = useQueryClient(),
    [text, setText] = useState(''),
    [over, setOver] = useState(false),
    [paste, setPaste] = useState(false);
  const send = useMutation({
    mutationFn: (form: { file: File } | { text: string }) => take(api.profile.read.$post({ form })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['reading'] }),
  });
  const dropped = (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const file = e.dataTransfer.files[0];
      if (file) send.mutate({ file });
    },
    wrong = send.error?.message ?? problem;
  return (
    <div className="stack upload">
      <p className="lead">
        Workterm reads your resume once. You check every line, and nothing goes on a resume later that isn’t in it.
      </p>
      {wrong && (
        <p className="problem" role="alert">
          {wrong}
        </p>
      )}
      <label
        className={over ? 'dropzone over' : 'dropzone'}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={dropped}
      >
        <FileUp size={28} aria-hidden />
        <b>{send.isPending ? 'Opening your file' : 'Drop your resume here, or choose a file'}</b>
        <span className="muted">PDF, Word or text, up to 5 MB</span>
        <input
          className="sr"
          type="file"
          accept=".pdf,.docx,.txt,.md"
          disabled={send.isPending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) send.mutate({ file });
            e.target.value = '';
          }}
        />
      </label>
      {paste ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate({ text });
          }}
        >
          <label className="field">
            Your resume
            <textarea rows={12} required autoFocus value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="line">
            <button className="button main-action" disabled={send.isPending}>
              Read this
            </button>
            <button type="button" className="button plain" onClick={() => setPaste(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="line">
          <button className="button" onClick={() => setPaste(true)}>
            Paste the words
          </button>
          <button className="button" onClick={byHand}>
            Type it in myself
          </button>
          {cancel && (
            <button className="button plain" onClick={cancel}>
              Keep the one I have
            </button>
          )}
        </div>
      )}
      <p className="small muted">
        The words are sent to Claude, the AI that sorts them into parts. The file itself isn’t kept.
      </p>
    </div>
  );
}
export function Wait({ since, children = 'Reading your resume' }: { since: string; children?: ReactNode }) {
  const [now, tick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((now - Date.parse(since)) / 1000));
  return (
    <div className="note wait" role="status">
      <span className="pulse" aria-hidden />
      <div>
        <b>{children}</b>
        <p suppressHydrationWarning>
          {s < 60 ? `${s} seconds so far. It usually takes under a minute.` : 'This is taking longer than usual.'} You
          can leave this page, and it will be here when you’re back.
        </p>
      </div>
    </div>
  );
}
function Edit({
  start,
  version,
  check,
  next,
  fresh = false,
  cancel,
}: {
  start: Draft;
  version: number;
  check: string[];
  next: string | null;
  fresh?: boolean;
  cancel?: () => void;
}) {
  const [d, set] = useState<Draft>(() => structuredClone(start)),
    [dirty, setDirty] = useState(false),
    say = useSay(),
    client = useQueryClient(),
    router = useRouter(),
    odd = new Set(check);
  const change = (f: (d: Draft) => void) => {
    const n = structuredClone(d);
    f(n);
    set(n);
    setDirty(true);
  };
  useEffect(() => {
    if (!dirty) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', stop);
    return () => removeEventListener('beforeunload', stop);
  }, [dirty]);
  const save = useMutation({
    mutationFn: () => take(api.profile.$put({ json: { version, profile: tidy(d) } })),
    onSuccess: async () => {
      setDirty(false);
      for (const k of ['me', 'job', 'jobs']) void client.invalidateQueries({ queryKey: [k] });
      say(fresh ? 'Saved. Jobs now show how you match' : 'Saved');
      await client.invalidateQueries({ queryKey: ['profile'] });
      await client.invalidateQueries({ queryKey: ['reading'] });
      if (fresh) router.push(next ?? '/jobs?sort=match');
    },
  });
  const left = [...odd].filter((x) => JSON.stringify(d).includes(JSON.stringify(x).slice(1, -1)));
  const line = (
    label: string,
    value: string,
    put: (d: Draft, v: string) => void,
    more: { hint?: string; required?: boolean; long?: boolean; hide?: boolean } = {},
  ) => {
    const flagged = !!value && [...odd].some((x) => value.includes(x)),
      Tag = more.long ? 'textarea' : 'input';
    return (
      <label className={flagged ? 'field check' : 'field'}>
        <span className={more.hide ? 'sr' : ''}>{label}</span>
        <Tag
          value={value}
          placeholder={more.hint}
          required={more.required}
          {...(more.long && { rows: 1 })}
          onChange={(e) => change((n) => put(n, e.target.value))}
        />
        {flagged && <small>Not word for word in your resume. Is it right?</small>}
      </label>
    );
  };
  const gone = (label: string, f: (d: Draft) => void) => (
      <button type="button" className="icon" aria-label={label} title={label} onClick={() => change(f)}>
        <X size={16} aria-hidden />
      </button>
    ),
    more = (label: string, f: (d: Draft) => void) => (
      <button type="button" className="button slim plain add-more" onClick={() => change(f)}>
        <Plus size={15} aria-hidden />
        {label}
      </button>
    );
  const entries = (k: 'projects' | 'experience', title: string, names: [string, string, string]) => (
    <section>
      <h2>{title}</h2>
      {d[k].map((e, i) => (
        <fieldset key={i} className="entry">
          <legend className="sr">{e.title || names[2]}</legend>
          <div className="fields">
            {line(
              names[0],
              e.title,
              (n, v) => {
                n[k][i]!.title = v;
              },
              { required: true },
            )}
            {line(names[1], e.org, (n, v) => {
              n[k][i]!.org = v;
            })}
            {line(
              'Dates',
              e.dates,
              (n, v) => {
                n[k][i]!.dates = v;
              },
              { hint: 'May 2026 to present' },
            )}
            {line('Tools used', e.note, (n, v) => {
              n[k][i]!.note = v;
            })}
          </div>
          <div className="bullets">
            <span className="small muted">What you did, one thing per line</span>
            {e.bullets.map((b, j) => (
              <div key={j}>
                {line(
                  `${e.title || names[2]}, line ${j + 1}`,
                  b.text,
                  (n, v) => {
                    n[k][i]!.bullets[j]!.text = v;
                  },
                  { long: true, hide: true },
                )}
                {gone(`Remove line ${j + 1}`, (n) => {
                  n[k][i]!.bullets.splice(j, 1);
                })}
              </div>
            ))}
          </div>
          <div className="line">
            {more('Add a line', (n) => {
              n[k][i]!.bullets.push({ text: '' });
            })}
            <button
              type="button"
              className="button slim plain danger push"
              onClick={() =>
                change((n) => {
                  n[k].splice(i, 1);
                })
              }
            >
              Remove {e.title || `this ${names[2].toLowerCase()}`}
            </button>
          </div>
        </fieldset>
      ))}
      {more(`Add a ${names[2].toLowerCase()}`, (n) => {
        n[k].push(blank());
      })}
    </section>
  );
  return (
    <form
      className="resume"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {fresh && !!check.length && (
        <p className="note">
          {left.length ? (
            <>
              <b>{left.length === 1 ? 'One part needs' : `${left.length} parts need`} a look.</b> They’re marked below,
              because they aren’t word for word in your resume.
            </>
          ) : (
            'You’ve checked everything that was marked.'
          )}
        </p>
      )}
      <section>
        <h2>About you</h2>
        <div className="fields">
          {line(
            'Name',
            d.contact.name,
            (n, v) => {
              n.contact.name = v;
            },
            { required: true },
          )}
          {line('Email', d.contact.email, (n, v) => {
            n.contact.email = v;
          })}
          {line('Phone', d.contact.phone, (n, v) => {
            n.contact.phone = v;
          })}
          {line(
            'Where you live',
            d.contact.location,
            (n, v) => {
              n.contact.location = v;
            },
            { hint: 'London, ON' },
          )}
        </div>
        {line(
          'Links, separated by commas',
          d.contact.links.join(', '),
          (n, v) => {
            n.contact.links = v.split(', ');
          },
          { hint: 'github.com/you' },
        )}
        {line(
          'Summary, if you use one',
          d.summary,
          (n, v) => {
            n.summary = v;
          },
          { long: true },
        )}
      </section>
      <section>
        <h2>Education</h2>
        {d.education.map((e, i) => (
          <fieldset key={i} className="entry">
            <legend className="sr">{e.school || 'School'}</legend>
            <div className="fields">
              {line(
                'Degree',
                e.degree,
                (n, v) => {
                  n.education[i]!.degree = v;
                },
                { hint: 'BSc in Computer Science' },
              )}
              {line('School', e.school, (n, v) => {
                n.education[i]!.school = v;
              })}
              {line(
                'Dates',
                e.dates,
                (n, v) => {
                  n.education[i]!.dates = v;
                },
                { hint: 'Sept 2025 to Apr 2029' },
              )}
            </div>
            {line(
              'Courses, awards and grades, one per line',
              e.details.join('\n'),
              (n, v) => {
                n.education[i]!.details = v.split('\n');
              },
              { long: true },
            )}
            <div className="line">
              <button
                type="button"
                className="button slim plain danger push"
                onClick={() =>
                  change((n) => {
                    n.education.splice(i, 1);
                  })
                }
              >
                Remove {e.school || 'this school'}
              </button>
            </div>
          </fieldset>
        ))}
        {more('Add a school', (n) => {
          n.education.push({ degree: '', school: '', dates: '', details: [] });
        })}
      </section>
      <section>
        <h2>Skills</h2>
        {d.skills.map((g, i) => (
          <div key={i} className="skill-line">
            {line(
              'Group',
              g.group,
              (n, v) => {
                n.skills[i]!.group = v;
              },
              { hint: 'Languages' },
            )}
            {line('Skills, separated by commas', g.items.join(', '), (n, v) => {
              n.skills[i]!.items = v.split(', ');
            })}
            {gone(`Remove ${g.group || 'this group'}`, (n) => {
              n.skills.splice(i, 1);
            })}
          </div>
        ))}
        {more('Add a group', (n) => {
          n.skills.push({ group: '', items: [] });
        })}
      </section>
      {entries('projects', 'Projects', ['Project', 'For', 'Project'])}
      {entries('experience', 'Experience', ['Role', 'Employer', 'Job'])}
      <div className="save-bar">
        {save.isError && (
          <p className="problem" role="alert">
            {save.error.message}
          </p>
        )}
        <button className="button main-action" disabled={save.isPending || (!fresh && !dirty)}>
          {fresh ? 'This is all true, save it' : 'Save changes'}
        </button>
        {cancel && (
          <button type="button" className="button plain" onClick={cancel}>
            Start over
          </button>
        )}
        {!fresh && !dirty && <span className="muted small">Everything is saved</span>}
      </div>
    </form>
  );
}
/** Takes out what was left empty while typing. */
function tidy(d: Draft): Draft {
  const words = (l: string[]) =>
      l
        .flatMap((x) => x.split(','))
        .map((x) => x.trim())
        .filter(Boolean),
    entry = (e: Entry) => ({ ...e, bullets: e.bullets.filter((b) => b.text.trim()) });
  return {
    ...d,
    contact: { ...d.contact, links: words(d.contact.links) },
    education: d.education
      .filter((e) => e.degree.trim() || e.school.trim())
      .map((e) => ({ ...e, details: e.details.filter((x) => x.trim()) })),
    skills: d.skills
      .map((g) => ({ group: g.group.trim() || 'Skills', items: splitSkills(g.items.join(', ')) }))
      .filter((g) => g.items.length),
    projects: d.projects.map(entry),
    experience: d.experience.map(entry),
  };
}
/** Commas inside brackets belong to the skill: "Python (pandas, NumPy)". */
const splitSkills = (t: string) =>
  t
    .split(/,(?![^(]*\))/)
    .map((x) => x.trim())
    .filter(Boolean);
