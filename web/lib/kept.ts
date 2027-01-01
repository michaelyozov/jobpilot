/**
 * Words typed but not saved yet. They stay in this browser until a save works, through a reload or a closed tab.
 * Each open page has its own copy, so two tabs never write over each other. Signing out clears them all.
 */
export interface Kept<T> {
  value: T;
  /** The saved version they were typed on top of. */
  version: string;
}
interface Stored {
  value: unknown;
  version: string;
  at: number;
  /** The page that wrote it has closed. */
  left?: boolean;
}
const ALL = 'unsaved:',
  ME = Math.random().toString(36).slice(2, 10),
  /** A page that is still open writes often. After this long without a word, it has probably crashed. */
  QUIET = 10_000,
  /** What this page keeps. It is all there is in a browser that refuses to store anything. */
  mine = new Map<string, Stored>();
const stored = <T>(f: (s: Storage) => T, or: T): T => {
  try {
    return f(localStorage);
  } catch {
    return or;
  }
};
const write = (k: string, x: Stored) => stored((s) => s.setItem(k, JSON.stringify(x)), undefined),
  drop = (k: string) => {
    mine.delete(k);
    stored((s) => s.removeItem(k), undefined);
  };
if (typeof window !== 'undefined')
  addEventListener('pagehide', () => mine.forEach((x, k) => write(k, { ...x, left: true })));

export function keep<T>(name: string, value: T, version: string) {
  const k = `${ALL}${name}:${ME}`,
    x = { value, version, at: Date.now() };
  mine.set(k, x);
  write(k, x);
}
/** The newest words kept under this name, unless another open page is still typing them. They belong to this page now. */
export function findKept<T>(name: string): Kept<T> | null {
  const from = `${ALL}${name}:`,
    own = mine.get(from + ME),
    others = stored((s) => Object.keys(s), [])
      .filter((k) => k.startsWith(from) && k !== from + ME && !k.slice(from.length).includes(':'))
      .flatMap((k) => {
        try {
          return [{ k, ...(JSON.parse(localStorage.getItem(k)!) as Stored) }];
        } catch {
          return [];
        }
      })
      .filter((x) => x.left || Date.now() - x.at > QUIET)
      .sort((a, b) => b.at - a.at),
    found = own ?? others[0];
  if (!found) return null;
  if (!own) {
    drop(others[0]!.k);
    keep(name, found.value, found.version);
  }
  return { value: found.value as T, version: found.version };
}
export const forget = (name: string) => drop(`${ALL}${name}:${ME}`);
export const forgetAll = () => {
  mine.clear();
  stored(
    (s) =>
      Object.keys(s)
        .filter((k) => k.startsWith(ALL))
        .forEach((k) => s.removeItem(k)),
    undefined,
  );
};
