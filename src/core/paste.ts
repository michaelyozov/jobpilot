const words = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const COMMON = new Set('intern internship co op coop student summer fall winter spring the and of for in to a an with inc ltd group canada'.split(' '));

/** Does copied text plausibly describe this job? If not, the app asks before saving it. */
export function looksLikeJob(text: string, job: { company: string; title: string }): boolean {
  const have = new Set(words(text)), all = words(text).join(' ');
  if (all.includes(words(job.company).join(' '))) return true;
  const title = [...new Set(words(job.title))].filter((w) => w.length > 2 && !COMMON.has(w));
  return title.length > 0 && title.filter((w) => have.has(w)).length >= Math.max(1, Math.ceil(title.length * 0.6));
}
