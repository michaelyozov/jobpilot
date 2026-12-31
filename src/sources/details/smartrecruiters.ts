import type { DetailAdapter } from '../../core/types.ts';
import { jobText } from '../../core/text.ts';

export const smartrecruiters: DetailAdapter = {
  id: 'smartrecruiters',
  matches: (u) => u.hostname === 'jobs.smartrecruiters.com' && /^\/[^/]+\/\d+/.test(u.pathname),
  async fetch(url, http) {
    const [, company, id] = /^\/([^/]+)\/(\d+)/.exec(url.pathname)!;
    const r = await http.json<{
      name: string;
      jobAd?: { sections?: Record<string, { title?: string; text?: string }> };
    }>(`https://api.smartrecruiters.com/v1/companies/${company}/postings/${id}`);
    const description = Object.values(r.jobAd?.sections ?? {})
      .filter((s) => s?.text)
      .map((s) => `${s.title ?? ''}\n${jobText(s.text!)}`)
      .join('\n\n')
      .trim();
    if (!description) throw new Error('No readable job description on this page');
    return { title: r.name, description };
  },
};
