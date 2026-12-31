import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeFit } from '../src/core/places.ts';
import { locationFit } from '../src/core/matching.ts';

const fit = (text: string, place: string) => placeFit(text, { places: [place], remoteCountry: null });

test('real location strings are placed in the right province or country', () => {
  const cases: [string, string, 'yes' | 'no' | 'unknown'][] = [
    ['Toronto, ON', 'Ontario', 'yes'],
    ['Toronto', 'Ontario', 'yes'],
    ['Toronto ON', 'Ontario', 'yes'],
    ['CA-ON-Toronto', 'Toronto', 'yes'],
    ['Ottawa, Ontario, Canada', 'Ontario', 'yes'],
    ['Toronto, CA', 'Ontario', 'yes'],
    ['Montréal, QC', 'Quebec', 'yes'],
    ['Montréal, QC', 'Québec', 'yes'],
    ['Montreal, QC, Canada', 'Montréal', 'yes'],
    ['London, ON, Canada', 'London', 'yes'],
    ['London, ON, Canada', 'Ontario', 'yes'],
    ['London, UK', 'Ontario', 'no'],
    ['London, UK', 'London, ON', 'no'],
    ['Ontario, CA', 'Ontario, Canada', 'no'],
    ['Ontario, CA, USA', 'Ontario', 'no'],
    ['Cambridge, MA, USA', 'Ontario', 'no'],
    ['Aurora, CO', 'Aurora, ON', 'no'],
    ['Aurora, IL, USA', 'GTA', 'no'],
    ['Vancouver, WA', 'British Columbia', 'no'],
    ['Markham, ON', 'Toronto', 'no'],
    ['Greater Toronto Area', 'GTA', 'yes'],
    ['Greater Toronto Area', 'Ontario', 'yes'],
    ['Ottawa, ON', 'GTA', 'no'],
    ['Hybrid - Toronto, ON', 'Ontario', 'yes'],
    ['Toronto, ON (Hybrid)', 'GTA', 'yes'],
    ['Waterloo, ON', 'Waterloo Region', 'yes'],
    ['Vancouver, BC, Canada', 'Canada', 'yes'],
    ['New York, NY', 'Canada', 'no'],
    ['San Francisco, CA', 'Canada', 'no'],
    ['San Francisco, CA', 'Ontario', 'no'],
    ['Canada', 'Ontario', 'unknown'],
    ['Ontario', 'Toronto', 'unknown'],
    ['Ontario', 'GTA', 'unknown'],
    ['Multiple Locations', 'Ontario', 'unknown'],
    ['3 Locations', 'Ontario', 'unknown'],
    ['Hybrid', 'Ontario', 'unknown'],
    ['Remote', 'Ontario', 'unknown'],
    ['Paris', 'Ontario', 'no'],
  ];

  for (const [text, place, want] of cases) assert.equal(fit(text, place), want, `${text} for ${place}`);
});

test('remote jobs match only the chosen country, and an unnamed country stays unknown', () => {
  const remote = (t: string) => placeFit(t, { places: ['Toronto'], remoteCountry: 'Canada' });

  assert.deepEqual(
    [
      'Remote in Canada',
      'Canada (Remote)',
      'Remote - Canada',
      'Remote, ON',
      'Remote in USA',
      'Remote - US',
      'Remote',
    ].map(remote),
    ['yes', 'yes', 'yes', 'yes', 'no', 'no', 'unknown'],
  );
});

test('a job with a vague location is kept, and one clear match is enough', () => {
  const c = { places: ['Ontario'], remoteCountry: null };

  assert.equal(locationFit(['Multiple Locations'], c), 'unknown');
  assert.equal(locationFit(['New York, NY', 'Toronto, ON'], c), 'yes');
  assert.equal(locationFit([], c), 'unknown');
  assert.equal(locationFit(['New York, NY'], { places: [], remoteCountry: null }), 'yes');
});

test('a city name shared with other countries is read using the rest of the search', () => {
  const gta = { places: ['Toronto', 'Aurora', 'Milton'], remoteCountry: 'Canada' };

  assert.deepEqual(
    ['Aurora, ON', 'Aurora, IL', 'Aurora, CO', 'United States', 'Remote in USA', 'LA', 'United Kingdom', 'Canada'].map(
      (l) => placeFit(l, gta),
    ),
    ['yes', 'no', 'no', 'no', 'no', 'no', 'no', 'unknown'],
  );
  assert.equal(
    placeFit('London, UK', { places: ['London'], remoteCountry: null }),
    'yes',
    'with no other clue, London can be either one',
  );
  assert.equal(placeFit('London, UK', { places: ['London', 'Ottawa'], remoteCountry: null }), 'no');
});
