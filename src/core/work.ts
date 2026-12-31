export type Work = 'remote' | 'hybrid' | 'onsite';
const SAY: [Work, RegExp][] = [
  ['hybrid', /\bhybrid(?:e\b|\b)/i],
  ['remote', /\bremote\b|à distance/i],
  ['onsite', /\b(?:on-?site|in-?office|in[- ]person)\b|sur place|présentiel/i],
];
const JOB = '(?:role|position|job|internship|co-?op|opportunity|placement|work term)',
  SITE = '(?:on-?site|in-?office|in[- ]person)',
  HOW = `(?:hybride?|(?:fully |100% )?remote|(?:fully |100% )?${SITE}|à distance|sur place|(?:en )?présentiel)`;
const N = String.raw`(?:[1-4]|one|two|three|four)(?: \([1-4]\))?(?:\s*(?:-|–|to|or)\s*(?:[1-4]|one|two|three|four))?\+?`,
  WEEK = String.raw`${N} (?:days?|times) (?:a|per|each|\/) ?week`;
/**
 * Phrases that describe this job, surest first, so "hybrid cloud" and "remote sensors" don't count.
 * "Hybrid" comes before "in office", because posts often say "in-office on a hybrid schedule".
 */
const ABOUT: [RegExp, Work | null][] = [
  [new RegExp(String.raw`\bremote (?:position|type)\s*:\s*(${HOW}|yes|no)\b`, 'i'), null],
  // "In person or hybrid" doesn't settle it.
  [
    new RegExp(
      String.raw`(?:\b(?:work(?:ing|place)? (?:arrangement|model|type|style|mode|setting|location type|location)|location(?: type)?|job type)|modèle de travail)\s*[:\-–]\s*(${HOW})(?![\p{L}])(?! or\b)`,
      'iu',
    ),
    null,
  ],
  [
    new RegExp(
      String.raw`\b(?:on|follows|with) an? hybrid (?:schedule|basis)\b|\bwork(?:ing)? hybrid (?:from|in|at|out of)\b|\beligible for (?:the |our )?hybrid work|\b${JOB} (?:is|will be|offers|follows)(?: an?)? hybrid\b|\bhybrid (?:${JOB}|(?:work|working) (?:model|schedule|environment|setting))\b`,
      'i',
    ),
    'hybrid',
  ],
  [
    new RegExp(
      String.raw`\b(?:office|${SITE})\b[^.!?]{0,50}?\b${WEEK}\b|\b${WEEK} (?:in|at|from|on)(?: the| our| an?)?(?: \w+)? ?(?:office|site)\b|\b${WEEK} ${SITE}\b`,
      'i',
    ),
    'hybrid',
  ],
  [new RegExp(String.raw`\b${JOB} (?:is|will be)(?: for)?(?: an?)? (${HOW})\b`, 'i'), null],
  [
    new RegExp(
      String.raw`\b((?:fully |100% )?(?:remote|${SITE})) (?:${JOB}|(?:work|working) (?:model|arrangement|schedule|environment|setting))\b|\b(fully remote) (?:workplace|company|team)\b|\bwork (on-?site) at our\b`,
      'i',
    ),
    null,
  ],
];
const which = (s: string): Work[] => SAY.filter(([, re]) => re.test(s)).map(([w]) => w);

/** How the work is done, only when the post says so with no doubt. Null means it isn't stated, or that it depends on the place. */
export function workIn(locations: string[], title: string, description: string): Work | null {
  const said = locations.map((l) => which(l)[0] ?? null);
  if (said.some(Boolean)) return said.every((w) => w === said[0]) ? said[0]! : null;
  const inTitle = which(title);
  if (inTitle.length === 1) return inTitle[0]!;
  const text = description.replace(/\s+/g, ' ');
  for (const [re, means] of ABOUT) {
    const m = re.exec(text);
    if (m && /^no$/i.test(m[1] ?? '')) return null;
    if (m) return means ?? (/^yes$/i.test(m[1] ?? '') ? 'remote' : (which(m.slice(1).find(Boolean)!)[0] ?? null));
  }
  // Tags recruiters add for LinkedIn. Some posts carry two that disagree.
  const tags = new Set([...text.matchAll(/#LI-(hybrid|remote|onsite)\b/gi)].map((m) => m[1]!.toLowerCase()));
  return tags.size === 1 ? ([...tags][0] as Work) : null;
}
