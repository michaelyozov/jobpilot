import type { DetailAdapter } from '../../core/types.ts';
import { jobText } from '../../core/text.ts';

/** The JSON object that starts at this place in a page. Braces inside its text don't count. */
function objectAt(s: string, start: number): unknown {
  let depth = 0,
    quoted = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && !--depth) return JSON.parse(s.slice(start, i + 1));
  }
  return null;
}
/** UKG, once called UltiPro, puts the job in a script on its page. */
export const ultipro: DetailAdapter = {
  id: 'ultipro',
  matches: (u) => /^recruiting\d*\.ultipro\.(?:com|ca)$/.test(u.hostname) && /\/OpportunityDetail$/i.test(u.pathname),
  async fetch(url, http) {
    const html = await http.text(url.href),
      call = /CandidateOpportunityDetail\(\s*(?=\{)/.exec(html),
      job = call && (objectAt(html, call.index + call[0].length) as { Title?: string; Description?: string } | null);
    if (!job?.Description) throw new Error('UKG returned no description');
    return { title: job.Title, description: jobText(job.Description) };
  },
};
