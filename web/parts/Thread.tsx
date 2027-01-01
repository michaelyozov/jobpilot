'use client';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import '../theme/thread.css';

/** One claim and its proof. `solid`: proven. `loose`: nobody has answered it yet. `broken`: it doesn't hold. */
export interface Link {
  from: string;
  to: string;
  state: 'solid' | 'loose' | 'broken';
}
interface Bit {
  l: number;
  r: number;
  y: number;
}
type Point = [number, number];
/** The lines of words inside an end, one bit per line of text, measured from the box. */
function bits(ends: Element[], box: DOMRect): Bit[] {
  return ends.flatMap((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const all = [...range.getClientRects()],
      out: Bit[] = [];
    for (const r of all.length ? all : [...el.getClientRects()]) {
      if (r.width < 1) continue;
      const now = { l: r.left - box.left, r: r.right - box.left, y: Math.round(r.bottom - box.top) + 1.5 },
        same = out.find((b) => Math.abs(b.y - now.y) < 6);
      if (same) Object.assign(same, { l: Math.min(same.l, now.l), r: Math.max(same.r, now.r) });
      else out.push(now);
    }
    return out;
  });
}
/** The paragraph around some words. Lines bend beside it, never inside it. */
function block(el: Element): Element {
  let at = el;
  while (at.parentElement && getComputedStyle(at).display === 'inline') at = at.parentElement;
  return at;
}
/** A line through the points, with small round corners. */
function path(points: Point[]): string {
  let d = `M${points[0]![0]} ${points[0]![1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i]!,
      next = points[i + 1],
      [a, b] = points[i - 1]!;
    const before = Math.hypot(x - a, y - b),
      after = next ? Math.hypot(next[0] - x, next[1] - y) : 0,
      k = Math.min(7, before / 2, after / 2);
    if (!next || k < 0.5) d += `L${x} ${y}`;
    else
      d += `L${x + ((a - x) / before) * k} ${y + ((b - y) / before) * k}Q${x} ${y} ${x + ((next[0] - x) / after) * k} ${y + ((next[1] - y) / after) * k}`;
  }
  return d;
}
/** Usually one element. When the words are in two places, like "SQL" and "Python", both carry the same id. */
const find = (root: Element, id: string) => [...root.querySelectorAll(`[data-end="${CSS.escape(id)}"]`)];

/** Every line, measured from the real words, so none of them can come loose. */
function draw(root: HTMLElement, links: Link[], lit: string | null | undefined): [d: string, name: string][] {
  const box = root.getBoundingClientRect(),
    out: [string, string][] = [],
    lined = new Set<string>(),
    turns: { x: number; top: number; end: number }[] = [];
  const under = (id: string, all: Bit[], name: string) => {
    if (lined.has(id)) return;
    lined.add(id);
    for (const b of all) out.push([`M${b.l} ${b.y}H${b.r}`, `under ${name}`]);
  };
  // Lines that would share a bend sit side by side instead.
  const turn = (x: number, y1: number, y2: number, room: number) => {
    const top = Math.min(y1, y2) - 4,
      end = Math.max(y1, y2) + 4;
    let at = x;
    for (let i = 1; i < 9; i++) {
      if (!turns.some((t) => Math.abs(t.x - at) < 4 && t.top < end && t.end > top)) break;
      const by = Math.ceil(i / 2) * 6 * (i % 2 ? 1 : -1);
      if (Math.abs(by) < room) at = x + by;
    }
    turns.push({ x: at, top, end });
    return at;
  };
  const strong = (l: Link) => lit != null && (l.from === lit || l.to === lit);
  // Strong ones first, so an end that two links share gets the strong underline.
  for (const link of [...links].sort((a, b) => Number(strong(b)) - Number(strong(a)))) {
    const starts = find(root, link.from),
      ends = find(root, link.to),
      from = starts.at(-1),
      to = ends[0],
      a = bits(starts, box);
    if (!from || !a.length) continue;
    const on = strong(link),
      name = `${link.state} ${on ? 'lit' : 'quiet'}`,
      b = bits(ends, box),
      first = a[0]!,
      last = a.at(-1)!,
      end = b[0];
    under(link.from, a, name);
    if (b.length) under(link.to, b, name);
    // `data-edge` marks the page the words are on. A quiet line only shows beside it, never across the words.
    const page = from.closest('[data-edge]')?.getBoundingClientRect(),
      right = page && root.contains(from.closest('[data-edge]')) ? page.right - box.left : null,
      left = right === null ? null : page!.left - box.left;
    if (!end) {
      out.push([path([[on ? last.l : last.r, last.y], [(right ?? last.r) + 10, last.y]]), `run ${name}`]); // prettier-ignore
      continue;
    }
    const target = block(to!).getBoundingClientRect(),
      start = { l: target.left - box.left, r: target.right - box.left },
      side = start.l >= (right ?? Math.max(...a.map((x) => x.r))) ? 1 : start.r <= (left ?? Math.min(...a.map((x) => x.l))) ? -1 : 0; // prettier-ignore
    if (side) {
      const words = side > 0 ? last : first,
        near = (side > 0 ? right : left) ?? (side > 0 ? words.r : words.l),
        far = side > 0 ? start.l : start.r,
        mid = turn((near + far) / 2, words.y, end.y, Math.abs(far - near) / 2 - 8),
        begin = on ? (side > 0 ? words.l : words.r) : near,
        stop = on ? (side > 0 ? end.r : end.l) : far - side * 8;
      out.push([
        Math.abs(words.y - end.y) < 5
          ? `M${begin} ${words.y}H${mid - side * 14}L${mid + side * 14} ${end.y}H${stop}`
          : path([
              [begin, words.y],
              [mid, words.y],
              [mid, end.y],
              [stop, end.y],
            ]),
        `run ${name}`,
      ]);
    } else if (on) {
      // One is under the other, as on a phone: run down beside both paragraphs, not through their first letters.
      const x = Math.max(5, Math.min(block(from).getBoundingClientRect().left - box.left, start.l) - 15);
      out.push([
        path([
          [last.r, last.y],
          [x, last.y],
          [x, end.y],
          [end.r, end.y],
        ]),
        `run ${name}`,
      ]);
    }
  }
  return out;
}
const SVG = 'http://www.w3.org/2000/svg';

/**
 * Joins things to their proof. Mark the exact words with `data-end="<id>"`, and mark the page they sit on with
 * `data-edge` if quiet lines should start at its edge. Only for proof, never for decoration.
 */
export function Threads({
  links,
  lit,
  children,
  className,
}: {
  links: Link[];
  lit?: string | null;
  children: ReactNode;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null),
    svg = useRef<SVGSVGElement>(null),
    want = useRef({ links, lit }),
    was = useRef(''),
    paint = useRef((_fresh: boolean) => {});
  want.current = { links, lit };
  paint.current = (fresh) => {
    if (!root.current || !svg.current) return;
    const lines = draw(root.current, want.current.links, want.current.lit),
      now = JSON.stringify(lines);
    if (now === was.current && !fresh) return;
    was.current = now;
    const move = fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    svg.current.replaceChildren(
      ...lines.map(([d, name]) => {
        const p = document.createElementNS(SVG, 'path');
        p.setAttribute('d', d);
        p.setAttribute('class', move && name.includes('lit') ? `${name} go` : name);
        if (!name.includes('loose')) p.setAttribute('pathLength', '1');
        return p;
      }),
    );
  };
  useLayoutEffect(() => paint.current(true), [lit]);
  useLayoutEffect(() => paint.current(false));
  useEffect(() => {
    let due = 0;
    const later = () => {
      due ||= requestAnimationFrame(() => {
        due = 0;
        paint.current(false);
      });
    };
    const size = new ResizeObserver(later),
      words = new MutationObserver((all) => {
        if (all.some((m) => !svg.current?.contains(m.target))) later();
      });
    size.observe(root.current!);
    words.observe(root.current!, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-end', 'class', 'style', 'open', 'hidden'],
    });
    addEventListener('scroll', later, { capture: true, passive: true });
    void document.fonts.ready.then(later);
    document.fonts.addEventListener('loadingdone', later);
    return () => {
      cancelAnimationFrame(due);
      size.disconnect();
      words.disconnect();
      removeEventListener('scroll', later, { capture: true });
      document.fonts.removeEventListener('loadingdone', later);
    };
  }, []);
  return (
    <div ref={root} className={className ? `threaded ${className}` : 'threaded'}>
      {children}
      <svg ref={svg} className="threads" aria-hidden="true" />
    </div>
  );
}
