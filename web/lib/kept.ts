/**
 * Words typed but not saved yet. They stay in this browser until a save works, through a reload or a closed tab.
 * Each open page has its own copy, so two tabs never write over each other. Signing out clears them all.
 */
export interface Kept<T> {
  value: T;
  /** The saved version they were typed on top of. */
  version: string;
}
const ALL = 'unsaved:',
  ME = Math.random().toString(36).slice(2, 10),
  /** For browsers that refuse to store anything. It lasts until the page closes. */
  here = new Map<string, string>();
const names = () => {
    try {
      return [...new Set([...Object.keys(localStorage).filter((k) => k.startsWith(ALL)), ...here.keys()])];
    } catch {
      return [...here.keys()];
    }
  },
  get = (k: string) => {
    try {
      return localStorage.getItem(k) ?? here.get(k);
    } catch {
      return here.get(k);
    }
  },
  drop = (k: string) => {
    here.delete(k);
    try {
      localStorage.removeItem(k);
    } catch {
      /* It was never stored. */
    }
  };
export function keep<T>(name: string, value: T, version: string) {
  const k = `${ALL}${name}:${ME}`,
    text = JSON.stringify({ value, version, at: Date.now() });
  try {
    localStorage.setItem(k, text);
    here.delete(k);
  } catch {
    here.set(k, text);
  }
}
/** The newest words kept under this name. From now on they belong to this page. */
export function findKept<T>(name: string): Kept<T> | null {
  const [newest] = names()
    .filter((k) => k.startsWith(`${ALL}${name}:`) && !k.slice(ALL.length + name.length + 1).includes(':'))
    .flatMap((k) => {
      try {
        return [{ k, ...(JSON.parse(get(k)!) as Kept<T> & { at: number }) }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.at - a.at);
  if (!newest) return null;
  if (!newest.k.endsWith(`:${ME}`)) {
    keep(name, newest.value, newest.version);
    drop(newest.k);
  }
  return { value: newest.value, version: newest.version };
}
export const forget = (name: string) => drop(`${ALL}${name}:${ME}`);
export const forgetAll = () => names().forEach(drop);
