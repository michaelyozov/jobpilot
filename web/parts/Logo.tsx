export const tint = (hue: number | null) =>
  hue === null ? {} : { style: { '--h': hue } as React.CSSProperties, className: 'tinted' };
export function Logo({ src, name, size }: { src: string | null; name: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <span
      className={src ? 'logo' : 'logo letter'}
      style={size ? ({ '--size': `${size}px` } as React.CSSProperties) : undefined}
      aria-hidden
    >
      {src ? <img src={src} alt="" loading="lazy" /> : [...name.replace(/^the /i, '')][0]?.toUpperCase()}
    </span>
  );
}
