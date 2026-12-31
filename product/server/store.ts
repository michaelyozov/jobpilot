import { companyKey, websiteOf } from '../../src/logos/company.ts';
import { providerFor } from '../../src/core/http.ts';
import { jobKey, postingId } from '../../src/core/matching.ts';
import type { Listing } from '../../src/core/types.ts';
import { areasOf } from './areas.ts';
import type { Db, Q } from './db.ts';
import { readFacts, type Facts } from './facts.ts';
import { skillsIn } from './skills.ts';

const LIST: Record<string, string> = { coawp: 'coawp.com' };
interface Known {
  id: number;
  title: string;
  description: string;
  locations: string[];
  terms: string[];
  lengths: number[];
  listed_work: string | null;
  facts: Facts;
  closed_at: string | null;
}
const inMonths = (value: string | undefined) =>
  value?.match(/\d+/g)?.map((n) => (/week/.test(value) ? Math.max(1, Math.round(Number(n) / 4.345)) : Number(n))) ?? [];

/** Everything the list and filters need, worked out once from the post. */
function derive(p: {
  title: string;
  description: string;
  locations: string[];
  terms: string[];
  lengths: number[];
  listedWork: string | null;
  source: string;
}) {
  const facts = readFacts({ ...p, work: p.listedWork, list: LIST[p.source] ?? 'the employer’s job feed' });
  return {
    facts,
    skills: [...new Set([...facts.requirements.flatMap((r) => r.skills), ...skillsIn(`${p.title}\n${p.description}`)])],
    areas: areasOf(p.locations),
  };
}
const COLUMNS = `facts = $2, skills = $3, areas = $4, term = $5, work = $6, deadline = $7, months = $8, paid = $9,
  search = setweight(to_tsvector('simple', $10), 'A') || setweight(to_tsvector('simple', $11), 'B') || to_tsvector('simple', left($12, 200000))`;
async function save(
  q: Q,
  id: number,
  d: ReturnType<typeof derive>,
  p: { title: string; company: string; locations: string[]; description: string },
): Promise<void> {
  const f = d.facts;
  await q(`UPDATE jobs SET ${COLUMNS} WHERE id = $1`, [
    id,
    JSON.stringify(f),
    d.skills,
    d.areas,
    f.term?.value ?? null,
    f.work?.value ?? null,
    f.deadline?.value ?? null,
    inMonths(f.length?.value),
    !!f.pay,
    `${p.title} ${p.company}`,
    p.locations.join(' '),
    p.description,
  ]);
}
const note = (q: Q, job: number, at: Date, what: string, was: string | null, now: string | null) =>
  q('INSERT INTO changes (job_id, at, what, was, now) VALUES ($1, $2, $3, $4, $5)', [job, at, what, was, now]);
/** Keep the wording a post had until now. */
const keepOld = async (q: Q, id: number, at: Date, was: { title: string; description: string }): Promise<void> => {
  if (!was.description && !was.title) return;
  await q('INSERT INTO versions (job_id, at, title, description) VALUES ($1, $2, $3, $4)', [
    id,
    at,
    was.title,
    was.description,
  ]);
};
/** Say what changed on a job people may have saved. */
async function compare(q: Q, id: number, at: Date, was: Facts, now: Facts): Promise<void> {
  for (const [k, name] of [
    ['deadline', 'Deadline'],
    ['pay', 'Pay'],
    ['term', 'Term'],
    ['work', 'Work type'],
  ] as const)
    if (was[k] && was[k].value !== now[k]?.value) await note(q, id, at, name, was[k].value, now[k]?.value ?? null);
}
const find = (q: Q, l: Listing) =>
  q<Known>(
    `SELECT j.id, j.title, j.description, j.locations, j.terms, j.lengths, j.listed_work, j.facts, j.closed_at FROM jobs j
  WHERE j.key = $1 OR j.posting = $2 OR j.id = (SELECT job_id FROM postings WHERE source = $3 AND url = $4) ORDER BY j.id LIMIT 1`,
    [jobKey(l.url), postingId(l.url), l.source, l.url],
  ).then((r) => r[0]);

