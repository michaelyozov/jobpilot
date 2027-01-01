'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { InferResponseType } from 'hono/client';
import type { Kind } from '../../server/proofs.ts';
import { api, take, Trouble } from '../lib/api.ts';
import { useSay } from './Providers.tsx';

export type MyProof = InferResponseType<(typeof api)['proofs']['$get'], 200>[number];
export const NAMES: Record<Kind, string> = {
  code: 'Code',
  demo: 'Live demo',
  photo: 'Photo',
  certificate: 'Certificate',
  course: 'Course outline',
  person: 'A person',
};
const LIKE: Record<Kind, string> = {
  code: 'The bus tracker code',
  demo: 'The bus tracker, running',
  photo: 'The poster I made',
  certificate: 'First aid certificate',
  course: 'What Databases covers',
  person: 'Dana, my shift lead',
};
/** What someone typed about a proof that isn't attached yet. It stays when the note closes or the page changes. */
interface Typed {
  kind: Kind;
  label: string;
  url: string;
  agreed: boolean;
  /** The one it takes the place of. */
  old: number | null;
  problem: string;
  sending: boolean;
}
const EMPTY: Typed = { kind: 'code', label: '', url: '', agreed: false, old: null, problem: '', sending: false },
  NONE: Readonly<Record<string, Typed>> = {};
let typed = NONE;
const hearing = new Set<() => void>();
const keep = (fact: string, t: Typed | null) => {
  const { [fact]: _, ...rest } = typed;
  typed = t ? { ...rest, [fact]: t } : rest;
  hearing.forEach((f) => f());
};
const listen = (f: () => void) => {
  hearing.add(f);
  return () => void hearing.delete(f);
};

const remove = async (id: number) => {
  const r = await api.proofs[':id'].$delete({ param: { id: String(id) } }).catch(() => null);
  if (!r?.ok) throw new Trouble('Can’t reach Workterm. Check your connection and try again.', r?.status ?? 0);
};
/** A new proof took the place of an old one, so this job's proof page shows it too. */
async function carry(job: string, old: number, now: number) {
  const param = { id: job },
    s = await take(api.jobs[':id'].share.$get({ param }));
  if (!s.proofs.includes(old)) return null;
  const proofs = s.proofs.map((x) => (x === old ? now : x));
  return take(api.jobs[':id'].share.$put({ param, json: { on: s.on, proofs } }));
}

