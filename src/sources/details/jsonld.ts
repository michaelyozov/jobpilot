import type { DetailAdapter, JobDetail } from '../../core/types.ts';
import { decodeEntities, jobText } from '../../core/text.ts';

function find(node: unknown): { title?: string; description?: string } | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = find(n);
      if (r) return r;
    }
    return null;
  }
  if (!node || typeof node !== 'object') return null;
  const o = node as Record<string, unknown>;
  if ([o['@type']].flat().includes('JobPosting')) return o;
  return find(o['@graph']);
}
export function parseJobPosting(html: string): JobDetail | null {
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const p = find(JSON.parse(m[1]!));
      if (typeof p?.description === 'string') {
        const raw = p.description;
        const description = jobText(/<\w/.test(raw) ? raw : decodeEntities(raw));
        if (description.length > 100) return { title: p.title, description };
      }
    } catch {
      /* Malformed block: try the next one. */
    }
  }
  return null;
}
/** The same schema.org data written as HTML attributes, as SuccessFactors sites do. */
export function parseMicrodata(html: string): JobDetail | null {
  const open = /<(\w+)\b[^>]*\bitemprop="description"[^>]*>/i.exec(html);
  if (!open || !/schema\.org\/JobPosting/i.test(html)) return null;
  const start = open.index + open[0].length;
  let depth = 1,
    end = html.length;
  for (const m of html.slice(start).matchAll(new RegExp(`<(/?)${open[1]}\\b[^>]*>`, 'gi'))) {
    depth += m[1] ? -1 : 1;
    if (!depth) {
      end = start + m.index;
      break;
    }
  }
  const description = jobText(html.slice(start, end));
  return description.length > 100 ? { description } : null;
}
/** Fallback for any career page that publishes schema.org JobPosting data. */
export const jsonld: DetailAdapter = {
  id: 'jsonld',
  matches: () => true,
  async fetch(url, http) {
    const html = await http.text(url.href),
      found = parseJobPosting(html) ?? parseMicrodata(html);
    if (!found) throw new Error('No readable job description on this page');
    return found;
  },
};
