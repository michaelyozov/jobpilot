import { Fragment, useMemo, type ReactNode } from 'react';
import { blocks } from '../../src/core/blocks.ts';

/** The words searched for, marked where they start a word, as the search itself matches them. */
function marker(find: string): (text: string) => ReactNode {
  const words = find.split(/[\s"]+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (w.length > 2 ? '' : '(?![\\p{L}\\p{N}+#])'));
  if (!words.length) return (t) => t;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${words.join('|')})`, 'giu');
  return (t) => t.split(re).map((x, i) => i % 2 ? <mark key={i}>{x}</mark> : <Fragment key={i}>{x}</Fragment>);
}
/** The whole job post, laid out with its headings and lists. */
export function Description({ text, find }: { text: string; find: string }) {
  const laid = useMemo(() => blocks(text), [text]), mark = useMemo(() => marker(find), [find]);
  return <section className="post"><h2>About this job</h2>{laid.map((b, i) => b.kind === 'heading' ? <h3 key={i}>{mark(b.text)}</h3> : b.kind === 'list' ? <ul key={i}>{b.items.map((x, n) => <li key={n}>{mark(x)}</li>)}</ul> : <p key={i}>{mark(b.text)}</p>)}</section>;
}
