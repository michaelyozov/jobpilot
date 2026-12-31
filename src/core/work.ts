export type Work = 'remote' | 'hybrid' | 'onsite';
const SAY: [Work, RegExp][] = [['hybrid', /\bhybrid\b/i], ['remote', /\bremote\b/i], ['onsite', /\b(on-?site|in-?office|in[- ]person)\b/i]];
const JOB = '(?:role|position|job|internship|co-?op|opportunity|placement|work term)', HOW = '(?:hybrid|(?:fully |100% )?remote|(?:fully |100% )?(?:on-?site|in-?office|in[- ]person))';
/** Phrases that describe this job, so "hybrid cloud" and "remote sensors" don't count. */
const ABOUT = [
  new RegExp(String.raw`\b(?:work(?:ing|place)? (?:arrangement|model|type|style|location|mode|setting)|location type|job type|remote type)\s*[:\-–]?\s*(${HOW})\b`, 'i'),
  new RegExp(String.raw`\b${JOB} (?:is|will be|offers|follows)(?: an?)? (${HOW})\b`, 'i'),
  new RegExp(String.raw`\b(${HOW}) (?:${JOB}|(?:work|working) (?:model|arrangement|schedule|environment|setting))\b`, 'i'),
];
const DAYS = /\b(?:[1-4]|one|two|three|four)(?:\s*(?:-|–|to|or)\s*(?:[1-4]|one|two|three|four))?\+? (?:days?|times) (?:a|per|each|\/) ?week (?:in|at|from) (?:the |our |an? )?\w* ?office\b|\boffice (?:at least )?(?:[1-4]|one|two|three|four)\+? days (?:a|per|each) week\b/i;
const which = (s: string): Work[] => SAY.filter(([, re]) => re.test(s)).map(([w]) => w);

/** How the work is done, only when the post says so with no doubt. Null means it isn't stated, or that it depends on the place. */
export function workIn(locations: string[], title: string, description: string): Work | null {
  const said = locations.map((l) => which(l)[0] ?? null);
  if (said.some(Boolean)) return said.every((w) => w === said[0]) ? said[0]! : null;
  const inTitle = which(title); if (inTitle.length === 1) return inTitle[0]!;
  const text = description.replace(/\s+/g, ' ');
  for (const re of ABOUT) { const m = re.exec(text); if (m) return which(m[1]!)[0] ?? null; }
  return DAYS.test(text) ? 'hybrid' : null;
}
