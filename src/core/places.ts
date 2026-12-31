/**
 * A simple place list: enough to know that Toronto is in Ontario and Markham is in the GTA.
 * Wave 1 replaces it with a full place tree.
 */
const PROVINCES: Record<string, string> = {
  ON: 'Ontario',
  QC: 'Quebec',
  BC: 'British Columbia',
  AB: 'Alberta',
  MB: 'Manitoba',
  SK: 'Saskatchewan',
  NS: 'Nova Scotia',
  NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  PE: 'Prince Edward Island',
  YT: 'Yukon',
  NT: 'Northwest Territories',
  NU: 'Nunavut',
};
const STATES: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
};
const COUNTRIES: Record<string, string> = {
  canada: 'Canada',
  can: 'Canada',
  'united states': 'United States',
  'united states of america': 'United States',
  usa: 'United States',
  us: 'United States',
  'u.s.': 'United States',
  'u.s.a.': 'United States',
  'united kingdom': 'United Kingdom',
  uk: 'United Kingdom',
  england: 'United Kingdom',
  india: 'India',
  germany: 'Germany',
  france: 'France',
  ireland: 'Ireland',
  australia: 'Australia',
  singapore: 'Singapore',
  japan: 'Japan',
  china: 'China',
  mexico: 'Mexico',
  brazil: 'Brazil',
  poland: 'Poland',
  spain: 'Spain',
  netherlands: 'Netherlands',
  israel: 'Israel',
  switzerland: 'Switzerland',
  romania: 'Romania',
};
const GTA = [
  'Toronto',
  'North York',
  'Scarborough',
  'Etobicoke',
  'York',
  'East York',
  'Markham',
  'Mississauga',
  'Vaughan',
  'Concord',
  'Woodbridge',
  'Thornhill',
  'Richmond Hill',
  'Aurora',
  'Newmarket',
  'King City',
  'Whitchurch-Stouffville',
  'Stouffville',
  'Georgina',
  'Brampton',
  'Caledon',
  'Bolton',
  'Oakville',
  'Burlington',
  'Milton',
  'Halton Hills',
  'Georgetown',
  'Pickering',
  'Ajax',
  'Whitby',
  'Oshawa',
  'Clarington',
  'Bowmanville',
  'Uxbridge',
];
const WATERLOO = ['Waterloo', 'Kitchener', 'Cambridge'];
const VANCOUVER = [
  'Vancouver',
  'North Vancouver',
  'West Vancouver',
  'Burnaby',
  'Richmond',
  'Surrey',
  'Coquitlam',
  'New Westminster',
  'Delta',
  'Langley',
];
const REGIONS: Record<string, { cities: string[]; province: string }> = {};
for (const n of ['gta', 'greater toronto area', 'greater toronto', 'toronto area'])
  REGIONS[n] = { cities: GTA, province: 'Ontario' };
for (const n of ['waterloo region', 'kitchener-waterloo', 'kw', 'tri-cities'])
  REGIONS[n] = { cities: WATERLOO, province: 'Ontario' };
for (const n of ['greater vancouver', 'metro vancouver', 'lower mainland', 'gva'])
  REGIONS[n] = { cities: VANCOUVER, province: 'British Columbia' };
