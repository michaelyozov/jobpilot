import type { DetailAdapter } from '../../core/types.ts';
import { HttpError } from '../../core/http.ts';

export interface AshbyBoard {
  jobs: {
    id: string;
    title: string;
    jobUrl: string;
    location?: string;
    secondaryLocations?: { location: string }[];
    publishedAt?: string;
    descriptionPlain?: string;
  }[];
}
export const ashby: DetailAdapter = {
  id: 'ashby',
  matches: (u) => u.hostname === 'jobs.ashbyhq.com' && /^\/[^/]+\/[\da-f-]{36}/.test(u.pathname),
  async fetch(url, http) {
    const [board, id] = url.pathname.split('/').filter(Boolean);
    const api = `https://api.ashbyhq.com/posting-api/job-board/${board}`;
    const job = (await http.json<AshbyBoard>(api)).jobs.find((j) => j.id === id);
    if (!job) throw new HttpError(404, api);
    if (!job.descriptionPlain) throw new Error('Ashby returned no description');
    return { title: job.title, description: job.descriptionPlain };
  },
};
