'use client';
import { CircleCheck, CircleHelp, CircleSlash } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Job } from '../lib/api.ts';

const COUNT = ['', 'One thing', 'Two things', 'Three things', 'Four things', 'Five things'];
const ICON = { can: CircleCheck, check: CircleHelp, cannot: CircleSlash } as const;
/** One line that answers "can I take this job?", with the sentence behind every reason. */
export function VerdictLine({ job, set }: { job: Job; set: boolean }) {
  const [open, setOpen] = useState<number | null>(null),
    v = job.verdict;
  if (!v) return null;
  if (job.detail !== 'read' && v.answer !== 'cannot')
    return (
      <p className="verdict check">
        <CircleHelp size={20} aria-hidden />
        <span>
          <b>Read the post first.</b> Workterm couldn’t, so it doesn’t know if you can take this one.
        </span>
      </p>
    );
  const Icon = ICON[v.answer],
    no = v.reasons.filter((r) => r.answer === 'no'),
    ask = v.reasons.filter((r) => r.answer === 'ask'),
    list = v.answer === 'cannot' ? no : ask;
  return (
    <section className={`verdict ${v.answer}`} aria-label="Can I take this job?">
      <Icon size={20} aria-hidden />
      <div>
        <p>
          <b>
            {v.answer === 'can'
              ? 'You can apply'
              : v.answer === 'check'
                ? `${COUNT[ask.length] ?? `${ask.length} things`} to check`
                : 'You can’t take this one'}
          </b>
          {v.answer === 'can' && <span className="muted"> Nothing in the post rules you out.</span>}
        </p>
        {list.length > 0 && (
          <ul>
            {list.map((r, i) => (
              <li key={`${r.kind} ${r.name}`}>
                <button className="why" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  {r.answer === 'no' ? 'It needs ' : ''}
                  {r.name}
                </button>
                {open === i && <q>{r.quote}</q>}
              </li>
            ))}
          </ul>
        )}
        {v.answer !== 'can' && (
          <Link className="small" href={`/setup?next=/jobs/${job.id}`}>
            {set ? 'Change my answers' : 'Answer a few questions to clear this up'}
          </Link>
        )}
      </div>
    </section>
  );
}
