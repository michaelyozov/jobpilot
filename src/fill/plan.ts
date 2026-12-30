import type { Profile } from '../resume/profile.ts';
import { hasWord } from '../core/matching.ts';

export interface Field { ref: string; kind: 'text' | 'textarea' | 'select' | 'combobox' | 'radio' | 'checkbox' | 'file'; type: string; label: string; required: boolean; options: { ref: string; label: string }[]; value: string }
export interface Answers {
  country: string; /** Countries where the user may work without sponsorship. */ workCountries: string[];
  degreeLevel: string; startDate: string; salary: string; relocate: '' | 'Yes' | 'No'; saved: { question: string; answer: string }[];
}
export const NO_ANSWERS: Answers = { country: '', workCountries: [], degreeLevel: '', startDate: '', salary: '', relocate: '', saved: [] };
export type Step = { field: Field; do: 'fill'; value: string } | { field: Field; do: 'keep' } | { field: Field; do: 'ask'; why: string };

export const questionKey = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\(?\b(required|optional)\b\)?|[*✱]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Personal, legal or consent questions. These are always the user's to answer, even if an answer was saved. */
const PRIVATE = /\b(gender|sex|sexual|pronouns?|race|racial|ethnic\w*|hispanic|latin[oax]|veteran|disab\w+|indigenous|aboriginal|visible minority|lgbt\w*|transgender|religio\w+|marital|date of birth|birth ?date|age|social (security|insurance)|passport|criminal|convict\w*|felony|consent|certify|acknowledge|i agree|agree to|terms (?:and|&) conditions|terms of (?:use|service|employment)|identify as|self[- ]?identif\w*|privacy|signature|attest\w*|accommodation)\b/i;
export const isPrivate = (label: string) => PRIVATE.test(label);

const COUNTRIES = ['Canada', 'United States', 'United Kingdom', 'Australia', 'India', 'Germany', 'France', 'Ireland', 'Netherlands', 'Singapore', 'Japan', 'Israel', 'Poland', 'Spain', 'Mexico', 'Brazil'];
function countryIn(text: string): string | null {
  const t = text.replace(/\b(U\.S\.A?\.?|USA|US)(?=\W|$)/g, 'United States').replace(/\bU\.?K\.?(?=\W|$)/g, 'United Kingdom');
  const found = COUNTRIES.filter((c) => hasWord(t, c));
  return found.length === 1 ? found[0]! : null;
}

const WHERE = String.raw`(?: (?:in|within) (?:the )?(?:COUNTRY|country (?:where|in which) (?:this|the) (?:job|role|position) is (?:located|based)))?`;
/** The only questions answered automatically. Each must match in full, so extra words mean the user answers. */
const MAY_WORK = [
  new RegExp(`^are you (?:currently )?(?:legally )?(?:authori[sz]ed|eligible|entitled|permitted|allowed) to (?:legally |lawfully )?work${WHERE}(?: without (?:requiring |needing )?(?:visa |employer |immigration )?sponsorship)?$`),
  new RegExp(`^do you (?:currently )?have (?:the )?(?:legal )?(?:right|authori[sz]ation) to (?:legally )?work${WHERE}(?: without (?:requiring |needing )?(?:visa |employer |immigration )?sponsorship)?$`),
];
const NEEDS_SPONSOR = [
  new RegExp(`^(?:will|do|would) you (?:now or (?:in the future|later) |currently |ever )?(?:require|need) (?:employer |visa |immigration |work visa )*sponsorship(?: now or in the future)?(?: to (?:legally )?work| for employment(?: visa status)?)?${WHERE}(?: with .+)?(?: now or in the future)?$`),
];

/**
 * Yes or no to a work-permission question, or null when it isn't certain.
 * A wrong answer here is a false legal statement, so anything unfamiliar is left blank. That includes
 * questions about visas and permits: someone with an open permit needs no sponsor but does need a permit.
 */
