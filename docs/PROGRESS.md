# Progress

## Small employers: built (1 January 2027)

| Item | Result |
|---|---|
| Employers read directly | Up from 24 to about 290. Most use BambooHR, which Workterm now reads as a whole |
| Finding more | A listed job's link leads to the employer's whole job page |
| Adding one | Settings, Job sources. Paste a link |
| Filter | Less known companies, which hides the big names |
| Fixed on the way | "Slow down" and "not found" from an employer's page were treated as any other error, so the page was asked again too soon. And the last student job on a small page never closed |

**Not tried:** the real pages, except three that were opened to check their format. Company names in `server/employers.ts` were matched by a script and may need a fix here and there. SmartRecruiters is left out, because its robots.txt says no to apps.

Where the addresses came from: job links seen in public lists. Only the employer's name and address were kept. No jobs were copied from lists without a license.

## Quick start: done (30 December 2026)

Fixed: bugs 1, 2, 3, 5, 6, 7 and 10 from `prompts/00-brief.md`. Added: the coawp.com list, work term length, and a reminder to read each changed line.

Live counts for Summer 2027 internships, 30 December 2026:

| Search | Before | After |
|---|---|---|
| Ontario | 4 | 324 |
| GTA | 0 | 290 |
| Ontario, up to 4 months | not possible | 275 |

These include jobs whose term, length or exact place isn't stated. They are kept on purpose. A few may be the same job listed twice.

## Makeover: done (30 December 2026)

The app is now Inbox: Jobs, Applied, Me and a short first run. All 14 annoyances in `prompts/09-makeover.md` are handled. Bugs 4, 8, 9 and 11, and very short resumes, are fixed too. No known-bug test is marked `todo` any more.

| Task | Result |
|---|---|
| Go through 10 jobs | 10 key presses, no scrolling |
| Save a description from a page only people can open | 2 clicks and the copy |
| Good job to finished resume | 1 click |
| Resume file to first list | 3 questions. In one live run, jobs showed 7 seconds after the file was chosen |
| Logos on real postings | 62 of 106 companies, covering 216 of 324 jobs |

A live run with an invented resume found 324 Ontario jobs with no errors. It also showed four problems the tests had missed: the list moved while new jobs arrived, logos and guesses started late, guesses waited behind ratings, and weak matches sat at the top when they closed soon. All four are fixed and tested.

## Phase 0 of the product plan: built, waiting for the owner (30 December 2026)

| Item | Result |
|---|---|
| Filters and sorting | Newest, closing soon and best match. Place, length, work type and match. Remembered after a restart |
| Search | Reads descriptions too. On 269 real jobs, "python" finds 49. It finds only descriptions JobPilot has |
| Freshness | Looks every hour while open. A job closes after two complete looks without it |
| Description | Open by default, with headings and lists. 91 of 118 real posts had headings to show |
| Rating again | Two to three minutes after the last resume edit, best jobs first |
| Applied | Board or list, sorted and filtered by date, company and stage, with counts per week |
| Flaky test | See below |

**The flaky test:** found on the tenth of ten full runs: "task 2", because the job list could jump back. A refresh that landed just after a scroll used the old scroll position. It is fixed, with a test that forces the timing. A second race, on the Applied board, was found by reading the code and fixed the same way. Nobody recorded which test failed the first time, so it was probably the first of these, not certainly.

Checked with the real lists and pages, an invented resume and a pretend model.

## The product, Workterm: in progress (30 December 2026)

New work lives in the main folder. Everything is on one branch, `main`. The app you use now is untouched, apart from one bug fix (the list that jumped).

**Open it:** run `npm install` once in the main folder and once in the main folder. Then run `npm start` in the main folder. It opens at http://localhost:4400.

