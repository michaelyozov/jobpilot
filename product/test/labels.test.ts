import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { requirementsIn } from '../server/facts.ts';
import { match } from '../server/match.ts';
import { NOTHING_SAID } from '../server/setup.ts';
import { SAM } from './people.ts';

/**
 * 150 requirement lines from real public job posts, at most 3 from one employer, without the employers' names.
 * Every label was decided by reading the line, not by running Workterm. If a label is wrong, say why in the commit.
 *
 * Picked with a fixed random seed (20261231): 50 from anywhere, 48 found by words about years, year of study, a
 * graduation date, co-op, grades, the right to work, a licence or a language (four only looked like it), and 52 found
 * by words on Sam's resume, like Python, SQL, Excel or computer science.
 * The last group is there because "have it" can only be right, or wrong, on lines like those. So these numbers
 * describe hard lines. They don't describe an average post.
 *
 * The person is Sam Rivera on 31 December 2026, in second year, with nothing answered in the setup.
 *   have    every part is plainly shown by the resume
 *   check   what can be compared fits, but a part can't be known
 *   partly  some of it is shown, and some of it isn't
 *   none    none of it is shown. A degree in another field or at another level counts as not shown
 *   judge   nothing a resume or the setup can show
 * Words like "strong" and "proficient" are not a part by themselves, because no resume could ever prove them.
 */
type Label = 'have' | 'check' | 'partly' | 'none' | 'judge';
const LABELS: { line: string; label: Label; why: string }[] = JSON.parse(
  readFileSync(join(import.meta.dirname, 'labels/requirements.json'), 'utf8'),
);
const NOW = new Date('2026-12-31T17:00:00Z'),
  GOAL = 0.98,
  /** Fewer claims than this and the number would mean nothing. */
  ENOUGH = 20;
/** What Workterm says about one line of a post. Nothing when it doesn't see a requirement there. */
const says = (line: string): string => {
  const rows = match(requirementsIn(`Requirements\n\n- ${line}`), SAM, NOTHING_SAID, NOW);
  return rows.some((r) => r.state === 'have') ? 'have' : (rows[0]?.state ?? 'nothing');
};
const share = (n: number, of: number) => `${n} of ${of}${of ? ` (${((100 * n) / of).toFixed(1)}%)` : ''}`;

test('the labeled lines are a fair set', () => {
  assert.equal(LABELS.length, 150);
  assert.equal(new Set(LABELS.map((l) => l.line)).size, 150, 'no line twice');
  for (const l of LABELS) {
    assert.ok(['have', 'check', 'partly', 'none', 'judge'].includes(l.label), l.line);
    assert.ok(l.why.trim(), `no reason given for: ${l.line}`);
  }
});
test('when it says "You have it", it is right at least 98 times in 100', (t) => {
  const all = LABELS.map((l) => ({ ...l, said: says(l.line) })),
    claimed = all.filter((l) => l.said === 'have'),
    wrong = claimed.filter((l) => l.label !== 'have'),
    truly = all.filter((l) => l.label === 'have'),
    missed = truly.filter((l) => l.said !== 'have'),
    right = claimed.length - wrong.length;

  t.diagnostic(`"You have it" is right: ${share(right, claimed.length)}. Goal: ${GOAL * 100}%`);
  t.diagnostic(`"You have it" is found: ${share(truly.length - missed.length, truly.length)}. No goal, only shown`);
  t.diagnostic(`Same answer as the label: ${share(all.filter((l) => l.said === l.label).length, all.length)}`);
  for (const l of wrong) t.diagnostic(`WRONG, really "${l.label}": ${l.line} [${l.why}]`);
  for (const l of missed) t.diagnostic(`Missed, it said "${l.said}": ${l.line} [${l.why}]`);

  assert.ok(
    claimed.length >= ENOUGH,
    `It said "You have it" for only ${claimed.length} of ${all.length} lines, and ${truly.length} really are. ` +
      `With fewer than ${ENOUGH}, being right means nothing.`,
  );
  assert.ok(
    right / claimed.length >= GOAL,
    `"You have it" was right ${share(right, claimed.length)}. Wrong on:\n${wrong.map((l) => `- ${l.line}`).join('\n')}`,
  );
});
