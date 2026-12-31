export const WORK_LENGTHS = [4, 8, 12, 16] as const;

/** Work terms come in blocks of four months, so a 3 month job counts as 4 and a 13 month one as 16. */
const block = (months: number) => Math.min(16, Math.max(4, Math.ceil(months / 4) * 4));

/** Unknown lengths pass. They are kept and marked, never hidden. */
export function lengthFits(lengths: number[], wanted: number[]): boolean {
  return !lengths.length || !wanted.length || lengths.some((m) => wanted.includes(block(m)));
}

/** Lengths a title states outright, such as "12-16 Months" or "4 or 8 month". */
export function lengthsIn(title: string): number[] {
  const out = new Set<number>();
  for (const m of title.matchAll(
    /(?<![\d.])(\d{1,2})(?:\s*(?:-|–|to|or|\/|,)\s*(\d{1,2}))?\s*-?\s*(?:months?|mos?\b|mois)/gi,
  ))
    for (const n of [m[1], m[2]]) if (n && Number(n) >= 1 && Number(n) <= 24) out.add(Number(n));
  return [...out];
}
