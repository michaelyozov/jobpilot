# JobPilot: from personal tool to real product

Copy this file to `prompts/10-product.md`. It covers the full software development life cycle, one phase at a time. Do only the phase you were asked for, then stop at its gate.

Where older prompts disagree, this file wins. These still apply: the truth, privacy and "user always submits" rules in `00-brief.md`, `03-algorithms.md`, `07-testing.md`, and the generic check in `04-look-and-feel.md`.

## What the owner decided

- **For:** anyone. A public product, starting with students looking for internships and co-ops in Canada.
- **Built as:** a website anyone can open, **plus real Swift apps** for Mac and iPhone.
- **Feel:** LinkedIn's familiar layout, but much cleaner, with Apple's level of care. In his words: "everything is so professionally made and integrates so seamlessly."
- **Must have:** always up to date, all the information about each job, resume matching for each job, search by competition, posting date, closing date, when he applied and how many he has sent.
- **His verdict on today's app:** bland, and it looks AI made. Take that seriously.

"10x better than LinkedIn" has to mean something. LinkedIn wins on people and size, and we won't match that. We win on one job: **a student goes from opening the site to a strong, honest application faster, with fewer dead listings, than anywhere else.** Measure that.

## What is true today (branch `rebuild`, commit `9586b3c`)

Checked by running it with 275 real Ontario Summer 2027 jobs.

| Found | Why it matters |
|---|---|
| The code underneath is good. Bugs 1 to 9 pass their tests | Keep it. This is not a restart |
| There are no filters and no sorting at all | He can't ask the question he cares about |
| Search reads only title, company and place. "Python" finds 0 jobs, though the test descriptions all contained it | Search feels broken |
| It looks for jobs once a day, and only while the app is open | Not "constantly updated" |
| A job that disappears from its source stays in the list | Dead listings. Confirmed by test |
| 42% of the job pane was empty, with the description hidden behind a small link | Looks unfinished |
| The description is one plain block of text. Pay, documents needed and requirements aren't pulled out | "Show all job information" |
| One strong yellow for everything, one text size for most things, gray boxes, and many letter tiles | The bland, generated look |
| 118 of the 275 are on Workday, which needs pasting by hand | Still the biggest time cost |
| One of 114 tests failed once, then passed on a second run | A flaky test. Find it by running the suite 10 times |

## Things that can sink this. Settle them in phase 1

1. **AI costs.** The current app uses his own Claude login through Claude Code. A public product must use the Claude API with its own key, paid per use. Check Anthropic's current terms and prices.
2. **Permission to use the job lists.** The SimplifyJobs repo has **no license file.** Fine to read for yourself, but not safe to build a public product on without written permission. coawp is CC BY 4.0, so it can be used with a visible credit. vanshb03 is MIT, but some entries may come from other places. Best long term: read employers' own public job feeds.
3. **People's resumes.** Storing them brings real duties. In Canada, look at PIPEDA. Collect the least possible, ask clearly, let people download and delete everything, and have a plan for a leak.
4. **The name.** Several products already use JobPilot, including Chrome extensions and a desktop app, and JobCopilot is close too. Pick a new name before buying a domain.
5. **Applicant counts.** No source we use has them, and LinkedIn's can't be scraped. See "Competition" below.
6. **Time.** Summer 2027 jobs are closing now. The current app stays usable the whole way through.

You are not a lawyer. Flag legal questions for a real one and say when a claim needs checking.

---

# Phase 0: fix the app he uses this week

On the `rebuild` branch. Small commits, a failing test first.

1. Filters and sorting: newest, closing soon, best match, place, term length, work type, match level. Remember the last choice.
2. Search everything, including descriptions. SQLite FTS5 works in his Node version.
3. Look for jobs every hour while open. Mark a job closed only after it is missing from two complete, successful scans of its source.
4. Open the description by default, with headings and lists kept.
5. Rate jobs again when the resume changes, best ones first.
6. Applied: sort and filter by date, company and stage, with counts per week.
7. Find and fix the flaky test.

**Gate:** he uses it for a real application. Then leave this app alone except for bugs.

---

# Phase 1: requirements

Write `docs/product/REQUIREMENTS.md`, four pages at most.

- **Who it's for,** starting narrow. A second year at a Canadian university is a user. "Job seekers" isn't.
- **Main jobs to be done,** as short stories with Given, When, Then checks.
- **Must, should, could, won't.** Be harsh. The first release is: find, understand, match, make a resume, track.
- **Numbers:** time to first useful list, time from opening a job to a finished resume, share of dead listings, share of AI claims a user had to correct.
- **Competitors:** use LinkedIn, Indeed, Simplify, Huntr and Teal as a normal user would, by hand. What is each best and worst at?
- **Risks:** the six above, each with an answer.
- **Costs:** a small table for 10, 100 and 1,000 users: hosting, database, email, AI. Use real current prices and show the math. Set a hard monthly limit.
- **Interview kit:** 6 questions for him to ask 5 real students. Ask what they did last time they applied, never "would you use this?"