export function workPermission(label: string, a: Answers, jobLocations: string[]): 'Yes' | 'No' | null {
  const named = countryIn(label), country = named ?? countryIn(jobLocations.join(' ; '));
  if (!country || !a.workCountries.some((c) => c.toLowerCase() === country.toLowerCase())) return null;
  let q = ` ${questionKey(label.replace(/\bU\.S\.(?:A\.)?/g, 'US').replace(/\bU\.K\./g, 'UK'))} `;
  if (named) q = q.replace(/ (?:united states of america|united states|usa|us|united kingdom|uk) /, ' COUNTRY ').replace(` ${named.toLowerCase()} `, ' COUNTRY ');
  q = q.trim();
  if (MAY_WORK.some((re) => re.test(q))) return 'Yes';
  return NEEDS_SPONSOR.some((re) => re.test(q)) ? 'No' : null;
}

/** Resume headings are often all capitals. Forms want normal capitalization. */
export const formName = (n: string) => n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()) : n;

function known(f: Field, p: Profile, a: Answers, locations: string[]): string | null {
  const q = questionKey(f.label), c = p.contact, full = formName(c.name), names = full.split(/\s+/);
  const link = (re: RegExp) => { const l = c.links.find((x) => re.test(x)); return l ? (/^https?:/.test(l) ? l : `https://${l}`) : ''; };
  const current = p.experience.find((e) => /present|current|now/i.test(e.dates)), school = p.education[0];
  const rules: [RegExp, string | undefined][] = [
    [/^(legal )?(first|given) name$/, names[0]], [/^(legal )?(last|family) name$|^surname$/, names.length > 1 ? names.at(-1) : ''],
    [/^(your )?(full |legal )*name$/, full], [/^(your )?e ?mail( address)?$/, c.email], [/^(your )?(mobile |cell )?(phone|telephone)( number)?$|^mobile( number)?$/, c.phone],
    [/linkedin/, link(/linkedin\.com/i)], [/github/, link(/github\.com/i)], [/^(personal )?(website|portfolio)( url| link)?$/, link(/^(?!.*(linkedin|github)\.com)/i)],
    [/^country( of residence)?$/, a.country], [/^(current )?(location|city)( city)?$|^where are you (currently )?(located|based)$/, c.location],
    [/^current (company|employer)( name)?$/, current?.org], [/^current (job )?title$/, current?.title],
    [/^(school|university|college|institution)( name)?$/, school?.school], [/^degree( type| level)?$/, a.degreeLevel],
    [/^(earliest |available |desired |preferred )*(start date|date available)$|^when can you start/, a.startDate],
    [/^(desired |expected )?(salary|compensation)( expectations?| requirements?)?$/, a.salary],
    [/^are you (willing|able|open) to relocate$|^willing to relocate$/, a.relocate],
  ];
  for (const [re, v] of rules) if (re.test(q)) return v || null;
  return workPermission(f.label, a, locations);
}

export function pick(options: Field['options'], answer: string): Field['options'][number] | null {
  const n = questionKey(answer); if (!n) return null;
  const exact = options.filter((o) => questionKey(o.label) === n); if (exact.length) return exact[0]!;
  const starts = options.filter((o) => questionKey(o.label).startsWith(`${n} `)); return starts.length === 1 ? starts[0]! : null;
}

/** Decide everything before touching the page. Anything uncertain is left for the user. */
export function plan(fields: Field[], p: Profile, a: Answers, locations: string[]): Step[] {
  const saved = new Map(a.saved.map((s) => [questionKey(s.question), s.answer]));
  return fields.map((field): Step => {
    const ask = (why: string): Step => ({ field, do: 'ask', why });
    if (field.kind === 'file') return /resume|\bcv\b/i.test(field.label) ? { field, do: 'fill', value: 'resume' } : ask('Attach this yourself if you want to');
    if (isPrivate(field.label)) return ask('Personal or legal question');
    const value = saved.get(questionKey(field.label)) || known(field, p, a, locations);
    if (!value) return field.value ? { field, do: 'keep' } : ask(field.required ? 'Needs your answer' : 'Optional');
    if (questionKey(field.value) === questionKey(value)) return { field, do: 'keep' };
    if (['select', 'radio', 'checkbox'].includes(field.kind) && !pick(field.options, value)) return ask(`None of the choices match "${value}"`);
    return { field, do: 'fill', value };
  });
}
