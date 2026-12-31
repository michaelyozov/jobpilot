'use client';
import { useState } from 'react';
/** A logo that turns back into the first letter if its picture won't load. */
export function Picture({ src, letter }: { src: string; letter: string | undefined }) {
  const [bad, setBad] = useState<string | null>(null);
  if (bad === src) return <span className="logo-gone">{letter}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      // It may already have failed before this page was ready to hear about it.
      ref={(e) => {
        if (e?.complete && !e.naturalWidth && e.currentSrc) setBad(src);
      }}
      onError={() => setBad(src)}
    />
  );
}