Ask him, all at once: monthly budget, who else has access, whether the code stays public, name ideas, and whether the website or the Swift app should come first. Recommend the website first, because a student on Windows can use it, and because the Swift app needs the same server anyway.

**Gate:** he approves the scope, the budget and the name.

---

# Phase 2: design

## 2A. System design

One engine, several front doors. This is what makes it feel seamless: **every app talks to the same API and shows the same data.**

```
Website (Next.js) ----\
Mac app (SwiftUI) -----+--> API (Hono, typed) --> Postgres <-- Worker (always on)
iPhone app (SwiftUI) -/            |                  ^            |
                                   +--> Claude API <--+------------+
                                                                   +--> employer job feeds
```

| Part | Recommended | Why | Not this |
|---|---|---|---|
| Website | Next.js 16, React 19, TypeScript | Fast pages, and job pages Google can find | A new language |
| Styling | Tailwind 4, with Base UI or shadcn/ui as **unstyled bones** | Accessible behavior without building it by hand | Default shadcn looks. That is the AI look |
| Data on screen | TanStack Query, Table and Virtual | Instant updates, filters, thousands of rows | |
| Motion | Motion | Smooth and interruptible | Animating everything |
| API | Hono with Zod and OpenAPI | One description of the API that both TypeScript and Swift are generated from | Hand written clients that drift apart |
| Database | Postgres on Supabase, with its sign-in and file storage, and Drizzle | Row level security, backups, search built in | A separate search server |
| Background work | A Node worker with pg-boss | Runs around the clock, retries, no extra service | Free tier timers that run once a day |
| AI | Claude API: Haiku for reading jobs, Sonnet for writing resumes | Read each job **once for everyone** | One AI call per user per job |
| PDF | Playwright in the worker | Already works | |
| Swift apps | SwiftUI, Swift Concurrency, SwiftData for offline, Swift OpenAPI Generator | Native controls, and a client that can't drift from the API | Wrapping the website and calling it native |
| Watching it | Sentry, plus simple privacy friendly analytics | Know it broke before users say so | |

Compare each with at least one alternative, check current versions, prices and limits, and record the decision. Put the database in Canada if the provider offers it.

**A note on complexity.** He asked for complicated codebases to make it seamless. Seamless comes from the opposite: one source of truth, few parts, and shared types. Use advanced tools where they do real work, and explain it to him that way. Do not add Kubernetes, microservices, Kafka, GraphQL, Redis or a vector database.

**Reuse** the tested logic in `src/core`, `src/resume`, `src/sources` and `src/logos` as a shared package. The local queue, SQLite store and Claude Code calls get replaced.

Also design:
- **Data model:** companies, jobs, postings, job facts, changes over time, users, profiles, resumes, applications, saved searches. Every user table is locked to its owner by the database, with tests that try to read someone else's.
- **Freshness:** check each source as often as it allows, using "has this changed?" requests. Record when each job was first seen, last seen and closed, and show "Checked 12 minutes ago". Obey robots rules and identify ourselves honestly.
- **Job facts:** pay, term, length, place, work type, deadline, degree and year, required and nice to have skills, documents to submit, duties, how to apply. Each keeps the sentence it came from. If it isn't there, say "Not stated". Never guess pay or a deadline.
- **Abuse and cost:** limits per person, a daily spending stop, a cache, file checks, and treating job posts and resumes as data that can't give instructions.
- **Filling in forms:** a website can't do this for people. Leave it out of release 1. Later it could be a browser extension that fills and never submits.
- **Failure table:** what people see when Claude, a job source, email or the database is down.

## 2B. Matching and competition

**Resume match** is a table and not a number. For every requirement in the job: **you have it** (with the exact resume line), **partly**, or **not shown**. Then one button: make a resume for this job. Show what improved, using only true lines. If something is missing, ask "Do you have this?" and let the user add it in their own words. Follow sections 3 to 6 of `03-algorithms.md`.

**Competition** is an honest guess, labeled as one: lower, typical or higher, with the reasons shown. Use only things we can know: how long it has been open, how well known the employer is, how many lists carry it, remote or not, big city or not, and how specific the requirements are. Let people type in a count they saw elsewhere. Later, check it against what really happened. If it doesn't predict anything, remove it.

## 2C. Look and feel

**Why it looks AI made now:** nobody made choices. So make choices, in this order:

1. **Study.** Save 15 to 20 screenshots of excellent work: LinkedIn Jobs, Apple's website, Apple Mail and Music, Linear, Airbnb's search, Stripe. For each, one sentence on what it does well: spacing, type, density, motion, wording. Learn the reasons. Never copy anyone's logo, icons, colors or text.
2. **Write the point of view** in five sentences. What should a stressed student feel?
3. **Three real directions** as clickable pages with 30 real jobs. All use the familiar layout he picked: search and filters across the top, job cards on the left, full details on the right. They differ in type, color, density and character.
4. **Pick with him,** then change it based on his notes at least twice. Ask what bugs him and point at things. Don't ask him to describe a style.
5. **Then the system:** type sizes, spacing, color, corners, shadows, icons, motion, and every state of every component, in one gallery page. No screen may use a value outside it.

