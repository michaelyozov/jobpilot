'use client';
import type { Job } from '../lib/api.ts';

const GUIDE =
  'https://www.ontario.ca/document/your-guide-employment-standards-act-0/requirements-related-publicly-advertised-job';
const MISSING = 'We didn’t find this in the post.';
/** What an Ontario post says about pay, AI and the opening. It reports what was found and never judges the employer. */
export function Says({ says }: { says: NonNullable<Job['says']> }) {
  const { pay, ai, vacancy } = says;
  const all = [
    { name: 'Pay', found: pay ? 'Says what it pays' : null, quote: pay?.quote },
    {
      name: 'AI in hiring',
      found: ai ? (ai.used ? 'Uses AI in hiring' : 'Says AI isn’t used') : null,
      quote: ai?.quote,
      more: 'Employers only have to say so if they use it.',
    },
    {
      name: 'A real opening',
      found: vacancy ? (vacancy.open ? 'Says there is an opening now' : 'Says there is no opening yet') : null,
      quote: vacancy?.quote,
    },
  ];
  return (
    <>
      <dl className="post-says">
        {all.map((x) => (
          <div key={x.name}>
            <dt>{x.name}</dt>
            <dd>
              {x.found ? <b>{x.found}</b> : MISSING}
              {x.quote ? <q>{x.quote.length > 260 ? `${x.quote.slice(0, 257)}…` : x.quote}</q> : x.more && ` ${x.more}`}
            </dd>
          </div>
        ))}
      </dl>
      <p className="post-says-why">
        Many Ontario employers have to put these in a public post. Some don’t, and our copy may be cut short.{' '}
        <a href={GUIDE} target="_blank" rel="noreferrer">
          Read Ontario’s guide
        </a>
        . This is not legal advice.
      </p>
    </>
  );
}
