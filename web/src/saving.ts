import { useCallback, useEffect, useRef, useState } from 'react';
import { send } from './api.ts';

export interface Doc<T> { value: T; set: (v: T, label?: string) => void; /** Save now, and wait until it is done. */ flush: () => Promise<void>; status: '' | 'Saving…' | 'Saved' | `Not saved. ${string}` }
export interface Undoable { label: string; undo: () => Promise<unknown> | void }

/**
 * Something the user edits, saved shortly after each change. It lives at the top of the app,
 * so switching places never drops an edit, and closing the page sends what is still waiting.
 */
export function useDoc<T>(path: string, server: T | undefined, remember: (u: Undoable) => void, saved: () => Promise<void>): Doc<T | undefined> {
  const [local, setLocal] = useState<{ value: T } | null>(null), [status, setStatus] = useState<Doc<T>['status']>('');
  const waiting = useRef<{ value: T } | null>(null), timer = useRef(0), chain = useRef(Promise.resolve()), latest = useRef(server); latest.current = local ? local.value : server;
  const undoing = useRef<{ label: string; at: number } | null>(null);
  const flush = useCallback(() => {
    clearTimeout(timer.current); const w = waiting.current; if (!w) return chain.current; waiting.current = null;
    return chain.current = chain.current.then(() => send('PUT', path, w.value)).then(() => { if (!waiting.current) setStatus('Saved'); return saved().then(() => { if (!waiting.current) setLocal(null); }); }, (e) => { setStatus(`Not saved. ${(e as Error).message}`); });
  }, [path, saved]);
  const put = useCallback((v: T) => { latest.current = v; setLocal({ value: v }); waiting.current = { value: v }; setStatus('Saving…'); clearTimeout(timer.current); timer.current = window.setTimeout(flush, 500); }, [flush]);
  const set = useCallback((v: T, label?: string) => {
    const before = latest.current as T, now = Date.now();
    // Typing in one place is one change to undo, not one per letter.
    if (label && !(undoing.current?.label === label && now - undoing.current.at < 4000)) remember({ label, undo: () => { undoing.current = null; put(before); return flush(); } });
    undoing.current = label ? { label, at: now } : null; put(v);
  }, [remember, put, flush]);
  useEffect(() => {
    const leave = () => { const w = waiting.current; if (w) { waiting.current = null; void send('PUT', path, w.value, true).catch(() => {}); } };
    window.addEventListener('pagehide', leave); return () => window.removeEventListener('pagehide', leave);
  }, [path]);
  return { value: local ? local.value : server, set: set as Doc<T | undefined>['set'], flush, status };
}