| Step | State |
|---|---|
| Phase 1, requirements | Done. `docs/product/REQUIREMENTS.md`. Your approval is still needed |
| Phase 2, design | Done. Three looks in `design/index.html`, Daylight picked. Your approval is still needed |
| Slice 1, skeleton | Works on this Mac. No real web address, because that needs an account |
| Slice 5, applications | Works. Save, mark as applied, stages, next steps, notes, list or board, sorting, reminders on the page |
| Slice 4, resume | Works. One page resume and a cover letter from confirmed facts, with an editor, a preview and a PDF |
| Slice 3, match | Works. Upload or paste a resume, check it, see your own line next to each requirement, add what you left out |
| Slice 2, jobs | Works. 427 open student jobs from coawp.com and 24 employers |

**Not finished or not tested in the product**

- No real web address, password reset or email check. Each needs an account.
- Reminders show on the Applications page only. No emails.
- The paid Claude API route is written and tested with a pretend reply. It has never made a real call, because that needs a key.
- Some employers' sites (39 posts when I looked) only let people read them, so those jobs have no facts or match.
- Rules read the facts, and they miss odd wording. "Not stated" can mean "Workterm didn't spot it".
- Not tried: Safari, Firefox, a real screen reader, a real PDF or Word resume with a messy layout, or a real person.

What I chose for you is in `docs/DECISIONS-FOR-MICHAEL.md`.

## Not done

- Work type is stated in fewer than half of the posts. The rest are under "Not stated".
- Undo is forgotten when the app restarts.
- The "found by reading" list in the brief hasn't been confirmed item by item.
- Ratings run one at a time, so a first scan with 150 readable jobs takes a while. Jobs can be used meanwhile.

## Not tested

- Filling a real application form, and real Gmail.
- A real screen reader. Only automatic accessibility checks were run.
- Safari and Firefox.
- The owner's own data. Upgrading was tested with an invented database made by the original version.
- CI, because nothing has been pushed.

## Next

The gate for phase 0: the owner uses it for one real application and says where he got stuck. After that, only bugs get fixed here, and phase 1 of `prompts/10-product.md` starts when he asks for it.

## The next level: in progress (31 December 2026)

Branch `next-level`, not pushed. The plan is `prompts/workterm-plan.md`. Stages A to D are being done in one run, and E is skipped.

| Piece | State |
|---|---|
| A: tests for a false "You have it" | Added, and seen failing: 6 of 7 |
| A: the fix, and the rules for "Can I take this job?" | Done |
| A: 150 labeled lines and separate tests | Added. Today's "You have it" is right 18 of 47 times on them. They were picked to be hard |
| A: setup questions, verdict line, filter, kept posts, post history | Built, engine tested. Not looked at in a browser yet |
| B: three clickable tries | Done. Margin notes picked. Not built into the app yet |
| C: Ontario study | Done, `docs/product/ONTARIO.md` |
| C: everything else | Not started |
| D: preparation | Not started |

**JobPilot is gone (31 December 2026).** Workterm is now the whole repo, not a folder inside it. The code it shared is in `src/`. The last version with JobPilot in it is tagged `jobpilot-last` on this Mac. Its data was moved, unopened, to `~/jobpilot-data`. Anything above this line that mentions `product/` or JobPilot is history.

**Where things stand (31 December 2026, night):**

| Piece | State |
|---|---|
| Stage A | Done and checked independently |
| Stage B | Done |
| Stage C | Done, except `learnNext()`, which Michael is writing. The app says "Coming soon" |
| Stage D | Prepared: report button, draft privacy, terms and report pages, `docs/HOSTING.md`. Nothing deployed |
| Stage E | Skipped on purpose |
| Independent check of B, C and D | Done: "pass with problems". The ones that lose work or leak something are fixed, and not checked a second time by someone separate |
| Tests | 520 pass in one full run. 7 more in `npm run learn` fail on purpose until `learnNext()` is written |

Known and left: nine setup questions with nobody timing them, a mostly empty Today page on a laptop, and a long form at `/resume`. "You can apply" was read by hand again on 1 January 2027 for four other invented students: 18 posts not checked before, none clearly wrong, 2 judgement calls. One person read them, so it is a small sample.

108 posts can't be read because their sites (mostly Workday) refuse apps or ask for a human. Workterm leaves those alone and links to the post.
