import { chromium, type Browser } from 'playwright';
import type { Draft, Profile } from './profile.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function resumeHtml(d: Draft, p: Profile, size = 10.5): string {
  const row = (left: string, right: string) => `<div class="row"><b>${esc(left)}</b><i>${esc(right)}</i></div>`;
  const section = (title: string, body: string) => body && `<h2>${title}</h2>${body}`;
  const entries = (kind: 'projects' | 'experience') =>
    d[kind]
      .map((t) => {
        const e = p[kind].find((x) => x.id === t.id)!;
        return `<div class="entry">${row([e.title, e.org].filter(Boolean).join(', '), e.dates)}${e.note ? `<i>${esc(e.note)}</i>` : ''}<ul>${t.bullets.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul></div>`;
      })
      .join('');
  const c = p.contact;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(c.name)} - Resume</title><style>
    @page { size: Letter; margin: 0.55in 0.65in } * { box-sizing: border-box } body { margin: 0; font: ${size}pt/1.32 Carlito, Calibri, Arial, sans-serif; color: #111 }
    h1 { font-size: 1.75em; text-align: center; margin: 0; line-height: 1.15 } .contact { text-align: center; margin: .2em 0 0 }
    h2 { font-size: 1.05em; text-transform: uppercase; border-bottom: 1px solid #444; margin: .75em 0 .3em; line-height: 1.3 }
    .row { display: flex; justify-content: space-between; gap: 1em } .row i { white-space: nowrap } .entry + .entry { margin-top: .45em }
    p { margin: 0 } ul { margin: .1em 0 0; padding-left: 1.25em } li { margin: .08em 0 }</style>
    <h1>${esc(c.name)}</h1><p class="contact">${[c.location, c.phone, c.email, ...c.links].filter(Boolean).map(esc).join(' &bull; ')}</p>
    ${section('Summary', d.summary && `<p>${esc(d.summary)}</p>`)}
    ${section('Education', p.education.map((e) => `<div class="entry">${row(e.degree, e.dates)}<i>${esc(e.school)}</i>${e.details.map((x) => `<p>${esc(x)}</p>`).join('')}</div>`).join(''))}
    ${section('Technical skills', d.skills.map((g) => `<p><b>${esc(g.group)}:</b> ${g.items.map(esc).join(', ')}</p>`).join(''))}
    ${section('Projects', entries('projects'))}${section('Experience', entries('experience'))}</html>`;
}

/** Remove the least important bullet: the last one in the longest, lowest entry. */
export function trimOnce(d: Draft): boolean {
  const longest = [...d.projects, ...d.experience].reduce<Draft['projects'][number] | null>(
    (a, e) => (e.bullets.length > 1 && e.bullets.length >= (a?.bullets.length ?? 2) ? e : a),
    null,
  );
  return !!longest?.bullets.pop();
}

export async function launch(headless = true): Promise<Browser> {
  try {
    return await chromium.launch({ headless, channel: 'chrome' });
  } catch {
    try {
      return await chromium.launch({ headless });
    } catch {
      throw new Error('No browser found. Install Google Chrome, or run: npx playwright install chromium');
    }
  }
}

/** Fit to one page: shrink the type slightly first, then drop bullets. Mutates `d` to match what was printed. */
export async function renderPdf(d: Draft, p: Profile): Promise<{ pdf: Buffer; trimmed: number }> {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: Math.floor(7.2 * 96), height: 900 },
      javaScriptEnabled: false,
    });
    await page.emulateMedia({ media: 'print' });
    let trimmed = 0;
    for (let size = 10.5; ;) {
      await page.setContent(resumeHtml(d, p, size));
      const height = (await page.locator('body').boundingBox())!.height;
      if (height <= 9.9 * 96 - 4) return { pdf: await page.pdf({ preferCSSPageSize: true }), trimmed };
      if (size > 9.5) size -= 0.25;
      else if (trimOnce(d)) trimmed++;
      else throw new Error('This resume cannot fit on one page. Shorten the profile and try again.');
    }
  } finally {
    await browser.close();
  }
}
