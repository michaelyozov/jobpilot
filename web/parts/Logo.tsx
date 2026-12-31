import { Picture } from './Picture.tsx';

export const tint = (hue: number | null) =>
  hue === null ? {} : { style: { '--h': hue } as React.CSSProperties, className: 'tinted' };
export function Logo({ src, name, size }: { src: string | null; name: string; size?: number }) {
  const letter = [...name.replace(/^the /i, '')][0]?.toUpperCase();
  return (
    <span
      className={src ? 'logo' : 'logo letter'}
      style={size ? ({ '--size': `${size}px` } as React.CSSProperties) : undefined}
      aria-hidden
    >
      {src ? <Picture src={src} letter={letter} /> : letter}
    </span>
  );
}
let left: { id: number; box: DOMRect; at: number } | null = null;
/** Remember where a job's logo was in the list, just before its page opens. */
export function leave(id: number, logo: Element | null | undefined) {
  left = logo ? { id, box: logo.getBoundingClientRect(), at: performance.now() } : null;
}
/** Slide the logo from the list to its new place on the page, so the eye can follow it. */
export function arrive(id: number, logo: HTMLElement | null) {
  const from = left;
  if (!logo || from?.id !== id) return;
  left = null;
  if (performance.now() - from.at > 1000 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = logo.getBoundingClientRect();
  if (!to.width || !from.box.width) return;
  logo.animate(
    [
      {
        transformOrigin: '0 0',
        transform: `translate(${from.box.left - to.left}px, ${from.box.top - to.top}px) scale(${from.box.width / to.width})`,
      },
      { transformOrigin: '0 0', transform: 'none' },
    ],
    { duration: 180, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
  );
}
