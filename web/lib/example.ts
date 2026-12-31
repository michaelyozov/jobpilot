import 'server-only';
import { requirementsIn } from '../../server/facts.ts';
import { match, type Row } from '../../server/match.ts';
import type { Job, JobCard, Profile } from './api.ts';
import { SAM } from './sam.ts';
import type { engine } from './server.ts';

export interface Pair {
  /** What the post asks for, word for word. */
  ask: string;
  asked: string;
  /** Sam's own line that answers it, or null when nothing does. */
  line: string | null;
  shown: string;
  where: string;
}
export interface Example {
  job: Job;
  pairs: Pair[];
}
const DEGREE = /\b(?:computer science|software engineering|computer engineering|engineering|data science)\b/gi;
/** The words both sides share. Without some, the pair would be hard to believe, so it is left out. */
function shared(r: Row): { asked: string; shown: string } | null {
  const p = r.proof[0];
  if (!p) return null;
  for (const s of r.skills) {
    const re = new RegExp(`(?<![\\w+#])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w+#])`, 'i'),
      a = re.exec(r.text),
      b = re.exec(p.text);
    if (a && b) return { asked: a[0], shown: b[0] };
  }
  // "Graduating November 2028 or later" is answered by the end of the degree.
  const by = /\bgraduat/i.test(r.text) ? /\b[A-Z][a-z]{2,8} 20\d\d(?: or later)?/.exec(r.text) : null,
    end = by && /[A-Z][a-z]{2,8} 20\d\d$/.exec(p.text);
  if (by && end) return { asked: by[0], shown: end[0] };
  for (const [field] of r.kind === 'study' ? r.text.matchAll(DEGREE) : []) {
    const b = new RegExp(field, 'i').exec(p.text);
    if (b) return { asked: field, shown: b[0] };
  }
  return null;
}
/** The same matching everyone gets, run on Sam. Nothing here is written by hand except Sam's resume. */
export function pairsFor(post: Job['post'], sam: Profile = SAM): Pair[] {
  const text = post.map((b) => (b.kind === 'list' ? b.items.map((x) => `- ${x}`).join('\n') : b.text)).join('\n\n'),
    rows = match(requirementsIn(text), sam).filter((r) => r.text.length <= 150),
    used = new Set<string>(),
    have = rows.flatMap((r): Pair[] => {
      const both = r.state === 'have' ? shared(r) : null,
        p = r.proof[0];
      const key = `${p?.text} ${both?.shown}`;
      if (!both || !p || used.has(key)) return [];
      used.add(key);
      return [{ ask: r.text, ...both, asked: both.asked, line: p.text, shown: both.shown, where: p.where }];
    }),
    // One thing Sam can't show. Saying so is the point.
    none = rows.find((r) => r.state === 'none' && r.must && r.skills.length > 0 && r.text.length <= 110);
  return [
    ...have.slice(0, 3),
    ...(none && have.length ? [{ ask: none.text, asked: '', line: null, shown: '', where: '' }] : []),
  ];
}
/** More pairs first, then the shorter ones. */
const worth = (e: Example) => e.pairs.length * 1000 - e.pairs.reduce((n, p) => n + p.ask.length, 0);
let kept: { at: number; got: Example | null } | null = null;
const HOUR = 3_600_000;
/** A real open job where Sam's resume answers at least two lines. The same one for an hour, so the page stays quick. */
export async function example(api: Awaited<ReturnType<typeof engine>>): Promise<Example | null> {
  if (kept && Date.now() - kept.at < HOUR) return kept.got;
  const r = await api.jobs.$get({ query: { q: 'python', count: '100' } as never });
  if (!r.ok) return null;
  const list = (await r.json()) as { jobs: JobCard[] },
    look = list.jobs
      .sort((a, b) => Number(!!b.logo) + Number(b.hue !== null) - Number(!!a.logo) - Number(a.hue !== null))
      .slice(0, 60);
  const read = async (id: number): Promise<Example | null> => {
    const got = await api.jobs[':id'].$get({ param: { id: String(id) } });
    if (!got.ok) return null;
    const job = (await got.json()) as Job;
    return { job, pairs: pairsFor(job.post) };
  };
  let best: Example | null = null;
  // A few at a time, stopping at the first job with three answers and one honest gap.
  for (let i = 0; i < look.length && (best?.pairs.length ?? 0) < 4; i += 10)
    for (const e of await Promise.all(look.slice(i, i + 10).map((j) => read(j.id))))
      if (e && e.pairs.filter((p) => p.line).length > 1 && worth(e) > (best ? worth(best) : 0)) best = e;
  kept = { at: Date.now(), got: best };
  return best;
}
