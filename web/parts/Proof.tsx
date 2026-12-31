import type { ReactNode } from 'react';
import type { Proof } from '../lib/today.ts';

/** One end of a thread. Threads.tsx finds it by its id. */
export const End = ({ id, children }: { id: string; children: ReactNode }) => (
  <span className="end-of" data-end={id}>
    {children}
  </span>
);
/** A sentence with the part the thread is tied to. */
export function Marked({ text, hit, id }: { text: string; hit: string; id: string }) {
  const at = hit ? text.indexOf(hit) : -1;
  if (at < 0) return <End id={id}>{text}</End>;
  return (
    <>
      {text.slice(0, at)}
      <End id={id}>{hit}</End>
      {text.slice(at + hit.length)}
    </>
  );
}
/** A note in the margin: the words themselves, then where they come from. */
export const Note = ({ proof: p, id }: { proof: Proof; id: string }) => (
  <>
    <p className={p.own ? 'own-words' : 'post-words'}>
      <Marked text={p.text} hit={p.hit} id={id} />
    </p>
    <p className="from">{p.where}</p>
  </>
);
