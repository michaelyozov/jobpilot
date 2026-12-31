import type { DetailAdapter } from '../../core/types.ts';
import { jobText } from '../../core/text.ts';

export const bamboohr: DetailAdapter = {
  id: 'bamboohr',
  matches: (u) => /\.bamboohr\.com$/.test(u.hostname) && /^\/careers\/\d+/.test(u.pathname),
  async fetch(url, http) {
    const id = /\d+/.exec(url.pathname)![0];
    const job = (
      await http.json<{ result?: { jobOpening?: { jobOpeningName: string; description?: string } } }>(
        `https://${url.hostname}/careers/${id}/detail`,
      )
    ).result?.jobOpening;
    if (!job?.description) throw new Error('No readable job description on this page');
    return { title: job.jobOpeningName, description: jobText(job.description) };
  },
};
