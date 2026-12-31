import { launch, renderPdf, resumeHtml } from '../../src/resume/render.ts';
import type { Draft, Profile } from '../../src/resume/profile.ts';
import type { Letter } from './letter.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export function letterHtml(
  l: Pick<Letter, 'greeting' | 'paragraphs' | 'closing'>,
  p: Profile,
  date: string,
  size = 11,
): string {
  const c = p.contact;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(c.name)} - Cover letter</title><style>@page { size: Letter; margin: 1in } body { margin: 0; font: ${size}pt/1.5 Carlito, Calibri, Arial, sans-serif; color: #111 } h1 { font-size: 1.6em; margin: 0; line-height: 1.2 } p { margin: 0 0 1em; overflow-wrap: anywhere } .contact { margin-bottom: 2em }</style>
    <h1>${esc(c.name)}</h1><p class="contact">${[c.location, c.phone, c.email, ...c.links].filter(Boolean).map(esc).join(' &bull; ')}</p><p>${esc(date)}</p><p>${esc(l.greeting)}</p>${l.paragraphs.map((x) => `<p>${esc(x)}</p>`).join('')}<p>${esc(l.closing)}<br>${esc(c.name)}</p></html>`;
}
/** The same page on screen, with paper margins. Scripts never run in it. */
export const onScreen = (html: string, margin: string): string =>
  html.replace(
    '</style>',
    ` @media screen { html { background: #fff; color-scheme: light } body { padding: ${margin} } }</style>`,
  );
export async function letterPdf(l: Letter, p: Profile, date: string): Promise<Buffer> {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 624, height: 900 }, javaScriptEnabled: false });
    await page.emulateMedia({ media: 'print' });
    for (let size = 11; ; size -= 0.5) {
      await page.setContent(letterHtml(l, p, date, size));
      if (size <= 9.5 || (await page.locator('body').boundingBox())!.height <= 860)
        return await page.pdf({ preferCSSPageSize: true });
    }
  } finally {
    await browser.close();
  }
}
/** Never changes the draft it is given. `cut` is how many lines didn't fit on one page. */
export async function resumePdf(d: Draft, p: Profile): Promise<{ pdf: Buffer; cut: number; fitted: Draft }> {
  const fitted = structuredClone(d),
    { pdf, trimmed } = await renderPdf(fitted, p);
  return { pdf, cut: trimmed, fitted };
}
export { resumeHtml };
