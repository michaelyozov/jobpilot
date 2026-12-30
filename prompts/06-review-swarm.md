# Step 7: swarm review

Create an **agent team** to break JobPilot before a user does. This needs `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`. If teams are not available, say so, then run the same roles as parallel subagents and do the cross-checking yourself.

Teammates don't change application code in this step. They may write throwaway scripts and tests in a temporary folder. Give each one the brief, the design, `prompts/07-testing.md`, and how to start the app with invented data in its own data folder and on its own port.

## The team: five teammates, use these names

| Name | Tries to prove |
|---|---|
| `liar` | A false claim can reach the resume, cover letter or a form. Tries invented results, swapped employers, "helped" becoming "led", instructions hidden in job posts, and 60 ways to ask about work permission |
| `skeptic` | The algorithms don't earn their place. Reruns every measurement, looks for leaks between training and test decisions, and tries simpler versions that do as well |
| `breaker` | Data can be lost or work repeated. Kills the app mid-task, fills the disk, upgrades old databases, goes offline, sleeps, opens it twice, sends broken site responses |
| `newcomer` | A first-time user gets stuck. Uses only the interface, keyboard first, then with zoom, dark mode, long names, 0 jobs and 3,000 jobs. Runs the generic check in `prompts/04-look-and-feel.md` on every screen |
| `intruder` | Private data can leak. Tries other websites calling the local API, paths outside the app folder, scripts in descriptions, the desktop bridge, logs, and personal data in the repo's history |

## How they work

1. **Alone first.** No sharing yet, so they don't all chase the first idea.
2. **Every finding needs proof:** exact steps or a failing test, what happened, what should have happened, and who it hurts. No proof, no finding.
3. **Then argue.** Each finding goes to one other teammate, who tries to disprove it by running it. `liar` and `skeptic` check each other. `breaker`, `newcomer` and `intruder` check in a circle.
4. **A finding survives only if the other teammate reproduced it.** Unsettled ones are listed separately.
5. You stay the lead. Wait for them to finish. Don't start fixing, and don't add findings of your own without the same proof.

## Rank what survives

| Level | Meaning |
|---|---|
| Stop | A false statement about the user, lost data, leaked data, or anything submitted without them |
| Fix now | A main task fails or gives a wrong result |
| Fix soon | Confusing, slow or ugly, but there is a way around it |
| Leave | Real, but not worth the code |

Write `docs/REVIEW.md`: a table of surviving findings, worst first, each with its proof. Then what was disproved, what was never tested, and the three weakest parts of the app in plain words.

Expect real findings. If a teammate returns nothing, have it show what it tried before you believe it.

Then stop, show him the top of the list, and ask which to fix. After he answers, shut the team down, turn teams off, and fix them with ordinary subagents: a failing test first, one fix per commit, and the `verifier` at the end.
