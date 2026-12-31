# Decisions for Michael

You were away, so I picked. Each one says what it would take to change it. The ones marked **★** are the ones I'd look at first.

## Phase 1

| | What I picked | Why | To change it |
|---|---|---|---|
| ★ | Working name **Workterm** | It is what Canadian students already call it. `workterm.ca` was free on 30 December 2026. `workterm.com` is taken. No trademark check was done | One line in `product/web/lib/brand.ts` |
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
| ★ | The **Daylight** design | Best balance of density and reading room. Timetable is faster, Evening is calmer | One word in `product/web/lib/brand.ts`, or try them in Settings |
| ★ | **No match score out of 100.** It says "4 of 6" and shows each line | A single number hides why. Your plan asked for a table and not a number | Say if you miss it |
| | Plain CSS with named values, not Tailwind and a component kit | Three switchable designs are simpler this way, and it can't look like a kit | A day's work to change |
| | Real Postgres inside Node (PGlite), saved in `product/.data` | Free, no install, no account, and the same SQL works on hosted Postgres | See `docs/product/DESIGN.md` |
| | My own email and password sign-in for now | Supabase needs an account | Replace before launch: it can't reset passwords or check emails |
| | A small task table, not pg-boss | PGlite allows one connection | Swap when hosted |
| | Job facts and matching use rules, not AI | Free, instant, and can't invent. They miss odd wording | Add Haiku reading later, about $2 a month for everyone |
| ★ | The product doesn't use the SimplifyJobs list | It has no license. The product has fewer jobs than your current app because of this | Ask them for written permission |
| | **Skipped:** two rounds of changes with you, and the side by side test against LinkedIn | Both need your eyes | Tell me what bugs you |

## Phase 3, slices 1 to 5

| | What I picked | Why | To change it |
|---|---|---|---|
| ★ | Your Claude login writes the resumes for now, with Sonnet 5.6 | $0, and only for your own testing. **Anthropic doesn't allow a public site to run on it** | Set `WORKTERM_AI=api` once you have a key |
| ★ | Daily limits: 10 resumes, 10 letters and 5 uploads each, 200 AI requests for everyone together | Stops surprises. A failed try isn't counted | `product/server/config.ts` |
| ★ | You may type anything into your own resume, but the page warns when a line goes past your confirmed facts | It's your resume. The AI may not do this, only you | Say if it should block instead |
| | A letter sentence that can't be backed up is removed. A resume line is replaced with your own words | Shorter is better than invented | |
| | Jobs come from coawp.com, with credit, and 24 employers' own feeds | Clear permission | Add employers in `product/server/config.ts` |
| | The vanshb03 list isn't used either | Its entries may be copied from elsewhere. Not checked | Ask its owner |
| | A job closes after two complete checks miss it | One bad download can't empty the list | |
| | On the paid API, a request Claude refuses for safety is passed to a backup Claude model | Fewer dead ends. The backup's own price applies | Remove `fallbacks` in `product/server/model.ts` |
| | Yellow can appear in a company's logo, but never as the page tint | Your no yellow rule | `product/server/color.ts` |
| | A reminder to follow up appears after 14 quiet days | A common, polite wait | `product/web/lib/tracking.ts` |
| | **Skipped:** hosting, a domain, email, crash reports, hosted sign-in | Each needs an account or money | |
