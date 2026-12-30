# Step 1: plan

Write the plan. Do not change any application code in this step.

## First, find out what is true

1. Read `prompts/07-testing.md` and `prompts/08-references.md`, then all of `src/`, `web/src/`, `test/` and `docs/DESIGN.md`. It is about 3,000 lines, though some are very long.
2. Run `npm ci`, then the type check, tests and build. Record the real results.
3. Copy `prompts/known-bugs.test.ts` to `test/`, run it, and confirm which tests fail. Remove the copy afterwards.
4. Confirm or reject each item in the brief's "found by reading" list.
5. Start the app with invented data and at least 300 jobs. Do these as a user would, and write down every point where you wait, get confused or run out of things to do:
   - First run, from nothing to a ranked list
   - Get through 20 jobs quickly
   - Handle one Workday job from posting to resume
   - Correct one bad sentence in a tailored resume
   - See what needs attention today

## Then ask

Ask at most five questions, all at once, and only where the answer changes the plan. Give a recommended answer for each. Good ones are likely about whether other people will install it, Mac only or Windows too, and what he does by hand today that annoys him most. Don't ask what the code can tell you.

## Then write `docs/PLAN.md`, about three pages

1. **The job.** What he is trying to get done, in two sentences.
2. **What is wrong today,** ranked by how much it hurts him, with evidence.
3. **What we will build.** For each feature: who does what, what they see, and how we will know it works.
4. **What we will not build,** and why.
5. **Order of work,** matching the waves in `prompts/05-build.md`. Change the waves if you find a better order, and say why.
6. **Test plan.** Each feature's acceptance criteria, written as Given, When, Then, and the layer that tests each one.
7. **Risks.** For each: how likely, how bad, and the smallest experiment that would settle it.
8. **Targets,** with how each is measured.

Start with these features and argue with them:

| Feature | Why |
|---|---|
| More Canadian sources, and a work term length filter | One openly licensed list has about 70 Ontario Summer 2027 roles that the current one lacks |
| Triage: keyboard first, instant, with undo | Hundreds of jobs, most of them a no |
| Quick capture for sites that block apps | 102 of 151 local matches |
| Resume workbench: accept, edit or restore each line, checked as you type | He can't edit a tailored resume in the app at all today |
| Why this score, with adjustable priorities | A bare number can't be trusted or corrected |
| Pipeline board with drag, plus a Today view | Follow-ups and deadlines get missed |
| Cover letters using the same fact check | Many postings ask for one, and the app has none |
| One PDF packet: cover letter, resume, transcript | Several employers want a single file |

Suggested targets, to adjust once you have measured today's numbers:

- An Ontario search keeps at least 98% of the Ontario jobs in the saved fixture
- Any triage action shows its result in under 100 ms with 3,000 jobs
- A blocked job goes from posting open to description saved in under 10 seconds
- No unsupported claims get through a 100 case adversarial set, and at least 95% of honest rewrites still pass
- The new ranking beats today's on his own labels, or it doesn't ship

## Before you show it

Launch one subagent with fresh context. Give it only the brief and your plan, and ask: "What is wrong, missing or too big here? What would you cut?" Fix what it gets right.

Then stop. Show a one screen summary, the open questions and your three biggest doubts, and wait for approval.
