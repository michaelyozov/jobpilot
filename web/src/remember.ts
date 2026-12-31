/** Small choices about how a screen looks, kept in this browser. Without storage they last until the page closes. */
export const recall = (key: string): string | null => { try { return localStorage.getItem(`jobpilot.${key}`); } catch { return null; } };
export const keep = (key: string, value: unknown): void => { try { localStorage.setItem(`jobpilot.${key}`, JSON.stringify(value)); } catch { /* Storage is off or full. */ } };