/** Everything the person attached, and the ways to change it. */
export function useProofs(job: string, first?: MyProof[]) {
  const client = useQueryClient(),
    say = useSay(),
    q = useQuery({
      queryKey: ['proofs'],
      queryFn: () => take(api.proofs.$get()),
      ...(first && { initialData: first }),
    }),
    forms = useSyncExternalStore(
      listen,
      () => typed,
      () => NONE,
    );
  const change = async (f: (all: MyProof[]) => MyProof[]) => {
    await client.cancelQueries({ queryKey: ['proofs'] });
    client.setQueryData<MyProof[]>(['proofs'], (was) => f(was ?? []));
  };
  const replace = async (old: number, now: MyProof) => {
    const s = await carry(job, old, now.id);
    if (s) client.setQueryData(['share', job], s);
  };
  const post = (fact: string, t: Pick<Typed, 'kind' | 'label' | 'agreed'> & { url: string | null }) =>
    take(
      api.proofs.$post({
        json: { fact, kind: t.kind, label: t.label, url: t.kind === 'person' ? null : t.url, agreed: t.agreed },
      }),
    );
  const attach = async (fact: string) => {
    const t = typed[fact];
    if (!t || t.sending) return;
    keep(fact, { ...t, sending: true, problem: '' });
    let made: MyProof;
    try {
      made = await post(fact, t);
    } catch (e) {
      const { message } = e as Error;
      keep(fact, { ...t, problem: message });
      if (!document.querySelector(`[data-attach="${fact}"]`)) say(`“${t.label.trim()}” wasn’t attached. ${message}`);
      return;
    }
    await change((all) => [...all.filter((x) => x.id !== t.old), made]);
    keep(fact, null);
    if (t.old === null) return;
    try {
      await replace(t.old, made);
      await remove(t.old);
    } catch (e) {
      say(`The new link is attached, but the old one is still there. ${(e as Error).message}`);
      void q.refetch();
    }
  };
  /** They read the new words, and it still shows them. */
  const stillShows = async (x: MyProof) => {
    await change((all) => all.map((y) => (y.id === x.id ? { ...y, moved: false } : y)));
    try {
      await take(api.proofs[':id'].$put({ param: { id: String(x.id) }, json: { fact: x.fact } }));
    } catch (e) {
      await change((all) => all.map((y) => (y.id === x.id ? x : y)));
      return say(`That didn’t save. ${(e as Error).message}`);
    }
    void q.refetch();
  };
  const takeOff = async (x: MyProof) => {
    // Putting it back would tie it to words it was never attached to.
    if (x.moved && !confirm(`Remove “${x.label}”? Its line has changed, so it can’t be put back.`)) return;
    const at = (q.data ?? []).findIndex((y) => y.id === x.id),
      put = (y: MyProof) => change((all) => all.toSpliced(at, 0, y));
    await change((all) => all.filter((y) => y.id !== x.id));
    try {
      await remove(x.id);
    } catch (e) {
      await put(x);
      return say(`“${x.label}” is still attached. ${(e as Error).message}`);
    }
    if (x.moved) return say('Removed');
    say(
      'Removed, here and on any page that showed it',
      () =>
        void (async () => {
          try {
            const made = await post(x.fact, { ...x, agreed: x.kind === 'person' });
            await put(made);
            await replace(x.id, made);
          } catch (e) {
            say(`It couldn’t be put back. ${(e as Error).message}`);
          }
        })(),
    );
  };
  return {
    all: q.data ?? [],
    loading: q.isPending,
    problem: q.isError && !q.data ? q.error.message : '',
    again: () => void q.refetch(),
    forms,
    open: (fact: string, old?: MyProof) =>
      keep(fact, old ? { ...EMPTY, kind: old.kind, label: old.label, old: old.id } : EMPTY),
    type: (fact: string, t: Partial<Typed>) => typed[fact] && keep(fact, { ...typed[fact], ...t }),
    close: (fact: string) => {
      const was = typed[fact];
      keep(fact, null);
      if (was?.url || (was?.label && was.old === null)) say('Not attached', () => keep(fact, was));
    },
    attach,
    takeOff,
    stillShows,
  };
}
export type MyProofs = ReturnType<typeof useProofs>;

