import { daysSince } from '../../server/days.ts';

const DAY = 86_400_000;
export const day = (iso: string, long = false): string =>
  new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString('en-CA', {
    month: long ? 'long' : 'short',
    day: 'numeric',
  });
export function ago(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}
export function age(iso: string, now = new Date()): string {
  const d = daysSince(iso, now);
  return d < 1 ? 'Today' : d < 30 ? `${d}d ago` : day(iso);
}
/** Days until a date, from the start of today. */
export const daysTo = (date: string, now = new Date()): number =>
  Math.round(
    (new Date(`${date}T00:00`).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / DAY,
  );
export const place = (l: string[]): string =>
  !l.length
    ? 'Place not stated'
    : l.length === 1
      ? l[0]!
      : l.length === 2
        ? l.join(' or ')
        : `${l[0]} and ${l.length - 1} more`;
/** The next few work terms that haven't started, like "Summer 2027". */
export function nextTerms(now: Date, count = 4): string[] {
  const out: string[] = [];
  for (let y = now.getFullYear(); out.length < count; y++)
    for (const [i, name] of ['Winter', 'Summer', 'Fall'].entries())
      if (out.length < count && new Date(y, i * 4 + 1, 1) > now) out.push(`${name} ${y}`);
  return out;
}
/** An address on this site to go back to, or null. Anything else could send people to a stranger's page. */
export const inside = (to: string): string | null => (/^\/(?![/\\])[\w/?=&%-]*$/.test(to) ? to : null);
