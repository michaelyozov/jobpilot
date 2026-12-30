# JobPilot rebuild: how to run it

Do the quick start first. It makes today's app safe to use for summer applications while you rebuild. After that there are eight steps, one at a time. Each one stops and shows you something before the next begins.

## Set up once

1. Unzip, and put the `prompts` folder in the root of your `jobpilot` repo.
2. Commit or stash any changes you have, so nothing gets mixed in. `git status` should list only `prompts/`.
3. In a terminal, from the repo root:

```sh
git switch main && git pull
git switch -c rebuild
node --version        # must be 24 or later
mkdir -p .claude/agents
cp prompts/agents/*.md .claude/agents/
cp -n prompts/settings.json .claude/settings.json
printf '\n.claude/worktrees/\n.claude/settings.local.json\n' >> .gitignore
git add -A && git commit -m "Add rebuild prompts and agents"
claude
```

`cp -n` won't overwrite a settings file you already have. If you have one, merge the two keys by hand.

Your repo is public, so never put your resume, transcript or real job data in these files.

## Then paste these, one per session

Run `/clear` between steps. Everything important is saved in files, so nothing is lost.

| Step | Paste this | You get | You decide |
|---|---|---|---|
| **Quick start** | `Read prompts/00-brief.md and prompts/05-build.md, then do the quick start.` | A fixed version you can apply with today | Start applying |
| 1. Plan | `Read prompts/00-brief.md and prompts/01-plan.md, then do step 1.` | `docs/PLAN.md` | Is the scope right? |
| 2. System design | `Read prompts/00-brief.md and prompts/02-system-design.md, then do step 2.` | A new `docs/DESIGN.md`, and a tiny desktop app that opens | Approve the design |
| 3. Look and feel | `Read prompts/00-brief.md and prompts/04-look-and-feel.md, then do step 3.` | Three clickable mockups | Pick one |
| 4. Foundation | `Read prompts/00-brief.md and prompts/05-build.md, then do wave 0.` | Test setup, new database, shared types agreed | Try it |
| 5. Engine | `Read prompts/00-brief.md and prompts/05-build.md, then do wave 1.` | Better matching, resumes and app shell | Label about 60 jobs |
| 6. Interface | `Read prompts/00-brief.md and prompts/05-build.md, then do wave 2.` | The real app | Use it for a real application |
| 7. Swarm review | `Read prompts/00-brief.md and prompts/06-review-swarm.md, then do step 7.` | A list of proven bugs, then fixes | Which fixes matter |
| 8. Ship | `Read prompts/00-brief.md and prompts/05-build.md, then do wave 3.` | JobPilot in your Applications folder | Merge to main |

Use plan mode (Shift+Tab) for step 1. `03-algorithms.md`, `07-testing.md` and `08-references.md` are read by the other prompts, so you never paste them.

## Agents or swarm?

- **Steps 5 and 6 use subagents.** Each gets its own copy of the repo (a git worktree) and its own set of files, so they can't overwrite each other.
- **Step 7 uses an agent team, the real swarm.** The reviewers message each other and try to disprove each other's findings. Arguing helps a review. It mostly gets in the way of building.

Agent teams are experimental and off by default. Turn them on for step 7 only:

```sh
CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude
```

Leave them off in steps 5 and 6. With teams on, an agent that Claude gives a name can become a teammate working in your main folder instead of its own worktree.

Parallel agents use up your plan much faster than one session. If you're close to your limit, add this to the step 5 or 6 prompt: `Run the agents one after another instead of in parallel.` You get the same result, slower.

## If something goes wrong

- **It says done but you doubt it:** `Run the verifier agent on this wave. Show me the commands and their real output.`
- **It starts drifting:** `Stop. Reread prompts/00-brief.md and docs/PLAN.md, and tell me what you're doing that isn't in them.`
- **It still looks generic:** `Take a screenshot, open it, and run the generic check in prompts/04-look-and-feel.md on it. List what fails before changing anything.`
- **An agent built on old code:** check that `.claude/settings.json` has `"baseRef": "head"`. Without it, new worktrees start from the remote's default branch and miss your latest work.
- **A session runs out of room:** `/clear`, then paste the same step again. `docs/PROGRESS.md` says where it stopped.