const CITIES: Record<string, string[]> = {
  Ontario: [
    ...GTA,
    ...WATERLOO,
    'Ottawa',
    'Kanata',
    'Nepean',
    'Gloucester',
    'Hamilton',
    'London',
    'Guelph',
    'Windsor',
    'Kingston',
    'Barrie',
    'Sudbury',
    'Thunder Bay',
    'St. Catharines',
    'Niagara Falls',
    'Welland',
    'Brantford',
    'Peterborough',
    'Sarnia',
    'Belleville',
    'Sault Ste. Marie',
    'North Bay',
    'Orillia',
    'Stratford',
    'Woodstock',
    'Chalk River',
    'Tiverton',
    'Alliston',
    'Cornwall',
  ],
  Quebec: [
    'Montreal',
    'Laval',
    'Quebec City',
    'Gatineau',
    'Dorval',
    'Longueuil',
    'Sherbrooke',
    'Mirabel',
    'Pointe-Claire',
    'Saint-Laurent',
    'Brossard',
    'Levis',
    'Trois-Rivieres',
    'Bromont',
  ],
  'British Columbia': [...VANCOUVER, 'Victoria', 'Kelowna', 'Kamloops', 'Nanaimo'],
  Alberta: ['Calgary', 'Edmonton', 'Red Deer', 'Lethbridge', 'Fort McMurray'],
  Manitoba: ['Winnipeg'],
  Saskatchewan: ['Saskatoon', 'Regina'],
  'Nova Scotia': ['Halifax', 'Dartmouth'],
  'New Brunswick': ['Fredericton', 'Moncton', 'Saint John'],
  'Newfoundland and Labrador': ["St. John's"],
  'Prince Edward Island': ['Charlottetown'],
};
/** City names that are common elsewhere too. Alone, they don't prove a province. */
const SHARED = new Set([
  'london',
  'cambridge',
  'york',
  'richmond',
  'hamilton',
  'kingston',
  'windsor',
  'burlington',
  'aurora',
  'milton',
  'georgetown',
  'bolton',
  'concord',
  'gloucester',
  'woodstock',
  'stratford',
  'belleville',
  'delta',
  'surrey',
  'victoria',
  'dartmouth',
  'peterborough',
  'cornwall',
  'waterloo',
  'vancouver',
  'welland',
  'langley',
]);

const clean = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();
const cityProvince = new Map(
  Object.entries(CITIES).flatMap(([p, cs]) => cs.map((c) => [clean(c).toLowerCase(), p] as const)),
);
const provinceNames = new Map([
  ...Object.entries(PROVINCES).map(([, n]) => [n.toLowerCase(), n] as const),
  ['ont', 'Ontario'],
  ['ont.', 'Ontario'],
  ['que', 'Quebec'],
  ['que.', 'Quebec'],
  ['newfoundland', 'Newfoundland and Labrador'],
]);
const stateNames = new Map(Object.values(STATES).map((n) => [n.toLowerCase(), n]));

export interface Place {
  names: string[];
  region: string | null;
  country: string | null;
  remote: boolean;
  /** No recognizable place at all, such as "Multiple Locations". */ vague: boolean;
}

const VAGUE =
  /^(\d+ |multiple |various |several |many |all |other |flexible|to be |tbd|any)|^(locations?|hybrid|on-?site|in-?office|office|remote|work from home|wfh|anywhere)$/i;
const NOISE =
  /^(remote|hybrid|on-?site|in-?office|office|head ?office|hq|in|or|and|the|work from home|wfh|anywhere|area|based)$/i;

export function parsePlace(text: string): Place {
  const remote = /\b(remote|work from home|wfh|anywhere)\b/i.test(text);
  const parts = clean(text)
    .replace(/\b(remote|hybrid|on-?site)\b/gi, ' | $1 | ')
    .split(/[,;|/()\[\]:]|\s[-–—]\s|(?<=\b[A-Z]{2,3})-(?=[A-Z])/)
    .map((x) => x.replace(/^\s*(in|or|and)\s+/i, '').trim())
    .filter(Boolean);
  let country: string | null = null,
    region: string | null = null,
    ca = false;
  const names: string[] = [],
    states: string[] = [];
  for (let part of parts) {
    // "Toronto ON" without a comma.
    const tail = /^(.+?)\s+([A-Z]{2})$/.exec(part);
    if (tail && (PROVINCES[tail[2]!] || STATES[tail[2]!])) {
      parts.push(tail[2]!);
      part = tail[1]!;
    }
    const low = part.toLowerCase();
    if (part === 'CA') {
      ca = true;
      continue;
    }
    if (COUNTRIES[low] && (low.length > 3 || part === part.toUpperCase())) {
      country ??= COUNTRIES[low]!;
      continue;
    }
    if (PROVINCES[part]) {
      region ??= PROVINCES[part]!;
      continue;
    }
    if (STATES[part]) {
      states.push(STATES[part]!);
      continue;
    }
    if (NOISE.test(part) || VAGUE.test(part)) continue;
    names.push(low);
  }
  const first = names.find((n) => provinceNames.has(n));
  // "Ontario, CA" and "Ontario, CA, USA" are a city in California.
  const california =
    ca &&
    !region &&
    (country === 'United States' || (country === null && !names.some((n) => cityProvince.has(n) && !SHARED.has(n))));
  if (california) states.push('California');
  else if (ca) country ??= 'Canada';
  if (!region && first && country !== 'United States' && !california && !states.length)
    region = provinceNames.get(first)!;
  if (!region) {
    const s = states[0] ?? names.map((n) => stateNames.get(n)).find(Boolean);
    if (s && country !== 'Canada') {
      region = s;
      country ??= 'United States';
    }
  }
  if (!region && (country === null || country === 'Canada')) {
    const city = names.find((n) => cityProvince.has(n) && (country === 'Canada' || !SHARED.has(n)));
    if (city) region = cityProvince.get(city)!;
    else {
      const r = names.map((n) => REGIONS[n]).find(Boolean);
      if (r) region = r.province;
    }
  }
  if (region && [...Object.values(PROVINCES)].includes(region)) country ??= 'Canada';
  return { names, region, country, remote, vague: !names.length && !region && !country };
}

