import { chromium, type BrowserContext, type Page } from 'playwright';
import type { Profile } from '../resume/profile.ts';
import { greenhouseRef } from '../sources/details/greenhouse.ts';
import { lockSubmit, readFields, showResult } from './page.ts';
import { pick, plan, questionKey, type Answers, type Field, type Step } from './plan.ts';

export interface FillResult { url: string; filled: { label: string; value: string }[]; left: { label: string; why: string; required: boolean; savable: boolean }[] }
export interface FillInput { url: string; profile: Profile; answers: Answers; locations: string[]; resume: { name: string; buffer: Buffer } }

/** The page that holds the form itself, when it can be worked out from the link. */
export function formUrl(raw: string): string {
  const u = new URL(raw), path = u.pathname.replace(/\/+$/, '');
  const g = greenhouseRef(u); if (g) return `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(g.board)}&token=${g.id}`;
  if (/^jobs\.(eu\.)?lever\.co$/.test(u.hostname)) return `${u.origin}${path.replace(/\/apply$/, '')}/apply`;
  if (u.hostname === 'jobs.ashbyhq.com') return `${u.origin}${path.replace(/\/application$/, '')}/application`;
  return raw;
}

async function apply(page: Page, s: Step & { do: 'fill' }, input: FillInput): Promise<boolean> {
  const f = s.field, at = (ref: string) => page.locator(`[data-jobpilot="${ref}"]`), quick = { timeout: 4000 };
  if (f.kind === 'file') { await at(f.ref).setInputFiles({ name: input.resume.name, mimeType: 'application/pdf', buffer: input.resume.buffer }, quick); return true; }
  if (f.kind === 'text' || f.kind === 'textarea') { await at(f.ref).fill(s.value, quick); return (await at(f.ref).inputValue(quick)) !== ''; }
  if (f.kind === 'select') { await at(f.ref).selectOption(pick(f.options, s.value)!.ref, quick); return true; }
  if (f.kind === 'radio' || f.kind === 'checkbox') { const o = at(pick(f.options, s.value)!.ref); await o.check({ ...quick, force: true }); return o.isChecked(); }
  // Searchable list: type, then choose a suggestion. Never press Enter, because it can submit a form.
  const box = at(f.ref), city = s.value.split(/,|\s+(?=[A-Z]{2}$)/)[0]!.trim();
  await box.click(quick); await box.fill(/location|city/i.test(f.label) ? city : s.value, quick);
  const options = page.getByRole('option'); await options.first().waitFor(quick).catch(() => {});
  const listed = (await options.allInnerTexts()).map((label, i) => ({ ref: String(i), label })), place = /location|city/i.test(f.label);
  // Many cities share a name, so narrow by the user's country when the bare name isn't enough.
  const choice = pick(listed, place ? city : s.value) ?? (place && input.answers.country ? pick(listed.filter((o) => o.label.toLowerCase().includes(input.answers.country.toLowerCase())), city) : null);
  if (!choice) { await box.fill('', quick); await page.keyboard.press('Escape'); return false; }
  await options.nth(Number(choice.ref)).click(quick); return true;
}

export async function fillPage(page: Page, input: FillInput): Promise<FillResult> {
  await page.evaluate(lockSubmit, true);
  const filled: FillResult['filled'] = [], left: FillResult['left'] = [], done: string[] = [], ask: string[] = [];
  try {
    const run = async (s: Step & { do: 'fill' }) => apply(page, s, input).catch(() => false);
    const make = async () => plan(await page.evaluate(readFields), input.profile, input.answers, input.locations);
    // Resume first: some sites read it and fill other fields, which are then checked against the profile.
    const file = (await make()).find((s) => s.do === 'fill' && s.field.kind === 'file' && !s.field.value) as (Step & { do: 'fill' }) | undefined;
    const attached = file ? await run(file) : false;
    if (attached) await page.waitForTimeout(2500);
    const leave = (f: Field, why: string) => { left.push({ label: f.label || 'Unlabelled field', why, required: f.required, savable: !!f.label && f.kind !== 'file' && why !== 'Personal or legal question' }); ask.push(f.ref); };
    for (const s of await make()) {
      const f = s.field;
      if (f.kind === 'file' && s.do === 'fill') { if (attached) { if (f.ref === file!.field.ref) { filled.push({ label: 'Resume', value: input.resume.name }); done.push(f.ref); } } else leave(f, 'Attach your resume here'); }
      else if (s.do === 'keep') { filled.push({ label: f.label, value: f.value }); done.push(f.ref); }
      else if (s.do === 'ask') leave(f, s.why);
      else if (await run(s)) { filled.push({ label: f.label, value: s.value }); done.push(f.ref); }
      else leave(f, `Could not enter "${s.value}"`);
    }
    if (attached && !filled.some((f) => f.label === 'Resume')) filled.unshift({ label: 'Resume', value: input.resume.name });
  } finally { await page.evaluate(lockSubmit, false); }
  const need = left.filter((x) => x.required).length;
  await page.evaluate(showResult, { done, ask, text: `JobPilot filled ${filled.length} fields. ${need ? `${need} required ${need === 1 ? 'question needs' : 'questions need'} your answer (orange). ` : ''}Check everything, then submit it yourself.` });
  return { url: page.url(), filled, left };
}

/** One visible Chrome window with its own profile, separate from the user's everyday browser. */
export class FormBrowser {
  #dir; #ctx: Promise<BrowserContext> | null = null; #pages = new Map<number, Page>(); #headless;
  constructor(dir: string, headless = false) { this.#dir = dir; this.#headless = headless; }
  #open(): Promise<BrowserContext> {
    return this.#ctx ??= chromium.launchPersistentContext(this.#dir, { channel: 'chrome', headless: this.#headless, viewport: null }).then((c) => { c.on('close', () => { this.#ctx = null; this.#pages.clear(); }); return c; },
      () => { this.#ctx = null; throw new Error('Could not open Chrome for form filling. Close any earlier JobPilot Chrome window and try again.'); });
  }
  /** The first call opens the form. Later calls fill whatever page of it is showing. */
  async fill(jobId: number, input: FillInput): Promise<FillResult> {
    const ctx = await this.#open(); let page = this.#pages.get(jobId);
    if (!page || page.isClosed()) {
      page = await ctx.newPage(); this.#pages.set(jobId, page);
      await page.goto(formUrl(input.url), { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await page.locator('input:not([type=hidden]), textarea').first().waitFor({ timeout: 12_000 }).catch(() => {});
      await page.waitForTimeout(1200);
    }
    await page.bringToFront();
    return fillPage(page, input);
  }
  async close(): Promise<void> { await (await this.#ctx)?.close(); }
}
export const sameQuestion = (a: string, b: string) => questionKey(a) === questionKey(b);
