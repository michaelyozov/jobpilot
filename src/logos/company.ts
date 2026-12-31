import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Job platforms. A link here says nothing about the employer's own website. */
const PLATFORMS =
  /(^|\.)(myworkday(jobs|site)?\.com|greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|bamboohr\.com|icims\.com|oraclecloud\.com|eightfold\.ai|csod\.com|dayforcehcm\.com|ultipro\.(ca|com)|ukg\.net|careerpuck\.com|workable\.com|jobvite\.com|successfactors\.(com|eu)|sapsf\.com|taleo\.net|simplify\.jobs|paylocity\.com|paycomonline\.net|adp\.com|recruitee\.com|breezy\.hr|rippling\.com|njoyn\.com|avature\.net|phenompeople\.com|applytojob\.com|teamtailor\.com|personio\.(com|de)|pinpointhq\.com|jobs2web\.com|brassring\.com|silkroad\.com|gem\.com|notion\.site|google\.com\/forms|linkedin\.com|indeed\.com|glassdoor\.[a-z.]+)$/;
const SECOND_LEVEL = /^(co|com|org|net|gov|ac|gc|on|qc|bc|ab)\.[a-z]{2}$/;

const plainName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
/** The key a company is listed under. Legal endings don't matter, every other word does. */
export const companyKey = (s: string): string =>
  plainName(s).replace(/( (inc|ltd|limited|llc|llp|corp|corporation|incorporated|ulc|plc))+$/, '');

export const LISTED = new Map(
  Object.entries(
    JSON.parse(readFileSync(join(import.meta.dirname, 'companies.json'), 'utf8')) as Record<string, string>,
  ).map(([name, domain]) => [companyKey(name), domain]),
);

export function siteOf(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, '').split('.');
  return parts.slice(SECOND_LEVEL.test(parts.slice(-2).join('.')) ? -3 : -2).join('.');
}

/**
 * The company's own website, or null when it isn't certain. A wrong logo is worse than none,
 * so a domain is used only if it is in the checked list, or the posting is on a site that carries the company's name.
 */
export function websiteOf(job: { company: string; url: string }, listed: Map<string, string> = LISTED): string | null {
  const known = listed.get(companyKey(job.company));
  if (known) return known;
  if (!URL.canParse(job.url)) return null;
  const { hostname, protocol } = new URL(job.url);
  if (protocol !== 'https:' || !hostname.includes('.') || /^[\d.]+$|:/.test(hostname) || PLATFORMS.test(hostname))
    return null;
  const site = siteOf(hostname),
    label = site.split('.')[0]!.replace(/-/g, ''),
    words = companyKey(job.company)
      .split(' ')
      .filter((w) => w !== 'and' && w !== 'the' && w !== 'of');
  const name = words.join(''),
    initials = words.map((w) => w[0]).join('');
  const same =
    label === name ||
    (initials.length > 1 && label === initials) ||
    (label.length > 2 && words[0] === label) ||
    (name.length > 2 && new RegExp(`^${name}(careers?|jobs?|inc|group|canada|corp|hq)$`, 'u').test(label));
  return same ? site : null;
}