export type Fit = 'yes' | 'no' | 'unknown';

function fitsPlace(loc: Place, text: string, wanted: string, inCanada: boolean): Fit {
  const set = REGIONS[clean(wanted).toLowerCase()];
  if (set) {
    if ((loc.region && loc.region !== set.province) || (loc.country && loc.country !== 'Canada')) return 'no';
    if (
      loc.names.some(
        (n) =>
          REGIONS[n] === set ||
          REGIONS[n]?.cities === set.cities ||
          set.cities.some((c) => clean(c).toLowerCase() === n && (loc.region || !SHARED.has(n))),
      )
    )
      return 'yes';
    return loc.names.some((n) => !provinceNames.has(n)) ? 'no' : 'unknown';
  }
  const want = parsePlace(wanted),
    city = want.names.find((n) => !provinceNames.has(n) || !want.region);
  if (inCanada && city && !want.country && cityProvince.has(city)) {
    want.country = 'Canada';
    want.region = cityProvince.get(city)!;
  }
  if (want.country && loc.country && want.country !== loc.country) return 'no';
  if (want.region && loc.region && want.region !== loc.region) return 'no';
  if (city) {
    if (loc.names.some((n) => n === city || ` ${n.replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${city} `)))
      return 'yes';
    return loc.names.some((n) => !provinceNames.has(n)) ? 'no' : 'unknown';
  }
  if (want.region) return loc.region ? 'yes' : loc.names.length ? 'no' : 'unknown';
  if (want.country) return loc.country ? 'yes' : loc.names.length ? 'no' : 'unknown';
  return clean(text).toLowerCase().includes(clean(wanted).toLowerCase()) ? 'yes' : 'no';
}

/** Yes, no, or unknown when the text is too vague to tell, such as "Canada" or "Multiple locations". */
export function placeFit(text: string, c: { places: string[]; remoteCountry: string | null }): Fit {
  const loc = parsePlace(text);
  // Aurora is in Ontario, Illinois and Colorado. The rest of the search says which one is meant.
  const inCanada = [...c.places, c.remoteCountry ?? ''].some(
    (p) => REGIONS[clean(p).toLowerCase()] || parsePlace(p).country === 'Canada',
  );
  const fits = c.places.map((p) => fitsPlace(loc, text, p, inCanada));
  if (loc.remote && c.remoteCountry !== null) {
    const home = parsePlace(c.remoteCountry).country ?? c.remoteCountry;
    fits.push(
      loc.country
        ? loc.country.toLowerCase() === home.toLowerCase()
          ? 'yes'
          : 'no'
        : loc.names.length
          ? 'no'
          : 'unknown',
    );
  }
  return fits.includes('yes') ? 'yes' : fits.includes('unknown') ? 'unknown' : 'no';
}
