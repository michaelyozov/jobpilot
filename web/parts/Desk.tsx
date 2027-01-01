'use client';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Job } from '../lib/api.ts';
import type { Ask } from './claims.ts';
import { Threads, type Link as Thread } from './Thread.tsx';

// ---------------------------------------------------------------- saving

/** What couldn't be saved before someone left the page. It is there, and tried again, when they come back. */
const unsaved = new Map<string, unknown>();
export const leftBehind = <T,>(key: string): T | undefined => unsaved.get(key) as T | undefined;
/** Saves a moment after typing stops. `flush` saves right now. Leaving the screen saves too. */
export function useAutosave<T>(key: string, value: T, saved: T, put: (v: T) => Promise<unknown>) {
  const [state, set] = useState<'saved' | 'waiting' | 'failed'>('saved'),
    [problem, setProblem] = useState(''),
    latest = useRef(value),
    done = useRef(saved),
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
          unsaved.delete(key);
          if (latest.current === v) set('saved');
        } catch (e) {
          unsaved.set(key, v);
          set('failed');
          setProblem((e as Error).message);
          throw e;
        }
      });
    line.current = next;
    return next;
  }, [key]);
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
  useEffect(
    () => () => {
      if (done.current === latest.current) return;
      unsaved.set(key, latest.current);
      void flush().catch(() => {});
    },
    [key, flush],
  );
  /** Forget what isn't saved, because a new version is about to replace it. */
  const drop = useCallback(() => {
    done.current = latest.current;
    unsaved.delete(key);
  }, [key]);
  return { state, problem, flush, drop };
}
export type Saving = ReturnType<typeof useAutosave>;

