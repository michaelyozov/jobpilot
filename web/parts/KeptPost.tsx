'use client';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { api, take, type Application } from '../lib/api.ts';
import { day } from '../lib/words.ts';
import { Logo, tint } from './Logo.tsx';

/** The post as it was the day they applied. It often disappears before the interview. */
export function KeptPost({ a, close }: { a: Application; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null),
    t = tint(a.hue),
    kept = useQuery({
      queryKey: ['kept', a.jobId],
      queryFn: () => take(api.applications[':id'].post.$get({ param: { id: String(a.jobId) } })),
    }),
    k = kept.data;
  useEffect(() => {
    const d = box.current!,
      from = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      (from as HTMLElement | null)?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={box}
      className={`kept ${t.className ?? ''}`}
      style={t.style}
      aria-labelledby="kept-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === box.current && close()}
    >
      <div className="kept-in">
        <header>
          <Logo src={a.logo} name={a.company} size={44} />
          <div>
            <h2 id="kept-title">{k?.title ?? a.title}</h2>
            <p className="muted">{k?.company ?? a.company}</p>
          </div>
          <button className="icon push" aria-label="Close" onClick={close}>
            <X size={20} aria-hidden />
          </button>
        </header>
        {kept.isPending ? (
          <p className="muted" role="status">
            Getting your copy
          </p>
        ) : !k ? (
          <div className="problem" role="alert">
            <p>{kept.error?.message}</p>
            <button className="button slim gap-top" onClick={() => void kept.refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <p className="kept-when">
              Your copy from {day(k.keptAt, true)}. It stays the same if the company changes it.
            </p>
            <div className="post">
              {k.post.map((b, i) =>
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
          </>
        )}
      </div>
    </dialog>
  );
}
