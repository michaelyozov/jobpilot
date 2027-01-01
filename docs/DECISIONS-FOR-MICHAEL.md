# Decisions for Michael

You were away, so I picked. Each one says what it would take to change it. The ones marked **★** are the ones I'd look at first.

## Phase 1

| | What I picked | Why | To change it |
|---|---|---|---|
| ★ | Working name **Workterm** | It is what Canadian students already call it. `workterm.ca` was free on 30 December 2026. `workterm.com` is taken. No trademark check was done | One line in `web/lib/brand.ts` |
| ★ | Monthly limit **$0** now. Suggested **$40** for a first test with 10 students | You said $0. The math is in `docs/product/REQUIREMENTS.md` | Tell me a number |
| | Starts with second years at Canadian universities | Narrow enough to be good at | Requirements, first section |
| | Website first | Your rule, and it works on Windows | |
| | First release: find, understand, match, make a resume, track | The plan says to be harsh | The scope table |
| | The code stays public for now, because it already is | Nothing was pushed. Decide before launch | Repo settings |
| | Nobody else has access | You didn't name anyone | |
| | **Skipped:** using the five competitors by hand, and the five interviews | Both need you or real accounts. The questions are ready | |

## Phase 2

| | What I picked | Why | To change it |
|---|---|---|---|
| ★ | The **Daylight** design | Best balance of density and reading room. Timetable is faster, Evening is calmer | One word in `web/lib/brand.ts`, or try them in Settings |
| ★ | **No match score out of 100.** It says "4 of 6" and shows each line | A single number hides why. Your plan asked for a table and not a number | Say if you miss it |
| | Plain CSS with named values, not Tailwind and a component kit | Three switchable designs are simpler this way, and it can't look like a kit | A day's work to change |
| | Real Postgres inside Node (PGlite), saved in `.data` | Free, no install, no account, and the same SQL works on hosted Postgres | See `docs/product/DESIGN.md` |
| | My own email and password sign-in for now | Supabase needs an account | Replace before launch: it can't reset passwords or check emails |
| | A small task table, not pg-boss | PGlite allows one connection | Swap when hosted |
| | Job facts and matching use rules, not AI | Free, instant, and can't invent. They miss odd wording | Add Haiku reading later, about $2 a month for everyone |
| ★ | The product doesn't use the SimplifyJobs list | It has no license. The product has fewer jobs than your current app because of this | Ask them for written permission |
| | **Skipped:** two rounds of changes with you, and the side by side test against LinkedIn | Both need your eyes | Tell me what bugs you |

## Phase 3, slices 1 to 5

| | What I picked | Why | To change it |
|---|---|---|---|
| ★ | Your Claude login writes the resumes for now, with Sonnet 5.6 | $0, and only for your own testing. **Anthropic doesn't allow a public site to run on it** | Set `WORKTERM_AI=api` once you have a key |
| ★ | Daily limits: 10 resumes, 10 letters and 5 uploads each, 200 AI requests for everyone together | Stops surprises. A failed try isn't counted | `server/config.ts` |
| ★ | You may type anything into your own resume, but the page warns when a line goes past your confirmed facts | It's your resume. The AI may not do this, only you | Say if it should block instead |
| | A letter sentence that can't be backed up is removed. A resume line is replaced with your own words | Shorter is better than invented | |
| | Jobs come from coawp.com, with credit, and 24 employers' own feeds | Clear permission | Add employers in `server/config.ts` |
| | The vanshb03 list isn't used either | Its entries may be copied from elsewhere. Not checked | Ask its owner |
| | A job closes after two complete checks miss it | One bad download can't empty the list | |
| | On the paid API, a request Claude refuses for safety is passed to a backup Claude model | Fewer dead ends. The backup's own price applies | Remove `fallbacks` in `server/model.ts` |
| | Yellow can appear in a company's logo, but never as the page tint | Your no yellow rule | `server/color.ts` |
| | A reminder to follow up appears after 14 quiet days | A common, polite wait | `web/lib/tracking.ts` |
| | **Skipped:** hosting, a domain, email, crash reports, hosted sign-in | Each needs an account or money | |

## The next level: Stages A to D

