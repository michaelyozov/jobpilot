'use client';
import type { Shown } from '../../server/proofs.ts';
import { NAME } from '../lib/brand.ts';
import { NAMES, Out } from './MyProof.tsx';
import { Threads } from './Thread.tsx';
import '../theme/share.css';

/** The proof page. The student's preview and the page others open are both this, so they can't differ. */
export function Shared({ name, lines, title: Title = 'h1' }: { name: string; lines: Shown[]; title?: 'h1' | 'h2' }) {
  const first = name.trim().split(/\s+/)[0] || 'The student';
  return (
    <div className="shared">
      <Title className="shared-name">{name}</Title>
      <p className="shared-about">What {first} did, and what shows it.</p>
      <ul>
        {lines.map((l, i) => (
          <li key={i} className="shared-item">
            <Threads
              className="shared-row"
              lit="line"
              links={l.proofs.map((_, j) => ({ from: 'line', to: `shows:${j}`, state: 'solid' }))}
            >
              <div className="shared-did" data-edge>
                <p className="own">
                  <span data-end="line">{l.text}</span>
                </p>
                {l.where && <p className="shared-where">{l.where}</p>}
              </div>
              <ul className="shared-proof">
                {l.proofs.map((p, j) => (
                  <li key={j}>
                    <p className="shared-what">
                      {p.url ? (
                        <Out href={p.url} end={`shows:${j}`}>
                          {p.label}
                        </Out>
                      ) : (
                        <span data-end={`shows:${j}`}>{p.label}</span>
                      )}
                    </p>
                    <p className="shared-where">
                      {p.kind === 'person'
                        ? `Said yes to being asked. ${first} can put you in touch`
                        : `${NAMES[p.kind]}. ${first} attached this`}
                    </p>
                  </li>
                ))}
              </ul>
            </Threads>
          </li>
        ))}
      </ul>
      <p className="shared-end">
        {first} chose what is on this page. {NAME} hasn’t checked it. Links open other sites.
      </p>
    </div>
  );
}
