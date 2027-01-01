/**
 * What a person should check, in words that make sense alone. The engine also lists the words of a sentence it didn't
 * understand, so that it never says "You have it" too early. In a line about school those are scraps like "ideally suited".
 * They are left out next to a real question, and the note still says "Check".
 */
export function toCheck(r: { text: string; kind: string; check: string[] }): string[] {
  const whole = r.check.filter((c) => {
    const at = r.text.indexOf(c);
    return c.length > 2 && (at < 1 || !/[\p{L}\p{N}]/u.test(r.text[at - 1]!));
  });
  if (r.kind !== 'study') return whole;
  const clear = whole.filter((c) => !r.text.includes(c));
  return clear.length ? clear : whole;
}
