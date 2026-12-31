import type { DetailAdapter } from '../../core/types.ts';
import { htmlToText } from '../../core/text.ts';

export interface LeverPosting {
  text: string;
  hostedUrl: string;
  createdAt?: number;
  descriptionPlain?: string;
  additionalPlain?: string;
  lists?: { text: string; content: string }[];
  categories?: { location?: string; allLocations?: string[] };
}
export function leverText(p: LeverPosting): string {
  return [p.descriptionPlain, ...(p.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`), p.additionalPlain]
    .filter(Boolean)
    .join('\n\n')
    .trim();
}
export const lever: DetailAdapter = {
  id: 'lever',
  matches: (u) => /^jobs\.(eu\.)?lever\.co$/.test(u.hostname) && u.pathname.split('/').filter(Boolean).length >= 2,
  async fetch(url, http) {
    const [site, id] = url.pathname.split('/').filter(Boolean);
    const p = await http.json<LeverPosting>(
      `https://${url.hostname.replace('jobs.', 'api.')}/v0/postings/${site}/${id}`,
    );
    return { title: p.text, description: leverText(p) };
  },
};
