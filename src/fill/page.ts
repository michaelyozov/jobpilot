import type { Field } from './plan.ts';

/** Runs inside the page: list the fields a person would see, tagging each so it can be found again. */
export function readFields(): Field[] {
  const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const shown = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !e.closest('[aria-hidden=true]'); };
  let n = 0; const tag = (e: Element) => { const v = e.getAttribute('data-jobpilot') ?? `${Date.now().toString(36)}-${n++}`; e.setAttribute('data-jobpilot', v); return v; };
  const byIds = (ids: string | null) => clean((ids ?? '').split(/\s+/).map((i) => (i ? document.getElementById(i)?.innerText : '')).join(' '));
  const own = (e: HTMLInputElement) => clean(e.labels?.[0]?.innerText) || byIds(e.getAttribute('aria-labelledby')) || clean(e.getAttribute('aria-label'));
  // The question above a field, for sites that don't link the two.
  const nearby = (e: Element) => { for (let b = e.parentElement, i = 0; b && i < 7 && b.tagName !== 'FORM'; b = b.parentElement, i++) { const q = b.querySelector<HTMLElement>('legend, .application-label, [class*=question-title], label:not(:has(input))'); if (q && !q.contains(e) && clean(q.innerText)) return clean(q.innerText); } return ''; };
  const req = (e: HTMLInputElement, label: string) => e.required || e.getAttribute('aria-required') === 'true' || /[*✱]\s*$/.test(label);
  const out: Field[] = [], groups = new Set<string>();
  for (const e of document.querySelectorAll<HTMLInputElement>('input, select, textarea')) {
    const type = e.type;
    if (e.disabled || ['hidden', 'submit', 'button', 'reset', 'image', 'password', 'search'].includes(type) || /captcha/i.test(`${e.name} ${e.id}`)) continue;
    if (type === 'file') { out.push({ ref: tag(e), kind: 'file', type, label: clean(`${own(e)} ${nearby(e)} ${e.name} ${e.id}`.replace(/_/g, ' ')), required: e.required, options: [], value: e.files?.[0]?.name ?? '' }); continue; }
    if (type === 'radio' || type === 'checkbox') {
      const set = e.name ? [...document.querySelectorAll<HTMLInputElement>(`input[type=${type}]`)].filter((x) => x.name === e.name && x.form === e.form) : [e], key = `${type}:${e.name || tag(e)}`;
      if (groups.has(key) || !set.some((x) => shown(x) || (x.labels?.[0] && shown(x.labels[0])))) continue; groups.add(key);
      const group = e.closest('fieldset, [role=radiogroup], [role=group]'), label = set.length > 1 || type === 'radio' ? clean(group?.querySelector('legend')?.innerText) || byIds(group?.getAttribute('aria-labelledby') ?? null) || nearby(e) : own(e) || nearby(e);
      out.push({ ref: tag(e), kind: type, type, label, required: req(e, label), options: set.map((x) => ({ ref: tag(x), label: own(x) || x.value })), value: set.filter((x) => x.checked).map(own).join(', ') }); continue;
    }
    if (!shown(e) || e.readOnly) continue;
    const label = own(e) || nearby(e) || clean(e.placeholder), select = e.tagName === 'SELECT', combo = e.getAttribute('role') === 'combobox';
    const opts = select ? [...(e as unknown as HTMLSelectElement).options] : [];
    out.push({ ref: tag(e), kind: select ? 'select' : combo ? 'combobox' : e.tagName === 'TEXTAREA' ? 'textarea' : 'text', type, label, required: req(e, label), options: opts.filter((o) => o.value).map((o) => ({ ref: o.value, label: clean(o.text) })),
      value: select ? (e.value ? clean(opts.find((o) => o.selected)?.text) : '') : combo ? clean(e.value) || clean(e.closest('[class*=control]')?.querySelector<HTMLElement>('[class*=single-value], [class*=singleValue]')?.innerText) : e.value });
  }
  return out;
}

/** While fields are being filled, nothing on the page can submit a form. Released before the user takes over. */
export function lockSubmit(on: boolean): void {
  const w = window as unknown as { __jobpilot?: AbortController };
  w.__jobpilot?.abort(); w.__jobpilot = undefined; if (!on) return;
  const c = w.__jobpilot = new AbortController(), stop = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  window.addEventListener('submit', stop, { capture: true, signal: c.signal });
  window.addEventListener('click', (e) => { const b = (e.target as Element).closest?.('button, input[type=submit], [role=button]'); if (b && /submit|apply|send|continue|next/i.test(`${(b as HTMLElement).innerText} ${(b as HTMLInputElement).value ?? ''} ${b.id}`)) stop(e); }, { capture: true, signal: c.signal });
}

export function showResult(r: { done: string[]; ask: string[]; text: string }): void {
  const mark = (refs: string[], color: string) => refs.forEach((x) => { const e = document.querySelector<HTMLElement>(`[data-jobpilot="${x}"]`); if (!e) return; const box = e.type === 'file' || e.type === 'radio' || e.type === 'checkbox' ? e.closest<HTMLElement>('fieldset, li, .field-wrapper, .application-question') ?? e.parentElement! : e; box.style.outline = `2px solid ${color}`; box.style.outlineOffset = '3px'; });
  mark(r.done, '#1d7a63'); mark(r.ask, '#c77700');
  document.getElementById('jobpilot-note')?.remove();
  const d = document.createElement('div'); d.id = 'jobpilot-note'; d.textContent = r.text; d.setAttribute('role', 'status');
  d.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:340px;padding:12px 16px;border-radius:8px;background:#175c4c;color:#fff;font:14px/1.45 system-ui;box-shadow:0 4px 18px #0005;cursor:pointer';
  d.onclick = () => d.remove(); document.body.append(d);
}
declare global { interface HTMLElement { type?: string } }