/** Save one listing. The same posting reached through two links stays one job. */
export async function takeListing(q: Q, l: Listing, now: Date): Promise<{ id: number; isNew: boolean }> {
  const known = await find(q, l),
    terms = l.terms,
    lengths = l.lengths ?? [],
    work = l.locations.some((x) => /remote/i.test(x)) ? 'remote' : null;
  let id: number;
  if (!known) {
    const key = companyKey(l.company) || l.company.toLowerCase(),
      [company] = await q<{ id: number }>(
        'INSERT INTO companies (key, name, site) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET site = coalesce(companies.site, excluded.site) RETURNING id',
        [key, l.company, websiteOf(l)],
      );
    const description = l.description ?? '',
      d = derive({
        title: l.title,
        description,
        locations: l.locations,
        terms,
        lengths,
        listedWork: work,
        source: l.source,
      });
    [{ id }] = (await q<{ id: number }>(
      `INSERT INTO jobs (key, posting, company_id, company, title, url, locations, category, terms, lengths, listed_work, description, facts, posted_at, first_seen, last_seen, detail, detail_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $15, $16, $17) RETURNING id`,
      [
        jobKey(l.url),
        postingId(l.url),
        company!.id,
        l.company,
        l.title,
        l.url,
        l.locations,
        l.category,
        terms,
        lengths,
        work,
        description,
        JSON.stringify(d.facts),
        l.postedAt ? new Date(l.postedAt) : null,
        now,
        description ? 'read' : 'waiting',
        description ? now : null,
      ],
    )) as [{ id: number }];
    await save(q, id, d, { ...l, description });
    if (!description) await plan(q, 'detail', String(id), providerFor(l.url), now);
    const site = websiteOf(l);
    if (site) await plan(q, 'logo', site, `logo:${site}`, now);
  } else {
    id = known.id;
    const description = l.description ?? known.description,
      changed =
        l.title !== known.title ||
        description !== known.description ||
        (l.locations.length > 0 && l.locations.join() !== known.locations.join());
    await q('UPDATE jobs SET last_seen = $2, posted_at = coalesce(posted_at, $3), closed_at = NULL WHERE id = $1', [
      id,
      now,
      l.postedAt ? new Date(l.postedAt) : null,
    ]);
    if (known.closed_at) await note(q, id, now, 'Open again', null, null);
    if (changed) {
      const locations = l.locations.length ? l.locations : known.locations,
        d = derive({
          title: l.title,
          description,
          locations,
          terms: known.terms,
          lengths: known.lengths,
          listedWork: known.listed_work,
          source: l.source,
        });
      await q('UPDATE jobs SET title = $2, description = $3, locations = $4 WHERE id = $1', [
        id,
        l.title,
        description,
        locations,
      ]);
      await save(q, id, d, { title: l.title, company: l.company, locations, description });
      if (l.title !== known.title) await note(q, id, now, 'Title', known.title, l.title);
      if (l.title !== known.title || (known.description && description !== known.description)) {
        await keepOld(q, id, now, known);
        if (known.description && description !== known.description)
          await note(q, id, now, 'Wording changed', null, null);
      }
      if (locations.join() !== known.locations.join())
        await note(q, id, now, 'Place', known.locations.join(' or ') || null, locations.join(' or '));
      await compare(q, id, now, known.facts, d.facts);
    }
  }
  await q(
    'INSERT INTO postings (source, url, job_id, first_seen, last_seen) VALUES ($1, $2, $3, $4, $4) ON CONFLICT (source, url) DO UPDATE SET last_seen = excluded.last_seen, misses = 0',
    [l.source, l.url, id, now],
  );
  return { id, isNew: !known };
}
/** Put work on the list once. Asking again only brings it forward. */
export async function plan(q: Q, kind: string, ref: string, lane: string, at: Date): Promise<void> {
  await q(
    'INSERT INTO tasks (kind, ref, lane, run_at) VALUES ($1, $2, $3, $4) ON CONFLICT (kind, ref) DO UPDATE SET run_at = least(tasks.run_at, excluded.run_at)',
    [kind, ref, lane, at],
  );
}
export const MISSES = 2;
/** One full look at a source. Only a complete look can count a job as missing, and a list that suddenly halves isn't trusted. */
export async function takeScan(
  db: Db,
  source: { id: string; name: string },
  listings: Listing[],
  now: Date,
): Promise<{ added: number; closed: number; problem: string | null }> {
  return db.tx(async (q) => {
    const [{ n: before }] = (await q<{ n: number }>(
      'SELECT count(*)::int AS n FROM postings WHERE source = $1 AND misses = 0',
      [source.id],
    )) as [{ n: number }];
    let added = 0;
    for (const l of listings) if ((await takeListing(q, l, now)).isNew) added++;
    const shrunk = before >= 10 && listings.length < before / 2,
      problem = shrunk ? 'This list suddenly got much shorter, so no jobs were closed.' : null;
    let closed = 0;
    if (!shrunk) {
      await q('UPDATE postings SET misses = misses + 1 WHERE source = $1 AND last_seen < $2', [source.id, now]);
      const gone = await q<{ id: number }>(
        'UPDATE jobs j SET closed_at = $1 WHERE closed_at IS NULL AND EXISTS (SELECT FROM postings p WHERE p.job_id = j.id AND p.source = $3) AND NOT EXISTS (SELECT FROM postings p WHERE p.job_id = j.id AND p.misses < $2) RETURNING id',
        [now, MISSES, source.id],
      );
      for (const g of gone) await note(q, g.id, now, 'Closed', null, 'Gone from every list it was on');
      closed = gone.length;
    }
    await q(
      `INSERT INTO sources (id, name, tried_at, checked_at, problem, found) VALUES ($1, $2, $3, CASE WHEN $4::text IS NULL THEN $3::timestamptz END, $4, $5)
      ON CONFLICT (id) DO UPDATE SET tried_at = $3, checked_at = coalesce(excluded.checked_at, sources.checked_at), problem = $4, found = $5`,
      [source.id, source.name, now, problem, listings.length],
    );
    return { added, closed, problem };
  });
}
export const failScan = (db: Db, source: { id: string; name: string }, problem: string, now: Date) =>
  db.q(
    'INSERT INTO sources (id, name, tried_at, problem) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET tried_at = $3, problem = $4',
    [source.id, source.name, now, problem],
  );

