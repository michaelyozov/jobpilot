import { parsePlace, placeFit } from '../../src/core/places.ts';

export const AREAS = [
  'GTA',
  'Ontario',
  'Quebec',
  'British Columbia',
  'Alberta',
  'Manitoba',
  'Saskatchewan',
  'Atlantic Canada',
  'Waterloo Region',
  'Greater Vancouver',
  'Ottawa',
  'Montreal',
  'Remote',
] as const;
const ATLANTIC = ['Nova Scotia', 'New Brunswick', 'Newfoundland and Labrador', 'Prince Edward Island'];
/** The areas a job is in. "?GTA" means the post is too vague to say, so the job is kept and marked. */
export function areasOf(locations: string[]): string[] {
  const out = new Set<string>();
  for (const l of locations)
    for (const a of AREAS) {
      if (a === 'Remote') {
        if (parsePlace(l).remote) out.add(a);
        continue;
      }
      const fit = placeFit(l, { places: a === 'Atlantic Canada' ? ATLANTIC : [a], remoteCountry: null });
      if (fit !== 'no') out.add(fit === 'yes' ? a : `?${a}`);
    }
  if (!locations.length) for (const a of AREAS) out.add(`?${a}`);
  return [...out].filter((a) => !a.startsWith('?') || !out.has(a.slice(1)));
}
export const inCanada = (locations: string[]): boolean =>
  locations.some((l) => placeFit(l, { places: ['Canada'], remoteCountry: 'Canada' }) === 'yes');
