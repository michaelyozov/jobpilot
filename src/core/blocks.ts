export type Block = { kind: 'heading' | 'text'; text: string } | { kind: 'list'; items: string[] };
const BULLET = /^(?:[•●▪◦‣·*–-])(?:\s+|(?=\p{L}))/u;

/** Short, starts like a title, and doesn't end like a sentence. What follows decides the rest. */
const titleLike = (l: string) =>
  l.length <= 60 && l.split(/\s+/).length <= 8 && /^[\p{Lu}\p{N}]/u.test(l) && !/[.,;!]$/.test(l) && !/: |, /.test(l);

/** Lay out a plain description as headings, lists and text. It only groups lines: every word stays, in the same order. */
export function blocks(text: string): Block[] {
  const lines = text.split(/\r\n|[\n\r\u2028\u2029]/).map((l) => l.trim()),
    out: Block[] = [];
  let open = false;
  lines.forEach((l, i) => {
    if (!l) {
      open = false;
      return;
    }
    const last = out.at(-1),
      next = lines.slice(i + 1).find(Boolean),
      item = BULLET.exec(l);
    if (item && l.length > item[0].length) {
      const text = l.slice(item[0].length);
      if (last?.kind === 'list') last.items.push(text);
      else out.push({ kind: 'list', items: [text] });
      open = false;
      return;
    }
    const marked = /^##\s+(?=\S)/.exec(l);
    const alone =
      !open &&
      !!next &&
      titleLike(l) &&
      (l.endsWith(':') || BULLET.test(next) || (lines[i + 1] !== '' ? next.length > 60 : false));
    if (marked || alone) {
      out.push({ kind: 'heading', text: marked ? l.slice(marked[0].length) : l });
      open = false;
      return;
    }
    if (open && last?.kind === 'text') last.text += `\n${l}`;
    else out.push({ kind: 'text', text: l });
    open = true;
  });
  return out;
}
