import type { DetailAdapter } from '../../core/types.ts';
import { htmlToText } from '../../core/text.ts';

export function workdayApiUrl(url: URL): string | null {
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.indexOf('job');
  if (i < 1 || i === parts.length - 1) return null;
  const rest = parts.slice(i);
  const apply = rest.indexOf('apply');
  if (apply > 0) rest.length = apply;
  return `https://${url.hostname}/wday/cxs/${url.hostname.split('.')[0]}/${parts[i - 1]}/${rest.join('/')}`;
}

export const workday: DetailAdapter = {
  id: 'workday',
  matches: (u) => /\.myworkdayjobs\.com$/.test(u.hostname) && workdayApiUrl(u) !== null,
  async fetch(url, http) {
    const r = await http.json<{ jobPostingInfo?: { title: string; jobDescription: string } }>(workdayApiUrl(url)!);
    if (!r.jobPostingInfo?.jobDescription) throw new Error('Workday returned no description');
    return { title: r.jobPostingInfo.title, description: htmlToText(r.jobPostingInfo.jobDescription) };
  },
};
