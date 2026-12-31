import type { DetailAdapter } from '../../core/types.ts';
import { decodeEntities, jobText } from '../../core/text.ts';

export function greenhouseRef(u: URL): { board: string; id: string } | null {
  if (/(^|\.)greenhouse\.io$/.test(u.hostname)) {
    const m = /^\/([^/]+)\/jobs\/(\d+)/.exec(u.pathname);
    if (m) return { board: m[1]!, id: m[2]! };
    const board = u.searchParams.get('for'),
      id = u.searchParams.get('token');
    return board && id && /^\d+$/.test(id) ? { board, id } : null;
  }
  // Company career pages embed Greenhouse and pass its job ID; the board is usually the company's domain name.
  const id = u.searchParams.get('gh_jid');
  if (!id || !/^\d+$/.test(id)) return null;
  const board = /\/job-board\/([^/]+)\//.exec(u.pathname)?.[1] ?? u.hostname.split('.').at(-2);
  return board ? { board, id } : null;
}

export const greenhouse: DetailAdapter = {
  id: 'greenhouse',
  matches: (u) => greenhouseRef(u) !== null,
  async fetch(url, http) {
    const { board, id } = greenhouseRef(url)!;
    const r = await http.json<{ title: string; content: string }>(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${id}`,
    );
    return { title: r.title, description: jobText(decodeEntities(r.content)) };
  },
};
