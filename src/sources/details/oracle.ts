import type { DetailAdapter } from '../../core/types.ts';
import { jobText } from '../../core/text.ts';

const PAGE = /^\/hcmUI\/CandidateExperience\/[^/]+\/sites\/([\w-]+)\/(?:[^?]*\/)?job\/(\w+)/i;
/** Oracle's page is empty until it loads the job. This is the public address it loads it from. */
export function oracleApiUrl(url: URL): string | null {
  const m = PAGE.exec(url.pathname);
  if (!m) return null;
  return `https://${url.hostname}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${m[2]}%22,siteNumber=${m[1]}`;
}
interface Job {
  Title?: string;
  ExternalDescriptionStr?: string | null;
  ExternalResponsibilitiesStr?: string | null;
  ExternalQualificationsStr?: string | null;
}
export const oracle: DetailAdapter = {
  id: 'oracle',
  matches: (u) => /\.oraclecloud\.com$/.test(u.hostname) && oracleApiUrl(u) !== null,
  async fetch(url, http) {
    const job = (await http.json<{ items?: Job[] }>(oracleApiUrl(url)!)).items?.[0],
      part = (heading: string, html?: string | null) => (html?.trim() ? `<h2>${heading}</h2>${html}` : ''),
      description = jobText(
        (job?.ExternalDescriptionStr ?? '') +
          part('Responsibilities', job?.ExternalResponsibilitiesStr) +
          part('Qualifications', job?.ExternalQualificationsStr),
      );
    if (!description) throw new Error('Oracle returned no description');
    return { title: job?.Title, description };
  },
};
