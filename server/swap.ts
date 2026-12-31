/**
 * The swap test. Put another company's name in a cover letter: a sentence that still works could be sent to anyone.
 * A sentence passes when it holds something only this job or this company has, not just their name.
 */
const COMMON = new Set(
  `about above after again also and any are been being both but can could each every excited experience for from
  great have help here how interested internship into join just like looking love many more most much must need new
  opportunity our out over position really role same should skills some strong student such team than that the their
  them then there these they this those through very want was well were what when where which while who will with
  work working would you your able apply applying company contribute data development engineering environment grow
  learn learning people project projects build building using passionate program software support tools co-op coop
  intern term summer winter fall`.split(/\s+/),
);
const wordsOf = (t: string): string[] =>
  (t.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? [])
    .map((w) => w.replace(/[.-]+$/, '').replace(/(?<=\p{L}{4})s$/u, ''))
    .filter((w) => w.length > 2 && !COMMON.has(w));
export interface Swapped {
  text: string;
  /** Still true with another company's name in it. */
  anyone: boolean;
  /** The words that tie it to this job. */
  because: string[];
}
/** `others` are posts from other companies. A word most of them use doesn't make a sentence special. */
export function swapTest(
  sentences: string[],
  job: { company: string; title: string; description: string },
  others: string[],
): Swapped[] {
  const name = new Set(wordsOf(job.company)),
    here = new Set(wordsOf(job.description)),
    seen = others.map((o) => new Set(wordsOf(o))),
    rare = (w: string) => !seen.length || seen.filter((s) => s.has(w)).length / seen.length <= 0.1;
  return sentences.map((text) => {
    const because = [...new Set(wordsOf(text))].filter((w) => here.has(w) && !name.has(w) && rare(w));
    return { text, anyone: because.length === 0, because };
  });
}
