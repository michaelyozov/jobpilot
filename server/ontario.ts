/**
 * What an Ontario post says about pay, AI and the opening. Since 1 January 2026 many employers there have to say these.
 * Whether one had to is a legal question this can't answer, so it only reports what was found, with the sentence.
 * How the rules were tested: docs/product/ONTARIO.md.
 */
// One sentence at a time. A line break always ends a sentence.
const lines = (t: string): string[] =>
  t
    .split(/\n+/)
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=\S)/))
    .map((s) => s.replace(/[\u200b\u00a0]/g, ' ').trim())
    .filter(Boolean);

// PAY
const MONEY = /(?:\$|\bCAD\s?\$?|\bCA\$)\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?|\b(\d[\d,]*(?:\.\d+)?)\s?CAD\b/gi;
const PAY_WORD =
  /\b(?:pay|paid|pays|salary|salaries|wages?|compensation|hourly|hiring range|rate|per (?:hour|year|annum|month|week)|taux horaire|salaire|rémunération)\b|\/\s?(?:hr|hour|yr|year)\b/i;
const NOT_PAY =
  /\b(?:million|billion|revenue|assets|raised|funding|valuation|sales of|referral|reward|scholarship|stipend|bursary|allowance|reimburse\w*|budget|discount|donat\w+)\b|\$\s?[\d.,]+\s?(?:M|B|bn)\b/i;
const looksLikePay = (n: number) => (n >= 15 && n <= 150) || (n >= 500 && n <= 250000);
function pay(text: string): string | null {
  const all = lines(text);
  for (let i = 0; i < all.length; i++) {
    const near = all.slice(Math.max(0, i - 2), i + 1).join(' ');
    if (!PAY_WORD.test(near)) continue;
    for (const m of all[i]!.matchAll(MONEY)) {
      if (NOT_PAY.test(all[i]!.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30))) continue;
      const n = Number((m[1] ?? m[3]!).replace(/,/g, '')) * (m[2] ? 1000 : 1);
      if (looksLikePay(n)) return all[i]!;
    }
  }
  return null;
}

// AI IN HIRING
const AI = /\bartificial intelligence\b|\bA\.?I\.?(?=\W|$)|\bAI-(?:powered|based|enabled|assisted)\b/;
const USES = /\b(?:uses?|using|used|utili[sz]es?|leverag(?:e|es|ing)|embrace)\b/i;
const HIRING =
  /\b(?:screen(?:s|ing)?|assess(?:es|ing|ment)?|select(?:s|ing|ion)?|filter(?:s|ing)?|evaluat(?:e|es|ing|ion)|review(?:s|ing)?|rank(?:s|ing)?|match(?:es|ing)?)\b[^.]{0,60}\b(?:applicants?|applications?|candidates?|resumes?)\b|\b(?:our|its|the|this)\s+(?:(?:screening|assessment|recruitment|recruiting|hiring|and|selection),?\s+)+process(?:es)?\b/i;
const ABOUT_YOU =
  /\b(?:you|your|candidates?|applicants?)\s+(?:may|must|should|can|will|are)\b[^.]{0,30}\b(?:not\s+)?us(?:e|ing)\b/i;
// Headings, duties in a bullet list, and orders to the applicant.
const NOT_THEM = /^\s*(?:#|[•*\-–]|please\b)/i;
const NOT_USED = /\b(?:do(?:es)?|did|will|is|are)\s*(?:not|n['’]t)\b[^.]{0,40}\b(?:use[ds]?|using|involve|rely)\b/i;
function ai(text: string): { used: boolean; quote: string } | null {
  const s = lines(text).find(
    (s) => !NOT_THEM.test(s) && AI.test(s) && USES.test(s) && HIRING.test(s) && !ABOUT_YOU.test(s),
  );
  return s ? { used: !NOT_USED.test(s), quote: s } : null;
}

// VACANCY
const OPEN =
  /\b(?:existing|current|active|new|immediate|open)\b(?:,?\s+\w+){0,2}\s+vacanc(?:y|ies)\b|\bvacancy status\b|\bcurrently (?:available and )?vacant\b/i;
const NOT_OPEN =
  /\b(?:no|not)\b[^.]{0,30}\b(?:existing|current|immediate|active)\s+(?:vacanc(?:y|ies)|openings?)\b|\bfuture (?:opportunity|vacancy|opening) posting\b|\bbuilding a (?:talent |candidate )?pool\b/i;
const ABOUT_POST = /\b(?:post(?:ing|ed)?|job|role|position|opportunity|openings?|advertisement|vacancy status)\b/i;
function vacancy(text: string): { open: boolean; quote: string } | null {
  const all = lines(text);
  const no = all.find((s) => NOT_OPEN.test(s));
  if (no) return { open: false, quote: no };
  const yes = all.find((s) => OPEN.test(s) && ABOUT_POST.test(s));
  return yes ? { open: true, quote: yes } : null;
}

export interface Says {
  pay: { quote: string } | null;
  ai: { used: boolean; quote: string } | null;
  vacancy: { open: boolean; quote: string } | null;
}
const FRENCH = /\b(?:nous|vous|pour|avec|dans|une|les|des|est|sont|votre)\b/gi;
/** Null when there's nothing fair to say: another province, a post that wasn't read, or one in French. */
export function says(j: { areas: string[]; detail: string; description: string }): Says | null {
  if (!j.areas.includes('Ontario') || j.detail !== 'read' || j.description.length < 400) return null;
  const words = j.description.split(/\s+/).length;
  if ((j.description.match(FRENCH)?.length ?? 0) / words > 0.08) return null;
  const p = pay(j.description);
  return { pay: p ? { quote: p } : null, ai: ai(j.description), vacancy: vacancy(j.description) };
}