**Rules**
- Type does most of the work. A clear jump between sizes, with two weights at most on a screen.
- Mostly neutral color, one accent that isn't LinkedIn blue or the current yellow, and company logos for life.
- Real logos everywhere we can. The fallback should look designed, and quieter than today's bright tiles.
- No large empty areas, and no walls of text. Every screen has one clear thing to do.
- Feedback in under 100 ms. Save in the background, with undo.
- Every icon from one set, aligned by eye as well as by numbers.
- Test with ugly data: long names, no logo, no pay, 0 jobs, 5,000 jobs.
- The website and Swift apps share the character, words, colors and order of things. **They don't share controls.** Swift uses Apple's real ones and follows the Human Interface Guidelines.

**The squint test.** Put our screen beside LinkedIn Jobs and Apple Mail at the same size. Blur them. Is it as clear what matters most? Then list ten differences in quality and fix them. Repeat until he can't find any.

## 2D. Screens

- **Home:** what needs you today, new strong matches, closing soon, applications per week. A few useful things, not a wall of charts.
- **Jobs:** search, filters, saved searches with alerts, cards, full details, match table.
- **Applications:** a board and a table. Sort by date applied, company, stage and last reply.
- **Resume:** your facts, versions for each job, live preview.
- **Settings:** account, notifications, download my data, delete my account.
- **Front page** for visitors: shows the real product, with real jobs to browse before signing up.

**Gate:** he approves the clickable design and the one page system diagram. Nothing gets built before this.

---

# Phase 3: build

Work in slices. Each one goes from the database to the screen, is deployed to a private test site, and gets used by him before the next starts.

| Slice | He can |
|---|---|
| 1. Skeleton | Open a real web address, sign in, and see real jobs. Automatic checks and deploys work |
| 2. Jobs | Search, filter, sort and read everything about a job. Always fresh |
| 3. Match | Add a resume, confirm the facts, and see the match table |
| 4. Resume | Make, edit and download an honest resume. Then a cover letter |
| 5. Applications | Track, sort by date, and get reminders |
| 6. Home and alerts | See what matters today and get one useful email |
| 7. Mac app in Swift | Do slices 2 to 5 in a native app |
| 8. iPhone app in Swift | Browse, save, track, and get notified |

**Swift slices:** needs a Mac with the current Xcode. Use one SwiftUI project for both, with shared models and separate layouts. Use Apple's sidebar, split view, toolbar, search, menus, shortcuts, share sheet, notifications and dark mode before building anything custom. Connect Claude Code to Xcode through its MCP bridge, so it can build, see previews and fix what it sees. Sign in with Apple, keys in Keychain, works offline for reading. Test with VoiceOver and larger text. The App Store and notarization need a paid Apple Developer membership, so ask before starting slice 7.

**Agents:** follow the lead rules in `05-build.md`. At most four at once, never sharing a file, and one always writing tests from the requirements. The lead owns the API description, the database and the design system.

**Gate for each slice:** on the test site, tested, looked at on a laptop and a phone, and he has used it.

---

# Phase 4: test

Follow `07-testing.md`, and add:

- **Privacy:** user A can never see anything of user B's, tested on every endpoint and file.
- **Whole journey** in a real browser: sign up, resume, match, tailor, track, delete account, and check that the data is really gone.
- **API agreement:** the website and Swift apps are tested against the same API description.
- **Load:** 200 people browsing while the worker updates jobs.
- **Accessibility:** WCAG 2.2 AA, keyboard, screen reader, zoom.
- **Speed:** the largest content shows within 2.5 seconds on a normal phone connection.
- **AI quality:** the false claim set, a job facts set checked by hand, and attempts to trick it from inside a job post or resume.
- **Security:** go through the OWASP Top 10, scan dependencies, and look for secrets in the repo's history.
- **Five students,** one at a time. Give them a task, stay quiet, and write down where they stop. Fix the top problems, then test with new people.

**Gate:** no open "stop" problems, and four of five students finish without help.

---

# Phase 5: launch

1. Separate test and live versions, with database backups that have been restored once for real.
2. A privacy policy and terms in plain words, reviewed by a person who knows the law. Credits for job sources.
3. Spending alerts, error alerts, and a status page.
4. Launch to 10 people, then 50, then open it. Keep a switch to turn off AI features without taking the site down.
5. A one page guide for when something breaks: how to see it, stop it, and undo it.

**Gate:** he says go.

---

# Phase 6: keep it good

- Every week: broken sources, dead listings, costs, errors, and what people asked for.
- Fix one small annoyance each week, however minor. That is where polish comes from.
- Update dependencies monthly. Test the backup every three months.
- Remove features nobody uses.

---

# How to work in every phase

- Start by reading `docs/PROGRESS.md`. End by updating it.
- Show him things he can click. Keep written updates short and plain.
- Never say something works without showing the real output or a screenshot you looked at.
- Never create paid accounts, buy anything, or enter his passwords or keys. Tell him exactly what to click, and keep keys out of the repo.
- After each slice, add a page to `docs/learn/` with a diagram with arrows, so he can explain it in an interview.
- If he says it looks wrong, he's right. Ask what bugs him, show a fix, and repeat.
