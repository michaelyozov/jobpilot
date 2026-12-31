export type Level = 'lower' | 'typical' | 'higher';
export interface Guess {
  level: Level;
  reasons: { text: string; more: boolean }[];
}
/** Employers most students have heard of. A plain list, so anyone can see and argue with it. */
const FAMOUS = new Set([
  'google',
  'apple',
  'microsoft',
  'amazon',
  'meta',
  'netflix',
  'nvidia',
  'shopify',
  'tesla',
  'ibm',
  'intel',
  'amd',
  'uber',
  'stripe',
  'salesforce',
  'adobe',
  'oracle',
  'cisco',
  'sap',
  'spotify',
  'bloomberg',
  'rbc',
  'royal bank of canada',
  'td',
  'td bank',
  'scotiabank',
  'bmo',
  'cibc',
  'deloitte',
  'kpmg',
  'pwc',
  'ey',
  'accenture',
  'electronic arts',
  'ubisoft',
  'wealthsimple',
  'tiktok',
  'databricks',
  'openai',
  'anthropic',
  'lyft',
  'doordash',
  'roblox',
  'sony',
  'samsung',
  'siemens',
  'bell',
  'rogers',
  'telus',
  'air canada',
  'loblaw',
  'capital one',
]);
const BIG = /\b(toronto|vancouver|montr[eé]al)\b/i;
export interface Signals {
  company: string;
  openDays: number | null;
  lists: number;
  remote: boolean;
  locations: string[];
  skills: number;
}
/** A labeled guess from things we can really know. Each signal is one step. */
export function compete(s: Signals): Guess {
  const reasons: Guess['reasons'] = [],
    more = (text: string) => reasons.push({ text, more: true }),
    fewer = (text: string) => reasons.push({ text, more: false });
  if (s.openDays !== null && s.openDays >= 21) more(`Open for ${s.openDays} days`);
  else if (s.openDays !== null && s.openDays < 3)
    fewer(s.openDays < 1 ? 'Posted today' : `Open for only ${s.openDays} day${s.openDays === 1 ? '' : 's'}`);
  if (FAMOUS.has(s.company.toLowerCase().replace(/,? (inc|ltd|corp|canada)\.?$/i, '')))
    more('A very well known employer');
  if (s.lists > 1) more(`Found on ${s.lists} lists`);
  if (s.remote) more('Remote, so people anywhere can apply');
  else if (s.locations.some((l) => BIG.test(l))) more('In a big city');
  else if (s.locations.length === 1 && /,/.test(s.locations[0]!)) fewer('Outside the biggest cities');
  if (s.skills >= 5) fewer(`Asks for ${s.skills} specific skills`);
  const steps = reasons.reduce((n, r) => n + (r.more ? 1 : -1), 0);
  return { level: steps >= 2 ? 'higher' : steps <= -1 ? 'lower' : 'typical', reasons };
}
