# Progress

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

## Not done

- Jobs aren't rated again after the resume changes.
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

The owner uses it for one real application and says where he got stuck. Then the plan in `prompts/START-HERE.md`.