| | What I picked | Why | To change it |
|---|---|---|---|
| ★ | The look: **Margin notes**, from three tries | See "Why Margin notes" below | Open the three files in `design/tries/` and tell me |
| ★ | **Don't promise co-op students a reply in 45 days** | Ontario's Act leaves out work done under a program a college or university approved. The official pages don't say how that affects the 45 days. See `docs/product/ONTARIO.md` | Ask the ministry or a lawyer before launch |
| ★ | Plan as if Workterm is a "job posting platform" | The Act's wording looks like it could cover us. That means a clear way to report a fake post, and a written policy | Same question, same people |
| | The Ontario check covers pay, AI and vacancy. Not Canadian experience | 0 of 145 Ontario posts asked for Canadian work experience, so the rule couldn't be tested | `docs/product/ONTARIO.md` |
| ★ | JobPilot is removed, and Workterm is the whole repo | You asked. Its Gmail reply reading and form filling went with it. The old tests for that code went too | `git checkout jobpilot-last` brings it all back |
| ★ | A job listed outside the places you picked says "You can't take this one" | 46 of 123 "You can apply" answers were for places like Edmonton, for a student who said Ontario | `listed` in `server/jobs.ts` |
| | The term and length from the job list count too, quoted as "Listed as Winter 2027" | Sam, free only in summer, was told "You can apply" to a winter job. One test said every quote must come from the post, so I changed that rule and made the test stricter | Same place |
| | Prettier ran first in Stage A, not last | Several agents were about to edit the same files | |
| | Work from different stages ran at the same time when it didn't overlap | You said to swarm it. Stage B's three tries and the Ontario study started during Stage A | |
| | Grades and security clearance always say "Check this" | Your setup doesn't ask for them, so the app can't know | Add a question to setup |
| | The post is kept when a job moves out of "Saved", and that first copy is never replaced | It's the wording you applied to | `server/routes/applications.ts` |
| | Your resume alone never says "You can't take this one". Only your own setup answers can | A resume can be old or misread | `server/eligible.ts` |
| | "5+ years of experience" says "check", not "can't" | Posts often ask for more than they need | Same file |
| | If you skip a setup question about term, length or place, the app stays quiet about it | Otherwise nearly every job would say "check" | Same file |
| | A post we couldn't read never says "You can apply" | We haven't seen what it asks for | `server/jobs.ts` |
| | Your right to work can change what a job says, but never the order of jobs | Your rule | Same file |
| | A job you take off your list is really deleted after an hour | So Undo can bring back its notes, post and timeline | Same file |
| | Undoing a stage within a minute also removes it from the timeline | A slip isn't part of your history | Same file |
| | The filter is called "Hide jobs I can’t take", not "Only jobs I can take" | It keeps the unsure ones, so the other name promised too much | `web/parts/Filters.tsx` |
| | Proof is a link or a person who said yes. No photo or file uploads | Uploads need storage, size limits and virus checks. A link does the job today | `server/proofs.ts` |
| | A proof link counts as broken only after "not found" twice, a day apart. A site that blocks apps never counts | One bad minute shouldn't embarrass you | `server/worker.ts` |
| | Broken proof is hidden from the public page | An employer shouldn't click a dead link | `server/routes/proofs.ts` |
| | Reports from "Report this job" don't store who sent them, and nothing is hidden automatically | Otherwise anyone could take down a real job | `server/routes/jobs.ts` |
| ★ | Privacy, terms and the report policy are drafts, and each page says so | They only claim what the code does. I'm not a lawyer | `web/app/{privacy,terms,reports}` |
| | An empty job list from an employer never closes its jobs | It's more often a broken list than a real one | `server/store.ts` |
| ★ | A post with no readable list of requirements says "check", not "You can apply" | Finding nothing against you isn't the same as reading that you fit | `server/eligible.ts` |
| ★ | Proof belongs to the words it was attached to, not to a line's number. Change the line and the proof hides until you say it still fits | The independent check found old proof showing under a new, unrelated line | `server/proofs.ts` |
| | One independent check covered Stages B, C and D together, not one for each | Your usage was running low | |
| | Setup asks nine short questions, all skippable. The plan hoped for two minutes, and nobody has timed it | Each one changes a real answer on a job | `web/parts/Setup.tsx` |
| | Your plan file still names a method for "What should I learn next" | It's your file, so I left it. `server/learn.ts` warns you to skip that part if you want to find it yourself | `prompts/workterm-plan.md` |

New packages in Stage A: Prettier, to format code. In Stage B: `@base-ui/react` (MIT), for menus that work with a keyboard, a screen reader and a phone. Nothing else.

### Why Margin notes

All three are in `design/tries/`, with pictures in `docs/images/tries/`. Run `npm install` in the main folder first so the font loads, then double click a file.

| Try | Best at | Worst at |
|---|---|---|
| **1. Margin notes** (picked) | Looks like nothing else. The resume page shows the ask, your line, your original words and the proof in one picture | Narrow job list. Needs a wide screen to shine |
| 2. Switchboard | Shows every match and every gap at once | Tangles on long posts. Feels busy |
| 3. Unfold | Quickest to read, and the best on a phone | Could pass for a tidy version of any job site |

You told me the last redesign looked the same as before, so I weighed "looks like its own thing" the most.

Borrowed from the others: from Unfold, the Yes and No questions right on the page, the company's color and the phone's bottom menu. From Switchboard, splitting one requirement into its parts.