/** A deadline that has passed closes a job, a day late so no time zone loses an evening. */
export async function closePast(db: Db, now: Date): Promise<void> {
  await db.tx(async (q) => {
    for (const g of await q<{ id: number }>(
      "UPDATE jobs SET closed_at = $1 WHERE closed_at IS NULL AND deadline < ($1::timestamptz - interval '1 day')::date RETURNING id",
      [now],
    ))
      await note(q, g.id, now, 'Closed', null, 'The deadline passed');
  });
}
/** Keep the full post once it has been read, and work out its facts. */
export async function takeDetail(db: Db, id: number, description: string, now: Date): Promise<void> {
  await db.tx(async (q) => {
    const [j] = await q<Known & { company: string; source: string | null; detail: string }>(
      'SELECT j.*, (SELECT source FROM postings WHERE job_id = j.id LIMIT 1) AS source FROM jobs j WHERE id = $1',
      [id],
    );
    if (!j) return;
    if (j.description === description && j.detail === 'read') {
      await q('UPDATE jobs SET detail_at = $2 WHERE id = $1', [id, now]);
      return;
    }
    const d = derive({
      title: j.title,
      description,
      locations: j.locations,
      terms: j.terms,
      lengths: j.lengths,
      listedWork: j.listed_work,
      source: j.source ?? '',
    });
    await q("UPDATE jobs SET description = $2, detail = 'read', detail_at = $3 WHERE id = $1", [id, description, now]);
    await save(q, id, d, { ...j, description });
    if (j.detail === 'read') {
      await keepOld(q, id, now, j);
      await note(q, id, now, 'Wording changed', null, null);
      await compare(q, id, now, j.facts, d.facts);
    }
  });
}
export async function closeGone(db: Db, id: number, now: Date): Promise<void> {
  await db.tx(async (q) => {
    if ((await q('UPDATE jobs SET closed_at = $2 WHERE id = $1 AND closed_at IS NULL RETURNING id', [id, now])).length)
      await note(q, id, now, 'Closed', null, 'The employer took the page down');
  });
}
/** Work out every job again after the rules improve. No network. */
export async function rederive(db: Db): Promise<number> {
  const all = await db.q<Known & { company: string; source: string | null }>(
    'SELECT j.*, (SELECT source FROM postings WHERE job_id = j.id LIMIT 1) AS source FROM jobs j',
  );
  await db.tx(async (q) => {
    for (const j of all)
      await save(
        q,
        j.id,
        derive({
          title: j.title,
          description: j.description,
          locations: j.locations,
          terms: j.terms,
          lengths: j.lengths,
          listedWork: j.listed_work,
          source: j.source ?? '',
        }),
        j,
      );
  });
  return all.length;
}
