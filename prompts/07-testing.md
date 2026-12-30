# Test strategy

Read this before writing any code. Tests exist so the user can trust the app with real applications. A test that can't fail is worse than none.

## Invariants

These must hold always. Each gets property tests with `fast-check`, not only examples, and a name that states the rule.

1. No resume, cover letter or form value contains a claim that the confirmed facts don't support.
2. Employers, titles, dates and degrees in any output equal the profile exactly.
3. Nothing is ever submitted by the app.
4. Every job in the profile's experience appears on every tailored resume.
5. Running a scan, a task or a migration twice gives the same state as running it once (idempotency).
6. Stopping the process at any point loses no confirmed user action and repeats no paid model call that already finished.
7. A job is hidden only by a requirement that clearly failed, and the reason is stored.
8. Undo returns exactly the earlier state.
9. The parts of a match score add up to the score shown.
10. The app sends no request to LinkedIn, Indeed or Glassdoor.

## Layers

| Layer | Covers | Tool |
|---|---|---|
| Unit | Pure logic: places, duplicates, skills, ranking, fact checker, page fitting | `node:test`, already in use |
| Property | The invariants, plus comparing clever algorithms with brute force on small inputs | `fast-check` |
| Contract | Each job source against a small saved real response, plus an empty, a changed and a broken one | `node:test` with fixtures |
| Integration | API, task queue, database and migrations together, with a fake model and fake clock | `node:test`, a temporary SQLite file |
| End to end | Real user tasks in the real interface | `@playwright/test` |
| Packaged app | Opens, finds Claude, writes data, makes a PDF, quits cleanly | A script run against the built app |
| Accessibility | Every screen and dialog, in light and dark | `@axe-core/playwright` |
| Evaluation | Quality of matching, ranking and fact checking, as numbers | Labeled sets, reported in CI |

Keep `node:test`. Don't switch test runners without a measured reason.

**Evaluations are not tests.** A test is right or wrong. An evaluation is a score with a sample size. Store the agreed minimum for each one and fail the build when it drops below.

## How each test is written

- One behavior per test. The name is a sentence a user would understand: "a broken company board does not lose the other boards".
- Arrange, act, assert, in that order, with blank lines between.
- Assert what the user or caller sees, not private details. A refactor that keeps behavior should break nothing.
- Expected values are written by hand. Never compute them with the code being tested, and never paste its output in without checking it.
- Include the edges: empty, one, many, the exact limit, one over, very long, other languages, bad data, failure halfway.
- Fake only what is outside the app: the network, Claude, Gmail, the clock, randomness and the keychain. Use the real database.
- No sleeping. Wait for a condition, or move the fake clock.
- No shared state and no required order. Print the seed for every random test.
- Invented people only.

## Rules that keep it honest

- **A bug fix starts with a failing test.** Show it failing, then passing.
- **The author doesn't grade their own work.** `test-engineer` writes the acceptance tests from the requirements, before or without seeing the implementation.
- **Never make a test pass by loosening it.** If a test is truly wrong, explain why in the commit.
- **A flaky test is a bug.** Find the cause within the wave. Never just rerun it.
- **Mutation testing** with Stryker on the fact checker, form answers, places, duplicates and ranking: aim for 80%, and look at every survivor. If Stryker doesn't work with this setup, break the code by hand in 20 places and report how many the tests caught.
- Line coverage is a flashlight, not a goal. Use it to find untested code, and don't chase a number.
- The whole offline suite, without end to end, finishes in under 60 seconds.

## End to end tasks that must pass

1. New user: resume in, facts confirmed, search set, ranked list shown.
2. Go through 20 jobs with only the keyboard, undo two.
3. Capture a description from the clipboard, get a score and a resume.
4. Edit a line to add a false number, see it marked, fix it, export the PDF, read the text back.
5. Fill a local copy of a Greenhouse style form. Nothing is submitted, unclear questions stay blank.
6. Mark as applied, move to interview, undo.
7. Close the app during tailoring, reopen, and it finishes once.
8. Upgrade a database made by version `a836504` with every row intact.

## CI

On every push: formatting, lint, type check, unit, property, contract, integration, build. On pull requests: end to end, accessibility and evaluations too. Fail if personal files are tracked or if a test is skipped without a linked reason. Pin action versions.
