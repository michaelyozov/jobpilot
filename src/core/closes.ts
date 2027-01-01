const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const LEAD = String.raw`(?:application deadline|deadline to apply|deadline for applications|(?:job )?posting (?:close|closing|end) date|closing date|close date|applications? (?:close|are due|due|are open until|open until)|apply (?:by|before)|deadline)`;
const DATE = String.raw`(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\/(\d{1,2})\/(\d{4})|([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})|(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)\.?,? (\d{4})`;
const FIND = new RegExp(
  String.raw`\b${LEAD}\s*(?:date\s*)?(?:is|on|:|-|–)?\s*(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s*)?(?:${DATE})`,
  'i',
);
const month = (s: string) => MONTHS.findIndex((m) => s.length >= 3 && m.startsWith(s.toLowerCase())) + 1;

/** A line from where it starts to talk about closing. Some sites run two facts together, like "Hours: 37.5 Application Deadline: 01/15/2027". */
export function fromLead(text: string): string {
  const m = FIND.exec(text);
  return m && /:\s*\S+\s*$/.test(text.slice(0, m.index)) ? text.slice(m.index) : text;
}
/** The end of the closing day, when a post states one with no doubt. "02/03/2027" could be two days, so it counts as unknown. */
export function closesIn(text: string): number | null {
  const m = FIND.exec(text.replace(/\s+/g, ' '));
  if (!m) return null;
  let y: number, mo: number, d: number;
  if (m[1]) [y, mo, d] = [+m[1], +m[2]!, +m[3]!];
  else if (m[4]) {
    const [a, b] = [+m[4], +m[5]!];
    y = +m[6]!;
    if (a <= 12 && b <= 12 && a !== b) return null;
    [mo, d] = a > 12 ? [b, a] : [a, b];
  } else if (m[7]) [y, mo, d] = [+m[9]!, month(m[7]), +m[8]!];
  else [y, mo, d] = [+m[12]!, month(m[11]!), +m[10]!];
  const at = new Date(y, mo - 1, d, 23, 59);
  return mo && at.getMonth() === mo - 1 && at.getDate() === d ? at.getTime() : null;
}
