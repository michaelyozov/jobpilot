'use client';
import { ExternalLink } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Job } from '../lib/api.ts';
import { ago, age, day, daysTo } from '../lib/words.ts';
import { Logo, tint } from './Logo.tsx';

const FACTS = [
  ['pay', 'Pay'],
  ['term', 'Term'],
  ['length', 'Length'],
  ['work', 'Work type'],
  ['deadline', 'Apply by'],
  ['study', 'For'],
] as const;
const GUESS = { lower: 'Probably lower than most', typical: 'Probably typical', higher: 'Probably higher than most' };
/** Everything about one job: the company's color, the facts with their sentences, the match, then the whole post. */
export function JobView({
  job: j,
  actions,
  verdict,
  match,
}: {
  job: Job;
  actions?: ReactNode;
  verdict?: ReactNode;
  match?: ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null),
    t = tint(j.hue),
    left = j.deadline ? daysTo(j.deadline) : null;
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
    shown = facts.find((f) => f.k === open)?.fact;
  const say = (k: string, v: string) =>
    k === 'deadline'
      ? `${day(v, true)}${left === 0 ? ', today' : left === 1 ? ', tomorrow' : left && left > 0 && left < 15 ? `, in ${left} days` : ''}`
      : v;
  return (
    <article {...t} aria-labelledby="job-title">
      <header className="job-top">
        <div className="job-head">
          <Logo src={j.logo} name={j.company} size={64} />
          <div>
            <h1 id="job-title">{j.title}</h1>
            <p className="company">{j.company}</p>
            <p className="muted">{j.locations.join(' or ') || 'Place not stated'}</p>
          </div>
        </div>
        {j.closed && (
          <p className="problem gap-top">
            <b>This job is closed.</b> {j.changes.find((c) => c.what === 'Closed')?.now}.
          </p>
        )}
        <div className="job-act">
          {actions}
          <a className="button" href={j.url} target="_blank" rel="noreferrer">
            Open the post <ExternalLink size={15} aria-hidden />
          </a>
        </div>
        <p className="small muted" suppressHydrationWarning>
          Posted {age(j.postedAt).replace('Today', 'today')}.{' '}
          {j.checkedAt ? `Checked ${ago(j.checkedAt)}` : 'Not checked yet'}.
        </p>
      </header>
      <div className="job-body">
        {verdict}
        <section aria-label="Facts">
          <dl className="facts">
            {facts.map(({ k, name, fact }) => (
              <div className="fact" key={k}>
                <dt>{name}</dt>
                {fact ? (
                  <dd>
                    <button
                      onClick={() => setOpen(open === k ? null : k)}
                      aria-expanded={open === k}
                      title="Show where this comes from"
                    >
                      {say(k, fact.value)}
                    </button>
                  </dd>
                ) : (
                  <dd className="unknown">
                    {j.detail === 'read' ? 'Not stated' : j.detail === 'waiting' ? 'Not read yet' : 'See the post'}
                  </dd>
                )}
              </div>
            ))}
          </dl>
          {shown && (
            <p className="source">
              <span>{/^Listed as/.test(shown.quote) ? shown.quote : <>The post says: “{shown.quote}”</>}</span>
            </p>
          )}
        </section>
        {match}
        <section>
          <div className="section-head">
            <h2>Competition</h2>
            <span className="muted">A guess. Nobody shares real numbers</span>
          </div>
          <div className="guess">
            <b>{GUESS[j.guess.level]}</b>
            <ul>
              {j.guess.reasons.map((r) => (
                <li key={r.text}>{r.text}</li>
              ))}
              {!j.guess.reasons.length && <li>Nothing stands out either way</li>}
            </ul>
          </div>
        </section>
        <section>
          <h2 className="gap-below">The full post</h2>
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
            <p className="note">
              {j.detail === 'waiting'
                ? 'Workterm hasn’t read this one yet. It usually takes a few minutes.'
                : j.detail === 'blocked'
                  ? 'This employer’s site only lets people read its posts. Open it to see the rest.'
                  : 'The full post couldn’t be read. Open it on the employer’s site.'}
            </p>
          )}
        </section>
        <footer className="small muted">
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
          <p>
            Found on{' '}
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
        </footer>
      </div>
    </article>
  );
}
