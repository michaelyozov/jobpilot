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
const DEGREE = /\b(?:computer science|software engineering|computer engineering|engineering|data science)\b/i;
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
  const a = r.kind === 'study' ? DEGREE.exec(r.text) : null,
    b = a && new RegExp(a[0], 'i').exec(p.text);
  return a && b ? { asked: a[0], shown: b[0] } : null;
}
/** The same matching everyone gets, run on Sam. Nothing here is written by hand except Sam's resume. */
export function pairsFor(post: Job['post'], sam: Profile = SAM): Pair[] {
  const text = post.map((b) => (b.kind === 'list' ? b.items.map((x) => `- ${x}`).join('\n') : b.text)).join('\n\n'),
    rows = match(requirementsIn(text), sam).filter((r) => r.text.length <= 150),
    used = new Set<string>(),
    have = rows.flatMap((r): Pair[] => {
      const both = r.state === 'have' ? shared(r) : null,
        p = r.proof[0];
      if (!both || !p || used.has(p.text)) return [];
      used.add(p.text);
      return [{ ask: r.text, ...both, asked: both.asked, line: p.text, shown: both.shown, where: p.where }];
    }),
    // One thing Sam can't show. Saying so is the point.
    none = rows.find((r) => r.state === 'none' && r.must && r.skills.length > 0 && r.text.length <= 110);
  return [
    ...have.slice(0, 3),
    ...(none && have.length ? [{ ask: none.text, asked: '', line: null, shown: '', where: '' }] : []),
  ];
}
let kept: { at: number; got: Example | null } | null = null;
const HOUR = 3_600_000;
/** A real open job where Sam's resume answers at least two lines. The same one for an hour, so the page stays quick. */
export async function example(api: Awaited<ReturnType<typeof engine>>): Promise<Example | null> {
  if (kept && Date.now() - kept.at < HOUR) return kept.got;
  const r = await api.jobs.$get({ query: { q: 'python', count: '60' } as never });
  if (!r.ok) return null;
  const list = (await r.json()) as { jobs: JobCard[] },
    look = list.jobs
      .sort((a, b) => Number(!!b.logo) + Number(b.hue !== null) - Number(!!a.logo) - Number(a.hue !== null))
      .slice(0, 20);
  let best: Example | null = null;
  for (const { id } of look) {
    const got = await api.jobs[':id'].$get({ param: { id: String(id) } });
    if (!got.ok) continue;
    const job = (await got.json()) as Job,
      pairs = pairsFor(job.post);
    if (pairs.filter((p) => p.line).length < 2 || pairs.length <= (best?.pairs.length ?? 0)) continue;
    best = { job, pairs };
    if (pairs.length === 4) break;
  }
  kept = { at: Date.now(), got: best };
  return best;
}
