/** Saves 30 real jobs from the running app for the design page. They stay on this computer: the posts belong to the employers. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { PoliteHttp } from '../../src/core/http.ts';
import { config } from '../server/config.ts';
import { blocks, type Block } from '../../src/core/blocks.ts';
import { painter } from '../../src/logos/image.ts';
import { websiteOf } from '../../src/logos/company.ts';
import { readFacts } from '../server/facts.ts';
import { compete } from '../server/competition.ts';
import { findLogo } from '../server/logos.ts';
import { match, tally } from '../server/match.ts';
import { SAM } from '../test/people.ts';

const engine = `http://127.0.0.1:${config.apiPort}/api`,
  get = async (path: string) =>
    (
      await fetch(engine + path).catch(() => {
        throw new Error('Start Workterm first, with npm start.');
      })
    ).json();
const cards = (await get('/jobs?count=100')).jobs as { id: number }[],
  posts = (await Promise.all(cards.map((c) => get(`/jobs/${c.id}`)))).map((j) => ({
    c: j.company as string,
    t: j.title as string,
    u: j.url as string,
    l: j.locations as string[],
    d: (j.post as Block[])
      .map((b) =>
        b.kind === 'heading'
          ? `\n## ${b.text}\n`
          : b.kind === 'list'
            ? b.items.map((i) => `• ${i}`).join('\n')
            : `\n${b.text}\n`,
      )
      .join('\n'),
  }));
const seen = new Map<string, number>(),
  picked = posts
    .filter((p) => {
      const n = seen.get(p.c) ?? 0;
      seen.set(p.c, n + 1);
      return n < 2 && p.d.length > 700;
    })
    .slice(0, 30);
const paint = await painter(),
  http = new PoliteHttp(),
  logos = new Map<string, Promise<{ png: Buffer; hue: number | null } | null>>();
const jobs = await Promise.all(
  picked.map(async (p, i) => {
    const site = websiteOf({ company: p.c, url: p.u });
    if (site && !logos.has(site))
      logos.set(
        site,
        findLogo(site, http, paint).catch(() => null),
      );
    const logo = site ? await logos.get(site)! : null,
      facts = readFacts({ title: p.t, description: p.d, locations: p.l }),
      rows = match(facts.requirements, SAM),
      openDays = (i * 7) % 26;
    return {
      id: i,
      company: p.c,
      title: p.t,
      locations: p.l,
      url: p.u,
      logo: logo ? `data:image/png;base64,${logo.png.toString('base64')}` : null,
      hue: logo?.hue ?? null,
      openDays,
      facts,
      rows,
      tally: tally(rows),
      guess: compete({
        company: p.c,
        openDays,
        lists: 1,
        remote: facts.work?.value === 'Remote',
        locations: p.l,
        skills: new Set(facts.requirements.flatMap((r) => r.skills)).size,
      }),
      post: blocks(p.d),
    };
  }),
);
await paint.close();
mkdirSync(new URL('private/', import.meta.url), { recursive: true });
writeFileSync(new URL('private/jobs.js', import.meta.url), `window.JOBS = ${JSON.stringify(jobs)};`);
console.log(
  jobs.length,
  'jobs',
  jobs.filter((j) => j.logo).length,
  'logos',
  jobs.filter((j) => j.hue !== null).length,
  'colors',
);
process.exit(0);