/** Where a link goes is somewhere else, and that place isn't told where it was opened from. */
export const Out = ({ href, end, children }: { href: string; end?: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    <span data-end={end}>{children}</span>
    <span className="sr"> (opens another site)</span>
  </a>
);

/** Proof whose line says something else now. Only the person can say whether it still fits. */
export const Moved = ({ x, mine, gone = false }: { x: MyProof; mine: MyProofs; gone?: boolean }) => (
  <>
    <p>{x.label}</p>
    <p className="said moved-says">
      <b>{gone ? 'That line isn’t on your resume now' : 'You changed this line since'}.</b> It was attached to “{x.said}
      ”.
    </p>
    <div className="line">
      {!gone && (
        <button type="button" className="button slim" onClick={() => void mine.stillShows(x)}>
          It still shows this
        </button>
      )}
      <button type="button" className="button slim plain" onClick={() => void mine.takeOff(x)}>
        Remove<span className="sr"> {x.label}</span>
      </button>
    </div>
  </>
);

/** In the margin of one line: what the person attached to it, and a way to attach more. */
export function LineProof({
  facts,
  mine,
  here: shown,
  changed,
}: {
  facts: string[];
  mine: MyProofs;
  here: MyProof[];
  /** Attached to this line when it said something else. They don't back up what it says now. */
  changed: MyProof[];
}) {
  const fact = facts[0],
    form = fact ? mine.forms[fact] : undefined,
    button = useRef<HTMLButtonElement>(null),
    first = useRef<HTMLSelectElement>(null),
    asked = useRef(false),
    isOpen = !!form && !form.sending;
  useEffect(() => {
    if (!asked.current) return;
    asked.current = false;
    const e = (isOpen ? first : button).current;
    e?.focus({ preventScroll: true });
    (e?.closest('form') ?? e)?.scrollIntoView({ block: 'nearest' });
  }, [isOpen]);
  if (!fact) return null;
  const ask = (f: () => void) => {
    asked.current = true;
    f();
  };
  return (
    <>
      {mine.problem && (
        <p className="said no">
          Couldn’t load what you attached. {mine.problem}{' '}
          <button className="link" onClick={mine.again}>
            Try again
          </button>
        </p>
      )}
      {(shown.length > 0 || form?.sending) && (
        <ul className="left attached">
          {shown.map((x) => (
            <li key={x.id}>
              <p>
                {x.url ? (
                  <Out href={x.url} end={`proof:${x.id}`}>
                    {x.label}
                  </Out>
                ) : (
                  <span data-end={`proof:${x.id}`}>{x.label}</span>
                )}
              </p>
              <div className="line">
                <p className={x.broken ? 'said no' : 'said'}>
                  {x.broken
                    ? 'This link stopped working, so nobody is shown it'
                    : x.url
                      ? `${NAMES[x.kind]}. You attached this`
                      : 'You attached this. They said yes to being asked'}
                </p>
                {x.broken && (
                  <button className="button slim" onClick={() => ask(() => mine.open(fact, x))}>
                    Replace the link
                  </button>
                )}
                <button className="button slim plain" onClick={() => void mine.takeOff(x)}>
                  Remove<span className="sr"> {x.label}</span>
                </button>
              </div>
            </li>
          ))}
          {form?.sending && (
            <li>
              <p>{form.label}</p>
              <p className="said" role="status">
                Attaching it
              </p>
            </li>
          )}
        </ul>
      )}
      {changed.length > 0 && (
        <ul className="left attached">
          {changed.map((x) => (
            <li key={x.id}>
              {x.moved ? (
                <Moved x={x} mine={mine} />
              ) : (
                <>
                  <p>{x.label}</p>
                  <p className="said">
                    It’s attached to “{x.said}” on your resume. This page has other words, so it isn’t shown with them.
                  </p>
                  <button className="button slim plain" onClick={() => void mine.takeOff(x)}>
                    Remove<span className="sr"> {x.label}</span>
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {isOpen ? (
        <form
          className="attach"
          data-attach={fact}
          aria-label={form.old === null ? 'Attach proof' : 'Replace the link'}
          onSubmit={(e) => {
            e.preventDefault();
            ask(() => void mine.attach(fact));
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
            e.preventDefault();
            ask(() => mine.close(fact));
          }}
        >
          <label className="field">
            What shows it?
            <select
              ref={first}
              value={form.kind}
              onChange={(e) => mine.type(fact, { kind: e.target.value as Kind, problem: '' })}
            >
              {Object.entries(NAMES).map(([k, name]) => (
                <option key={k} value={k}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {form.kind === 'person' ? 'Who are they?' : 'What is it?'}
            <input
              value={form.label}
              required
              maxLength={120}
              autoComplete="off"
              placeholder={LIKE[form.kind]}
              onChange={(e) => mine.type(fact, { label: e.target.value })}
            />
          </label>
          {form.kind === 'person' ? (
            <>
              <label className="agreed">
                <input
                  type="checkbox"
                  required
                  checked={form.agreed}
                  onChange={(e) => mine.type(fact, { agreed: e.target.checked })}
                />
                <span>I asked them and they said yes</span>
              </label>
              <p className="said">Just a name and how you know them. No phone number or email.</p>
            </>
          ) : (
            <label className="field">
              Link
              <input
                value={form.url}
                required
                maxLength={1000}
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="https://"
                aria-invalid={!!form.problem}
                onChange={(e) => mine.type(fact, { url: e.target.value })}
              />
              <small>Check that it opens when you’re signed out.</small>
            </label>
          )}
          {form.problem && (
            <p className="said no" role="alert">
              {form.problem}
            </p>
          )}
          <div className="line">
            <button className="button slim on">{form.old === null ? 'Attach it' : 'Replace it'}</button>
            <button type="button" className="button slim plain" onClick={() => ask(() => mine.close(fact))}>
              Cancel
            </button>
          </div>
          <p className="said">Only you see it until you show it on your proof page.</p>
        </form>
      ) : (
        <button
          ref={button}
          className="button slim"
          aria-disabled={form?.sending || mine.loading}
          onClick={() => !form && !mine.loading && ask(() => mine.open(fact))}
        >
          {shown.length ? 'Attach more proof' : 'Attach proof'}
        </button>
      )}
    </>
  );
}
