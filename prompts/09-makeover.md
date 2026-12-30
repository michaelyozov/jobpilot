# Makeover: simple, good looking, with company logos

Copy this file to `prompts/09-makeover.md` first, so it stays with the project. Then read `prompts/00-brief.md`, `prompts/04-look-and-feel.md` and `prompts/07-testing.md`. This replaces step 3 and moves the interface work ahead of the rest of the rebuild. Where this file disagrees with the others, this file wins.

**The owner's words:** it looks bland, he doesn't like it at all, he wants it to look like a real app, he wants a logo for each company, and he wants it super simple and very easy to use.

Keep the backend and its rules. Work on the `rebuild` branch. He is applying to jobs with this app right now, so `npm start` must keep working after every commit.

## Annoyances to fix

Found by using the version at `bdbf696` with 151 real Toronto postings in a 1280x800 window. Confirm each one on the current code first.

| # | What happens | Fix |
|---|---|---|
| 1 | **Skipping a job throws you back to the top.** Skipping number 16 opened number 1, not number 17 | Open the next one. Keep the list where it was |
| 2 | **There is no undo** for Skip or "I applied" | Undo in a small message, and `U` |
| 3 | **Unsaved profile edits disappear** if you switch tabs. No warning | Save as he types, and show "Saved" |
| 4 | **102 of 151 jobs need a description pasted by hand,** in four steps each | One guided flow that goes straight to the next one |
| 5 | The jobs page shows 156 buttons and links and about 2,300 words at once | Show less. Draw only the rows on screen |
| 6 | Every job has up to six equal buttons | One main button that says the next step. The rest go in a menu |
| 7 | Six tabs, and four of them are settings | Three places. See below |
| 8 | The profile is 30 boxes over 3.6 screens | A readable page where you click a line to edit it |
| 9 | Search settings asks for 13 things over 2 screens before the first job appears | Three questions, then jobs. The rest is optional |
| 10 | No pictures anywhere. Every job looks the same | Company logos |
| 11 | The keyboard does nothing in the job list | Arrow keys and a few single keys, shown on the buttons |
| 12 | Errors are written for programmers, such as "boards: HTTP 404 from boards-api.greenhouse.io" | Say which company, and what to do |
| 13 | Applications is a list of closed boxes. You open each one to do anything | A board you can drag, with logos |
| 14 | An estimated score and a real score look almost the same | Say "Good match" in words, and mark a guess clearly |

Then use the current app yourself for the whole path, from opening it to marking a job as applied, and add what you find.

## Make it simple

A tired student should understand it with no explanation.

**Three places, that's all:**
1. **Jobs:** find and decide
2. **Applied:** what he sent and what needs him
3. **Me:** his resume, what he is looking for, saved answers and email

**One clear next step per job.** The main button changes as the job moves along: Add description, Make my resume, Check my resume, Open application, I applied. He never has to wonder what comes next.

**Rules:**
- One main action on each screen.
- Show the few things that decide it: logo, title, company, place, term length, when it closes if known, how good a match, and why. Everything else is one click away.
- Good defaults instead of settings. Ask only what the app can't work out.
- Plain words. "Good match" and not "Score 87". No "tailoring", "screening" or "pipeline" in the interface.
- Nothing he does is lost, and nearly everything can be undone. Ask for confirmation only when it can't.
- Simple must not mean hiding the truth. The reminder to read changed lines, the credit for coawp.com, and "left for you" questions all stay visible.

**Simple test:** for each task, count clicks and boxes before and after.

| Task | Target |
|---|---|
| Open the app and skip or keep 10 jobs | 10 key presses, no scrolling |
| Workday job to saved description | 2 clicks in the app, plus the copy |
| Good job to finished resume | 1 click, then reading it |
| Resume file to first list of jobs | Under 5 minutes, 3 questions |

## Company logos

A wrong logo is worse than no logo.

1. **Find the company's website.** If the posting is on the company's own site (`careers.ibm.com`), use that domain. Greenhouse, Lever, Ashby and Workday links don't give the website, and Simplify's `company_url` only points to Simplify. For those, keep a small checked list in the repo, `src/logos/companies.json`, from company name to website. Fill it for the companies in his current matches, most common first. Never guess a domain from the name alone.
2. **Get the picture** from that website: its touch icon or large icon, at least 64 px. The backend downloads it once and keeps it in `data/logos/`. Use the existing polite HTTP client with its address checks, a small size limit and a timeout. Try again after 30 days.
3. **If there isn't one,** draw a neat tile with the company's first letter in a color picked from its name, always the same one. It should look intentional, because many small companies will have it.
4. **Optional:** a logo service for better coverage. Clearbit's is gone. Brandfetch and Logo.dev have free tiers that need an account. Read their current rules on saving and crediting images before using either, make it a setting that is off by default, and tell him it would share which companies he looks at.

Safety: check the file's real type, not its name. Turn icons into PNG or WebP before saving, and don't show downloaded SVG files directly, because they can contain scripts. Serve logos from the local server so the content security policy stays strict. The image route needs a safe answer for the `x-token` check, because `<img>` can't send headers. Fixed size boxes, so the page never jumps. Both light and dark logos need to be readable in both themes.

Use logos only to show which company a job is from. Tests: a wrong domain, a missing icon, a huge file, a web page pretending to be an image, and two companies with similar names. Report how many of his current matches get a real logo.

## Make it look like a real app

Follow the craft rules and the generic check in `prompts/04-look-and-feel.md`. On top of that:

- Company logos bring the color, so keep the app itself calm and give it one strong accent.
- Give it a real frame: a slim sidebar with the three places, a list, and the open job. It shouldn't look like a web page with tabs across the top.
- Each job row is easy to scan at a glance. The open job has a proper header with a large logo.
- Changes move smoothly: a skipped job slides away and the next takes its place, in under 200 ms.
- Design the empty, loading and error screens too.
- Light and dark mode.

## How to do it

**Part 1, now.** Build three clickable mockups of the Jobs, Applied and Me screens, using about 30 real public postings with real logos and an invented student. Make them truly different, and make all of them simple. Put them in `design/mockups/index.html`. Take screenshots, open them, and fix what looks wrong before showing him. Open the page in his browser, recommend one in two sentences, and **stop until he picks.**

**Part 2, after he picks.** One commit each, checks passing every time:
1. Annoyances 1 to 3, because they waste his time today
2. Colors, type, app frame and shared pieces
3. Logos
4. Jobs, with the one next step button and the guided description flow
5. Applied
6. Me, and first run
7. End to end tests for the simple test tasks, plus accessibility checks

Add no feature that isn't here. The desktop app, new ranking and resume editor come later in the plan.

**Show him:** before and after screenshots, the click counts, how many logos were found, and what you didn't test. Then ask him to use it for one real application and tell you where he got stuck.