/** A value once it has stopped changing, so a half typed word isn't judged. */
export function useSettled<T>(value: T, ms = 400): T {
  const [v, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ---------------------------------------------------------------- the page itself

/** Runs `fits` on a full size copy of the page, laid out the way the PDF is. Works at any screen width. */
export function onPaper<T>(
  page: HTMLElement,
  width: number,
  fits: (copy: HTMLElement, size: (pt: number) => number) => T,
): T {
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[data-aside]').forEach((x) => x.remove());
  copy.querySelectorAll('[data-end]').forEach((x) => x.removeAttribute('data-end'));
  copy.classList.add('measuring');
  copy.style.setProperty('--u', '1px');
  copy.style.width = `${width}px`;
  document.body.append(copy);
  try {
    return fits(copy, (pt) => {
      copy.style.setProperty('--size', String(pt));
      return copy.firstElementChild!.getBoundingClientRect().height;
    });
  } finally {
    copy.remove();
  }
}
const useMedia = (query: string) =>
  useSyncExternalStore(
    useCallback(
      (then) => {
        const m = matchMedia(query);
        m.addEventListener('change', then);
        return () => m.removeEventListener('change', then);
      },
      [query],
    ),
    () => matchMedia(query).matches,
    () => false,
  );

interface Place {
  at: string | null;
  pick: (id: string) => void;
  /** Go there and put the keyboard on it. */
  go: (id: string) => void;
  phone: boolean;
  /** The line being typed in. On a phone the first tap only reads. */
  editing: string | null;
  edit: (id: string | null) => void;
  /** What the picked line answers, when there is no room for the left margin. */
  answers: string[];
}
const Where = createContext<Place>(null!);
export const usePlace = () => useContext(Where);

export interface Mark {
  text: string;
  kind?: 'no' | 'open';
  go?: () => void;
  /** Reachable with Tab. Marks beside a line aren't, because the line itself is. */
  tab?: boolean;
}
/** Something on the page that can be picked, with its note in the margin. */
export function Spot({
  id,
  as: Tag = 'div',
  className = '',
  mark,
  note,
  children,
  line,
}: {
  id: string;
  as?: 'div' | 'li' | 'span';
  className?: string;
  mark?: Mark | null | undefined;
  note?: ReactNode;
  children: ReactNode;
  line?: string;
}) {
  const { at, pick, go, answers } = usePlace(),
    on = at === id;
  return (
    <Tag
      className={`spot ${className}${on ? ' on' : ''}`}
      data-spot={id}
      data-line={line}
      onFocusCapture={(e: React.FocusEvent) => {
        if (!(e.target as HTMLElement).closest('.mark')) pick(id);
      }}
      onClick={(e: React.MouseEvent<HTMLElement>) => {
        if (e.target === e.currentTarget) go(id);
      }}
    >
      {children}
      {mark && !on && (
        <button
          type="button"
          className={`mark ${mark.kind ?? ''}`}
          data-aside
          tabIndex={mark.tab ? 0 : -1}
          onClick={mark.go ?? (() => go(id))}
        >
          {mark.text}
        </button>
      )}
      {on && note && (
        <div className="line-note" data-aside role="group" aria-label="About this line" id={`about-${id}`}>
          {answers.length > 0 && (
            <p className="line-asks">
              They ask for{' '}
              {answers.map((a, i) => (
                <span key={a}>
                  {i > 0 && (i === answers.length - 1 ? ' and ' : ', ')}
                  <span data-end={`ask:${a}`}>{a}</span>
                </span>
              ))}
            </p>
          )}
          {note}
        </div>
      )}
    </Tag>
  );
}
const oneLine = (e: HTMLElement) => (e.textContent ?? '').replace(/[\s\u00a0]+/g, ' ');
/** Words on the page that can be typed in. Enter goes to the next line, Escape puts back what was there. */
export function Words({
  id,
  label,
  value,
  set,
  done,
  hint = 'Type here',
}: {
  id: string;
  label: string;
  value: string;
  set: (text: string) => void;
  done?: (was: string) => void;
  hint?: string;
}) {
  const { at, phone, editing, edit } = usePlace(),
    el = useRef<HTMLSpanElement>(null),
    [first] = useState(value),
    was = useRef(value),
    picked = useRef(false),
    open = !phone || editing === id;
  // The browser owns these words while someone types. They are only replaced when they really differ.
  useLayoutEffect(() => {
    const e = el.current!;
    if (oneLine(e) === value) return;
    e.textContent = value;
    if (document.activeElement === e) toEnd(e);
  }, [value]);
  useLayoutEffect(() => {
    if (phone && editing === id) {
      el.current!.focus();
      toEnd(el.current!);
    }
  }, [phone, editing, id]);
  return (
    <span
      ref={el}
      className="line-text"
      data-end={id}
      data-focus
      data-hint={hint}
      role="textbox"
      tabIndex={0}
      aria-label={label}
      aria-readonly={!open || undefined}
      aria-describedby={at === id ? `about-${id}` : undefined}
      contentEditable={open ? 'plaintext-only' : undefined}
      suppressContentEditableWarning
      onInput={(e) => set(oneLine(e.currentTarget))}
      onFocus={() => (was.current = value)}
      onBlur={() => {
        if (editing === id) edit(null);
        if (value !== was.current || !value.trim()) done?.(was.current);
      }}
      onPointerDown={() => (picked.current = at === id)}
      onClick={() => phone && picked.current && edit(id)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') set(was.current);
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (!open) return edit(id);
        const all = [...document.querySelectorAll<HTMLElement>('.cv .line-text')],
          next = all[all.indexOf(e.currentTarget) + 1];
        if (next) next.focus();
        else e.currentTarget.blur();
      }}
    >
      {first}
    </span>
  );
}
function toEnd(e: HTMLElement) {
  const r = document.createRange();
  r.selectNodeContents(e);
  r.collapse(false);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(r);
}
/** A button on phones, where the first tap only reads. */
export function ChangeIt({ id }: { id: string }) {
  const { phone, editing, edit } = usePlace();
  return phone && editing !== id ? (
    <button className="button slim" onClick={() => edit(id)}>
      Change this line
    </button>
  ) : null;
}
/** Colors the exact words that go past the facts, without touching what is being typed. */
function usePastWords(box: RefObject<HTMLElement | null>, past: Map<string, string[]>) {
  useEffect(() => {
    if (!('highlights' in CSS)) return;
    const found: Range[] = [];
    for (const [id, words] of past) {
      const node = box.current?.querySelector(`[data-end="${CSS.escape(id)}"]`)?.firstChild;
      if (!(node instanceof Text)) continue;
      const text = node.data.toLowerCase();
      for (const w of words)
        for (let i = text.indexOf(w.toLowerCase()); i >= 0; i = text.indexOf(w.toLowerCase(), i + w.length)) {
          const r = document.createRange();
          r.setStart(node, i);
          r.setEnd(node, i + w.length);
          found.push(r);
        }
    }
    CSS.highlights.set('past-facts', new Highlight(...found));
    return () => void CSS.highlights.delete('past-facts');
  });
}

// ---------------------------------------------------------------- the desk around it

export function Desk({
  job,
  letter,
  title,
  bad,
  full,
  start,
  asks,
  off,
  lacks,
  threads,
  past,
  saving,
  main,
  again,
  children,
}: {
  job: Job;
  letter: boolean;
  /** One sentence on whether every line is backed. */
  title: string;
  /** The first line in trouble, if any. */
  bad: string | null;
  full?: ReactNode;
  start: string | null;
  asks: Ask[];
  off: string[];
  lacks: string[];
  threads: (at: string | null) => Thread[];
  past: Map<string, string[]>;
  saving: Saving;
  main: (go: (id: string) => void) => ReactNode;
  again: ReactNode;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null),
    [at, setAt] = useState(start),
    [editing, edit] = useState<string | null>(null),
    phone = useMedia('(max-width: 820px)'),
    narrow = useMedia('(max-width: 1039px)'),
    want = useRef<string | null>(null),
    held = useRef<{ e: Element; top: number } | null>(null);
  const spot = (id: string) => box.current?.querySelector<HTMLElement>(`[data-spot="${CSS.escape(id)}"]`);
  const here = useRef(at);
  here.current = at;
  const pick = useCallback((id: string) => {
    if (here.current === id) return;
    const e = spot(id);
    if (e) held.current = { e, top: e.getBoundingClientRect().top };
    setAt(id);
  }, []);
  const go = useCallback(
    (id: string) => {
      want.current = id;
      // Already there, so nothing will redraw. Otherwise it arrives as soon as the note is drawn.
      if (here.current === id) arrive();
      pick(id);
      if (want.current) requestAnimationFrame(() => arrive());
    },
    [pick],
  );
  const arrive = () => {
    const id = want.current,
      e = id && spot(id);
    if (!e) return;
    want.current = null;
    (e.querySelector<HTMLElement>('[data-focus]') ?? e.querySelector<HTMLElement>('.line-note :is(button, a)'))?.focus({
      preventScroll: true,
    });
    const r = e.getBoundingClientRect();
    if (r.top < 150 || r.bottom > innerHeight - 160) e.scrollIntoView({ block: 'center' });
  };
  useLayoutEffect(() => {
    // A note that closes above the line must not pull the line out from under a thumb.
    const h = held.current;
    held.current = null;
    if (phone && h && !want.current) scrollBy(0, h.e.getBoundingClientRect().top - h.top);
    arrive();
  }, [at, phone]);
  const place = useCallback(() => {
    const e = box.current;
    if (!e) return;
    for (const x of e.querySelectorAll<HTMLElement>('.para [data-aside]')) {
      const line = x.parentElement!.querySelector('.line-text')?.getClientRects()[0],
        para = x.closest('.para')!.getBoundingClientRect();
      if (line) x.style.top = `${line.top - para.top}px`;
    }
    const note = e.querySelector('.line-note')?.getBoundingClientRect();
    let low = -Infinity;
    for (const m of e.querySelectorAll<HTMLElement>('.mark')) {
      const r = m.getBoundingClientRect(),
        under = !phone && ((note && r.top < note.bottom + 4 && r.bottom > note.top) || r.top < low);
      m.style.visibility = under ? 'hidden' : '';
      if (!under) low = r.bottom;
    }
  }, [phone]);
  useLayoutEffect(place);
  useEffect(() => {
    const o = new ResizeObserver(place);
    o.observe(box.current!);
    return () => o.disconnect();
  }, [place]);
  usePastWords(box, past);
  const lit = asks.filter((a) => at && a.spots.includes(at));
  return (
    <Where value={{ at, pick, go, phone, editing, edit, answers: narrow ? lit.map((a) => a.name) : [] }}>
      <div ref={box}>
        <Strip title={title} bad={bad} job={job} saving={saving} main={main(go)} again={again} go={go} />
        {full && <p className="desk-full">{full}</p>}
        <Threads className="desk-grid" links={threads(at)} lit={at}>
          {!narrow && (
            <section className="asks" aria-label="What the post asks for">
              <h2>What {job.company} asks for</h2>
              {asks.length ? (
                <ul>
                  {asks.map((a) => {
                    const on = lit.includes(a);
                    return (
                      <li key={a.name}>
                        <button
                          type="button"
                          aria-pressed={on}
                          title={on ? undefined : a.quotes[0]}
                          onClick={() => go(a.spots[(a.spots.indexOf(at ?? '') + 1) % a.spots.length]!)}
                        >
                          <span data-end={`ask:${a.name}`}>{a.name}</span>
                        </button>
                        {on && a.quotes[0] !== a.name && <q>{a.quotes[0]}</q>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>Nothing in the post that this page can answer yet.</p>
              )}
              {off.length > 0 && <p>You have it, but it isn’t on this page: {off.join(', ')}</p>}
              {lacks.length > 0 && <p>Not on your resume: {lacks.join(', ')}</p>}
            </section>
          )}
          <div className="desk-page">
            <Tabs id={job.id} on={letter ? 'letter' : 'resume'} />
            <div className="sheet-box">{children}</div>
          </div>
        </Threads>
      </div>
    </Where>
  );
}
function Strip({
  title,
  bad,
  job,
  saving,
  main,
  again,
  go,
}: {
  title: string;
  bad: string | null;
  go: (id: string) => void;
  job: Job;
  saving: Saving;
  main: ReactNode;
  again: ReactNode;
}) {
  return (
    <div className="desk-strip">
      <div>
        <h1 aria-live="polite" className={bad ? 'alert' : undefined}>
          {title}
        </h1>
        <p>
          <BackTo job={job} />
        </p>
      </div>
      {again}
      <div className="desk-go">
        <span role="status" className={saving.state === 'failed' ? 'alert small' : 'muted small'}>
          {saving.state === 'saved' ? 'Saved' : saving.state === 'waiting' ? 'Saving' : `Not saved. ${saving.problem}`}
          {saving.state === 'failed' && (
            <>
              {' '}
              <button className="link" onClick={() => void saving.flush().catch(() => {})}>
                Try again
              </button>
            </>
          )}
        </span>
        {bad && (
          <button className="button" onClick={() => go(bad)}>
            Show it
          </button>
        )}
        {main}
      </div>
    </div>
  );
}
export type View = 'resume' | 'letter' | 'proof' | 'notes';
export const Tabs = ({ id, on }: { id: number; on: View }) => (
  <nav className="sheet-tabs" aria-label="What to write">
    <Link href={`/write/${id}`} aria-current={on === 'resume' ? 'page' : undefined}>
      Resume
    </Link>
    <Link href={`/write/${id}?letter=1`} aria-current={on === 'letter' ? 'page' : undefined}>
      Cover letter
    </Link>
    <Link href={`/write/${id}?proof=1`} aria-current={on === 'proof' ? 'page' : undefined}>
      Proof page
    </Link>
  </nav>
);
export const BackTo = ({ job }: { job: Job }) => (
  <Link className="desk-back" href={`/jobs/${job.id}`} title="Back to the job">
    <ArrowLeft size={15} aria-hidden />
    <span className="sr">Back to the job. </span>
    <span>
      {job.company}, {job.title}
    </span>
  </Link>
);
export const deskColor = (hue: number | null) => ({
  className: hue === null ? 'writing' : 'writing tinted',
  style: (hue === null ? {} : { '--h': hue }) as CSSProperties,
});
