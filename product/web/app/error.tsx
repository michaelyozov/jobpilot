'use client';
import { NAME } from '../lib/brand.ts';
export default function Broken({ reset }: { reset: () => void }) {
  return (
    <main className="page narrow">
      <h1>{NAME} can’t load right now</h1>
      <p className="muted">Nothing you saved is lost. This usually passes in a minute.</p>
      <button className="button main-action" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
