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
  'alstom',
  'aecon',
  'bombardier',
  'celestica',
  'cn',
  'cae',
  'cgi',
  'magna',
  'magna international',
  'qualcomm',
  'boston scientific',
  'l3harris',
  'lockheed martin',
  'honeywell',
  'rio tinto',
  'canadian tire',
  'sun life',
  'manulife',
  'canada life',
  'desjardins',
  'national bank of canada',
  'national bank',
  'enbridge',
  'tc energy',
  'suncor',
  'suncor energy',
  'canadian natural resources',
  'trans mountain',
  'opg',
  'ontario power generation',
  'hydro one',
  'hydro-québec',
  'bruce power',
  'pcl construction',
  'general motors',
  'ford',
  'toyota',
  'honda',
  'autodesk',
  'blackberry',
  'robinhood',
  'pinterest',
  'asana',
  'dialpad',
  'hootsuite',
  'lightspeed',
  '1password',
  'cohere',
  'veeva systems',
  'chubb',
  'pepsico',
  'nestlé',
  'walmart',
  'costco',
  'sobeys',
  'mcdonald’s',
  'l’oréal',
  'unilever',
  'procter & gamble',
  'johnson & johnson',
  'pfizer',
  'sanofi',
  'astrazeneca',
  'roche',
  'thales',
  'ericsson',
  'nokia',
  'huawei',
  'dell',
  'hp',
  'lenovo',
  'broadcom',
  'micron',
  'synopsys',
  'general dynamics',
  'tower research capital',
  'citadel',
  'jane street',
  'goldman sachs',
  'morgan stanley',
  'jpmorgan',
  'jpmorgan chase',
  'blackrock',
  'moneris',
  'interac',
  'intact',
  'td securities',
  'cpp investments',
  'omers',
  'otpp',
  'geotab',
  'turner & townsend',
  'videotron',
  'vidéotron',
  'superhuman',
  'sony interactive entertainment',
  'playstation',
  'rivian and volkswagen group technologies',
  'extreme networks',
  'arc’teryx',
]);
const ENDING = ',? (inc|ltd|corp|canada)\\.?$';
/** For the database: the same list, and how to write a company's name before looking for it there. */
export const WELL_KNOWN = [...FAMOUS];
export const plainName = (column: string): string => `regexp_replace(lower(${column}), '${ENDING}', '')`;
export const isWellKnown = (company: string): boolean =>
  FAMOUS.has(company.toLowerCase().replace(new RegExp(ENDING, 'i'), ''));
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
  if (isWellKnown(s.company)) more('A very well known employer');
  if (s.lists > 1) more(`Found on ${s.lists} lists`);
  if (s.remote) more('Remote, so people anywhere can apply');
  else if (s.locations.some((l) => BIG.test(l))) more('In a big city');
  else if (s.locations.length === 1 && /,/.test(s.locations[0]!)) fewer('Outside the biggest cities');
  if (s.skills >= 5) fewer(`Asks for ${s.skills} specific skills`);
  const steps = reasons.reduce((n, r) => n + (r.more ? 1 : -1), 0);
  return { level: steps >= 2 ? 'higher' : steps <= -1 ? 'lower' : 'typical', reasons };
}
