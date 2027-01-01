import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { oklch } from '../server/color.ts';
const web = join(import.meta.dirname, '../web'),
  read = (f: string) => readFileSync(join(web, f), 'utf8');
test('colors and type sizes live only in the design files', () => {
  const parts = globSync('theme/*.css', { cwd: web }).filter((f) => !/daylight|timetable|evening/.test(f)),
    base = parts
      .map(read)
      .join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(base.match(/font-size:(?!\s*(?:var|calc))[^;}]+/g) ?? [], []);
  assert.deepEqual(
    (base.match(/#[\da-f]{3,8}\b/gi) ?? []).filter((c) => !['#fff', '#0000001a', '#ffffff1a', '#000'].includes(c)),
    [],
    'only the white logo plate and masks',
  );
  for (const f of globSync('{app,parts,lib}/**/*.{ts,tsx}', { cwd: web }))
    assert.deepEqual(read(f).match(/#[\da-f]{6}\b|fontSize/gi) ?? [], [], f);
});
test('every design names the same things, and none of them is yellow', () => {
  const names = (f: string) => new Set([...read(`theme/${f}.css`).matchAll(/(--[\w-]+):/g)].map((m) => m[1]!)),
    [a, b, c] = ['daylight', 'timetable', 'evening'].map(names) as [Set<string>, Set<string>, Set<string>];
  assert.deepEqual([...b].sort(), [...a].sort());
  assert.deepEqual([...c].sort(), [...a].sort());
  for (const f of ['daylight', 'timetable', 'evening'])
    for (const [hex] of read(`theme/${f}.css`).matchAll(/#[\da-f]{6}\b/gi)) {
      const [, chroma, hue] = oklch(
        ...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]),
      );
      assert.ok(chroma < 0.03 || hue < 68 || hue > 122, `${hex} in ${f} is yellow`);
    }
});
test('two screens never style the same class name, because the whole site shares them', () => {
  const // These belong to every screen on purpose.
    shared = /^(?:base|daylight|timetable|evening)\.css$/,
    owner = new Map<string, string>(),
    clashes: string[] = [];
  for (const f of globSync('*.css', { cwd: join(web, 'theme') }).filter((f) => !shared.test(f))) {
    const css = read(`theme/${f}`).replace(/\/\*[^]*?\*\//g, '');
    // A name on its own at the start of a rule is what reaches every screen.
    for (const [, name] of css.matchAll(/(?:^|[},])\s*\.([\w-]+)(?=\s*[,{])/g)) {
      const first = owner.get(name!) ?? f;
      owner.set(name!, first);
      if (first !== f) clashes.push(`.${name} is in ${first} and ${f}`);
    }
  }
  assert.deepEqual([...new Set(clashes)], []);
});
