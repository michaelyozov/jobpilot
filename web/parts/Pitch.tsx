'use client';
import { useState } from 'react';
import type { Example } from '../lib/example.ts';
import { place } from '../lib/words.ts';
import { Logo, tint } from './Logo.tsx';
import { Marked } from './Proof.tsx';
import { Threads } from './Thread.tsx';

/** One real job on the page, an invented student in the margin, and a thread from each ask to its proof. */
export function Pitch({ job: j, pairs }: Example) {
  const [lit, setLit] = useState(0),
    t = tint(j.hue);
  return (
    <Threads
      className="leaf pitch"
      lit={`ask ${lit}`}
      links={pairs.flatMap((p, i) => (p.line ? [{ from: `ask ${i}`, to: `line ${i}`, state: 'solid' as const }] : []))}
    >
      <div className={`leaf-row pitch-top ${t.className ?? ''}`} style={t.style}>
        <a className="pitch-job" href={`/jobs/${j.id}`}>
          <Logo src={j.logo} name={j.company} size={48} />
          <span>
            <span className="pitch-company">{j.company}</span>
            <span className="muted">{place(j.locations)}</span>
          </span>
          <b>{j.title}</b>
        </a>
        <p className="leaf-note pitch-sam">
          <b className="own-words">Sam Rivera</b>
          <span className="from">Example student, not a real person</span>
        </p>
      </div>
      <h2 className="leaf-row pitch-asks">
        <span>What they ask for</span>
      </h2>
      {pairs.map((p, i) => {
        const light = () => p.line && setLit(i);
        return (
          <div key={p.ask} className="leaf-row pair" onMouseEnter={light} onClick={light}>
            <p className="big-words leaf-edge" data-edge>
              {p.line ? <Marked text={p.ask} hit={p.asked} id={`ask ${i}`} /> : p.ask}
            </p>
            <div className="leaf-note">
              {p.line ? (
                <>
                  <p className="own-words">
                    <Marked text={p.line} hit={p.shown} id={`line ${i}`} />
                  </p>
                  <p className="from">{p.where}, on Sam’s resume</p>
                </>
              ) : (
                <p className="from">Not on Sam’s resume, so Workterm says so.</p>
              )}
            </div>
          </div>
        );
      })}
    </Threads>
  );
}
