import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSay } from '../parts/Providers.tsx';
import { findKept, forget, keep, type Kept } from './kept.ts';

interface Paper<T> {
  /** Who and what, so one person's words never turn up for another. */
  name: string;
  first: Kept<T>;
  load: () => Promise<Kept<T>>;
  /** Saves over the version it started from, and gives the new one. */
  put: (value: T, version: string) => Promise<string>;
  same: (a: T, b: T) => boolean;
}
/** A change to a copy, or a whole new value. */
type Change<T> = (copy: T) => T | void;
interface Open {
  now: () => unknown;
  edit: (f: Change<never>) => void;
}
/** The papers open on this page, and the last saves of ones that just closed. */
const open = new Map<string, Open>(),
  closing = new Map<string, Promise<string | null>>();
const apply = <T>(value: T, f: Change<T>): T => {
  const copy = structuredClone(value);
  return f(copy) ?? copy;
};

/**
 * A paper being edited. It saves a moment after typing stops, keeps what isn't saved in this browser, and never
 * saves over a newer version from another window: then `state` is 'clash' until someone picks one.
 */
export function usePaper<T>(p: Paper<T>) {
  const say = useSay(),
    { name } = p,
    [value, set] = useState(p.first.value),
    [state, setState] = useState<'saved' | 'waiting' | 'failed' | 'clash'>('saved'),
    [problem, setProblem] = useState(''),
    latest = useRef(value),
    done = useRef(value),
    version = useRef(p.first.version),
    clash = useRef(false),
    line = useRef<Promise<unknown>>(Promise.resolve()),
    about = useRef(p);
  about.current = p;
  const edit = useCallback((f: Change<T>) => {
    latest.current = apply(latest.current, f);
    set(latest.current);
  }, []);
  const me = useRef<Open>({ now: () => latest.current, edit: edit as Open['edit'] });
  const settle = useCallback(
    (v: T) => {
      done.current = v;
      if (latest.current !== v) return keep(name, latest.current, version.current);
      // Once this page is open again, what it keeps is its own.
      if ((open.get(name) ?? me.current) === me.current) forget(name);
      setState('saved');
    },
    [name],
  );
  const flush = useCallback(() => {
    const next = line.current
      .catch(() => {})
      .then(async () => {
        if (done.current === latest.current) return;
        if (clash.current) throw new Error('Pick which one to keep first.');
        const v = latest.current,
          { put, load, same } = about.current;
        try {
          version.current = await put(v, version.current);
          settle(v);
        } catch (e) {
          keep(name, latest.current, version.current);
          if ((e as { status?: number }).status === 409) {
            const other = await load().catch(() => null);
            // Another window saved these same words, so there is nothing to pick.
            if (other && same(other.value, v)) {
              version.current = other.version;
              return settle(v);
            }
            clash.current = true;
            setState('clash');
          } else setState('failed');
          setProblem((e as Error).message);
          throw e;
        }
      });
    line.current = next;
    return next;
  }, [name, settle]);
  useEffect(() => {
    if (value === done.current) return;
    keep(name, value, version.current);
    if (clash.current) return;
    setState('waiting');
    const t = setTimeout(() => void flush().catch(() => {}), 800);
    return () => clearTimeout(t);
  }, [value, name, flush]);
  useEffect(() => {
    if (state === 'saved') return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', stop);
    return () => removeEventListener('beforeunload', stop);
  }, [state]);

  /** Puts words in the place of what is there, with a way back. */
  const offer = useCallback(
    (text: string, back: Change<T>) => {
      const after = latest.current,
        mine = me.current;
      say(text, () => {
        if (open.get(name) === mine) return edit(back);
        void (async () => {
          // The paper was closed since. Its own last save comes first, then the line goes back where it is now.
          await closing.get(name)?.catch(() => null);
          const { load, put, same } = about.current,
            at = open.has(name) ? null : (findKept<T>(name) ?? (await load())),
            on = open.get(name),
            was = on ? (on.now() as T) : at!.value,
            next = apply(same(was, after) ? after : was, back);
          if (same(next, was)) return say('That part has changed since, so there is nothing to put back');
          if (on) return on.edit((() => next) as Change<never>);
          keep(name, next, at!.version);
          await put(next, at!.version);
          forget(name);
          say('It’s back');
        })().catch((e: Error) => say(`It isn’t saved yet. Open the page again to finish. ${e.message}`));
      });
    },
    [name, say, edit],
  );
  const first = useRef(p.first);
  useLayoutEffect(() => {
    const mine = me.current,
      last = closing.get(name);
    open.set(name, mine);
    if (last) line.current = last.then((v) => void (v && (version.current = v)));
    const old = findKept<T>(name);
    if (old && !about.current.same(old.value, latest.current)) {
      version.current = old.version;
      edit(() => old.value);
      if (!last) offer('Changes that weren’t saved are back', () => structuredClone(first.current.value));
    } else if (old) forget(name);
    return () => {
      if (open.get(name) === mine) open.delete(name);
      if (done.current === latest.current) return;
      keep(name, latest.current, version.current);
      const end = flush().then(
        () => version.current,
        () => null,
      );
      closing.set(name, end);
      void end.then(() => closing.get(name) === end && closing.delete(name));
    };
  }, [name, edit, flush, offer]);

  /** After a clash. Whichever isn't picked can still be brought back. */
  const pick = async (which: 'mine' | 'other') => {
    let other: Kept<T>;
    try {
      other = await about.current.load();
    } catch (e) {
      return setProblem((e as Error).message);
    }
    const mine = latest.current;
    version.current = other.version;
    clash.current = false;
    if (which === 'mine') {
      setState('waiting');
      await flush().then(
        () => offer('This one is saved', () => structuredClone(other.value)),
        () => {},
      );
    } else {
      latest.current = done.current = other.value;
      set(other.value);
      settle(other.value);
      offer('This is the other one', () => structuredClone(mine));
    }
  };
  return {
    value,
    change: edit,
    /** Changes it, says so, and can take it back, even after the page is closed. */
    undoable: (text: string, f: Change<T>, back: Change<T>) => {
      edit(f);
      offer(text, back);
    },
    saving: {
      state,
      problem,
      flush,
      pick,
      /** Forget what isn't saved, because a new version is about to replace it. */
      drop: useCallback(() => {
        done.current = latest.current;
        forget(name);
      }, [name]),
    },
  };
}
export type Saving = ReturnType<typeof usePaper>['saving'];
