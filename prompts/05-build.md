# Build waves

Read `prompts/07-testing.md` and `prompts/08-references.md` first. Do only the wave you were asked for, then stop.

The quick start needs nothing else. Wave 0 needs an approved `docs/PLAN.md` and `docs/DESIGN.md`. Wave 1 also needs `src/shared/contracts.ts`. Wave 2 also needs `docs/DESIGN-SYSTEM.md`.

You are the lead. You plan, hand out work, merge and check. In waves 1 and 2 you don't write features yourself.

## Quick start: usable today. One session

Summer roles are closing now, so he needs a safe version before the rebuild. Keep the current design and make small direct fixes, one commit each, with a failing test first.

1. Copy `prompts/known-bugs.test.ts` to `test/` and confirm all nine fail. Mark each one `todo` with its bug number, and remove the mark as you fix it.
2. Fix what is dangerous: the visa answer (bug 1), boards losing results (2), jobs vanishing from the resume (5).
3. Fix what hides jobs: place search (3), with a simple list of provinces, cities and regions for now, and job type (6). Wave 1 replaces both.
4. Fix work term questions (7), and give the daily limit to the best jobs first (10, with a new test).
5. Add the `coawp` source from `prompts/08-references.md`, with contract tests, its credit shown in the app and README, and a filter for work term length. Unknown lengths are kept and marked. Until real duplicate detection exists, use only exact links and requisition numbers.
6. Bugs 4, 8 and 9 stay `todo` for wave 1. Until 4 is fixed, add a plain reminder above the resume: "Read every changed line. The checker misses some made-up claims."

**Show:** the before and after for each fix, how many Ontario Summer 2027 roles he sees now compared with before, and the exact steps to start using it today.

---

## Handing work to an agent

Agents don't see this conversation. Every task you give includes:

- The goal, and why it matters to the user
- Files it may change, and files it must not touch
- The exact contract and the section of `prompts/03-algorithms.md` to follow
- How it will be judged, including the numbers
- What to send back: commit, commands with real output, and what it did not finish

Lead rules:

- Agents that run at the same time never share a file. If two need the same file, you make that change first, or run them in order.
- Only the lead edits `src/shared/contracts.ts`, `package.json`, the lockfile, `src/core/db.ts`, `src/core/app.ts` and `src/server.ts` during a parallel wave. An agent that needs a change there asks for it in its report.
- Commit before launching agents. Their worktrees start from your last commit. Each runs `npm ci` first, because `node_modules` isn't copied.
- Use at most four agents at once. Three focused ones usually beat five.
- Merge one at a time and run every check after each merge. Never merge red.
- Don't trust a report. Read the diff and run it. Then use the `verifier` agent, which did not write the code.
- If an agent fails twice on the same thing, stop and rethink the task. Don't send it a third time unchanged.

---

## Wave 0: foundation. One session, no parallel work

In this order, one commit each:

1. **Formatting.** Add Prettier and format everything, with no other changes. Over a hundred lines are longer than 200 characters, so parallel edits would conflict constantly.
2. **Test setup.** `npm test` only looks at `test/*.test.ts`, so tests in subfolders would be silently skipped. Change it to include them, keep end to end tests in their own command, and prove it by adding a failing test in a subfolder. Add ESLint, `fast-check`, `@playwright/test`, the accessibility check and the CI layers from `prompts/07-testing.md`.
3. **Check the quick start.** Its fixes pass, and only bugs 4, 8 and 9 are still `todo`. If the quick start was skipped, do it now.
4. **Schema and contracts** from the approved design, with a test that upgrades a database made by today's version without losing anything.
5. **Fixture.** Save about 400 real public listings, trimmed to the fields used, with a mix of Canadian, American, remote and duplicate jobs. Note the date and source. Include no personal data.
6. **Split** `src/core/app.ts` so later agents can work without all needing that file.
7. **CLAUDE.md** under 80 lines: commands, layout, the rules from the brief, and where the docs are.

**Show:** the app running with the fixes, and a before and after for each bug.

---

## Wave 1: the engine. Four agents in parallel

| Agent | Builds | Owns |
|---|---|---|
| `ranking-engineer` | Places, duplicates, job type, skill detection, ranking (sections 1 to 4) | `src/match/`, `src/sources/`, `test/match/` |
| `resume-engineer` | Fact checker, page fitting, the new template, cover letters, the PDF packet (sections 5 and 6) | `src/resume/`, `test/resume/` |
| `test-engineer` | Acceptance, property and adversarial tests for the other three, written from the requirements | `test/acceptance/` |
| `desktop-engineer` | App shell, data move, health check, event stream client, global shortcut, packaging | `desktop/`, `scripts/`, `test/desktop/` |

`resume-engineer` needs skill detection. Agree on that interface first and have it use a stub until the real module is merged.

Also in wave 1, `ranking-engineer` adds the `vanshb03` source and readers for the most common career sites in the fixture that JobPilot can't read yet.

Merge order: ranking, resume, desktop, tests. Then you wire them into the server, remove the `todo` marks, and get all nine tests passing.

Then add a simple labeling screen and ask him to label about 60 real jobs. Run the ranking comparison and report the numbers honestly, even if the simple version wins.

**Show:** the results table for each algorithm against its baseline, a sample resume PDF you have looked at, and the app opening from Finder.

---

## Wave 2: the interface

**First, by yourself:** the app frame, theme, routing, store, keyboard system, undo, command menu and shared components. Merge that before launching anyone.

**Then four agents in parallel:** `test-engineer` writes the eight end to end tasks from `prompts/07-testing.md` in `test/e2e/`, and three `ui-engineer` agents each own one folder:

| Task | Owns |
|---|---|
| Triage, quick capture and why this score | `web/src/triage/` |
| Resume workbench and cover letter editor | `web/src/workbench/` |
| Pipeline, Today, first run and settings | `web/src/pipeline/`, `web/src/setup/` |

First run should take under five minutes: resume in, facts checked, places and roles chosen, and a ranked list on screen while the scan is still going.

Then integrate and go through the whole app yourself. Consistency between the three areas is your job. Look for the same action with two names, different spacing, or two ways to undo.

**Show:** a recording or screenshots of the five tasks from step 1, with how long each took before and after. Then ask him to do one real application with it, and write down every place he hesitates.

---

## Wave 3: ship. After the swarm review

1. Fix what the review proved, worst first, with a test for each.
2. Test an upgrade on a copy of a real database. Never the original.
3. Build the app, install it to Applications, restart the computer, and open it. Test with no internet, Claude signed out, and Chrome closed.
4. Leave it running for a few hours. Memory should stay flat, with no leftover processes after quitting.
5. Rewrite the README for someone who has never seen it: what it does, screenshots with invented data, how to install, and its limits.
6. Add a CI job that builds the app.
7. Go through his answer to each of the five things he asked for in the brief. For each: met, partly met or not met, with proof.

**Show:** the installed app, that list, and what you would do next. Merge to main only when he says so.
