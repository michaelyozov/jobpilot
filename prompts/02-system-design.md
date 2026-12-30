# Step 2: system design

Needs an approved `docs/PLAN.md`. Also read `prompts/03-algorithms.md`, `prompts/07-testing.md` and `prompts/08-references.md`. Replace `docs/DESIGN.md` with the new design and prove the risky part with a small working spike. No features yet.

## What the design document must contain

1. Goals, non-goals and constraints
2. Quality targets with numbers: responsiveness, startup time, memory, recovery and privacy
3. Context, container and component views (the first three C4 levels)
4. Module boundaries and which way dependencies point. Domain logic has no I/O. Storage, network, model, browser and window sit behind small interfaces, so each can be faked in a test
5. Data model, migrations, and a backup and restore plan
6. State machines for jobs, tasks and applications, listing every allowed change and rejecting the rest in code
7. API and event contracts, with input checks at the edge and one error format
8. Concurrency: what can run at once, what is transactional, and how each task stays idempotent when retried
9. A threat model that starts from today's table and adds the desktop bridge, clipboard and migration
10. Failure table (below)
11. Test strategy: which layer proves each invariant in `prompts/07-testing.md`
12. Decisions as short records in `docs/decisions/`: context, options, choice, consequences

Keep it honest about scale: one user, one laptop, a few thousand jobs. Good design here means clear boundaries and safe failure, not more moving parts.

## Settle these, with reasons

For each one, compare at least two real options in a short table and pick. The recommendation is a starting point. Overrule it if you have evidence.

### 1. Desktop shell
Recommended: **Electron**. The backend is already Node and uses `node:sqlite`, Playwright and child processes. Electron ships its own Node, while Tauri would need a second bundled Node program beside it. Electron 45 bundles Node 24, which this code needs. Check the current version.

Traps to handle:
- **Apps opened from the Dock don't get the terminal's `PATH`,** so `spawn('claude')` fails even though it works from a terminal. Find it through the user's login shell and the usual install folders, let the user choose a path, and show a clear health check.
- Data now lives in `../data`, next to the source. Inside an app bundle that is read only. Move it to the app's user data folder. On first run, copy the old data safely (`VACUUM INTO` for the database), check it opens, and leave the original alone.
- The code runs TypeScript directly and finds files with `import.meta.dirname`. A packaged app needs compiled output and paths that survive packaging.
- Quitting must stop the backend. Opening it twice must focus the first window.
- Replace the hand-written LaunchAgent with the platform's login item setting, and remove the old file.
- Run the backend outside the main process so a slow query never freezes the window.
- Window security: context isolation on, node integration off, sandbox on, a small typed preload. Outside links open in the normal browser.
- An app he builds for himself is simple. Giving it to other people without warnings needs a paid Apple Developer membership and notarization. Say which one we are doing.

`npm start` in a browser must keep working for development and tests.

### 2. Live updates
Replace 4 second polling with one event stream that sends only changes. The browser's `EventSource` can't send the `x-token` header, so read the stream with `fetch`. On reconnect, get back in step without missing anything.

### 3. Data model
Write the full schema and migrations. Migrations are only ever added, never edited. It needs:
- A **job** that can have several **postings**, so duplicates merge and can be split again
- Parsed places, so searching doesn't read text again
- What the user decided and why, for the ranking to learn from
- Tailored resume versions with the state of each line
- Documents: resume, cover letter, transcript, packet
- What each model call was for, its input hash and its size, so identical work is never paid for twice

### 4. Task priority
Tasks need a priority, so the best job is tailored first and anything the user just clicked goes ahead of background work. Low priority work must still finish eventually. Also decide how a daily limit works when a better job arrives after it has been used up.

### 5. Shared code
The fact checker has to run in the interface as the user types and in the backend before anything is saved. Put pure logic in one place with no Node imports, so both sides use the same code.

## Draw it

Include real diagrams with arrows, in Mermaid:
1. Processes and what passes between them
2. A job's life, from posting to closed, with every state and what causes each change
3. One full sequence: the user captures a Workday description, then sees a score and a resume
4. Tables and how they connect

Remove job states that nothing uses. `ready` and `filling` look unused today.

## Contracts

Write the shared types in `src/shared/contracts.ts`: API requests and responses, events, and the inputs and outputs of the ranker, fact checker and page fitter. Agents will build against these at the same time, so be exact. After approval, only the lead changes them.

## Failure table

For each, say what the user sees and what the app does: Claude not installed, signed out, or over its limit; Chrome missing; no internet; a job site changed its format; the computer sleeps during a task; the disk is full; the database won't open; two forms open at once.

## Prove it

Build the smallest packaged app that opens a window, starts the backend, writes and reads one row with `node:sqlite`, finds and calls `claude`, prints a one page PDF through installed Chrome, and quits leaving nothing running. **Open it from Finder, not the terminal.** Show the evidence. If this fails, the design changes.

## Before you show it

Launch two subagents in parallel with fresh context. One looks for ways data could be lost or leaked. The other looks for parts that are more complicated than one person's laptop app needs. Fix what they prove.

Then stop. Show the main diagram, the decisions table and the spike's result, and wait for approval.
