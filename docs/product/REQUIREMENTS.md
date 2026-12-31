# Workterm: requirements

Working name. Choices made while the owner was away are in `docs/DECISIONS-FOR-MICHAEL.md`. Prices were read on 30 December 2026.

## Who it is for

**Priya, invented: a second year at a Canadian university** looking for a first internship or co-op term for Summer 2027. Priya has one short resume, two class projects and a part-time job, and applies between classes, on a laptop, often on Windows.

Not yet: new graduates, people changing careers, employers, or jobs outside Canada.

**The one thing we must be best at:** going from opening the site to a strong, honest application faster, with fewer dead listings, than anywhere else.

## Main jobs to be done

| # | Story | Check |
|---|---|---|
| 1 | Find jobs I can take | **Given** I haven't signed up, **when** I open Jobs and choose Ontario and 4 months, **then** I see matching open jobs. Jobs that don't state a length are kept and marked, not hidden |
| 2 | Trust that it is open | **Given** a job left its source, **when** two complete checks in a row miss it, **then** it is marked closed. Every job says when it was last checked |
| 3 | Understand it quickly | **Given** a job page, **when** I read the facts, **then** pay, term, length, place, deadline and documents each show the sentence they came from, or "Not stated" |
| 4 | Know if I fit | **Given** I confirmed my resume, **when** I open a job, **then** every requirement says have it (with my own line), partly, or not shown |
| 5 | Make a resume | **Given** a job I like, **when** I press one button, **then** I get a one page PDF where every line traces back to something I wrote |
| 6 | Add what I left out | **Given** a requirement is not shown, **when** I say I have it and describe it in my words, **then** it joins my facts and the table updates |
| 7 | Keep track | **Given** I applied, **when** I open Applications, **then** I see the date, stage and next step, sorted how I like |
| 8 | Leave | **Given** I have an account, **when** I delete it, **then** everything about me is gone |

## Scope of the first release

| | |
|---|---|
| **Must** | Browse without an account. Search, filter, sort. Job facts with their source. Freshness. Match table. Honest resume as a PDF. Application tracking. Download and delete my data |
| **Should** | Cover letter. Competition guess. Reminders. Saved searches |
| **Could** | Email alerts. Phone layout as good as the laptop one. Mac and iPhone apps |
| **Won't** | Fill in or send applications. Read LinkedIn, Indeed or Glassdoor. Show applicant counts we don't have. Message recruiters. Rate people with one number |

## Numbers we will watch

| Number | Goal | How it is measured |
|---|---|---|
| First visit to a useful list | under 30 seconds | Page open to first job opened |
| Opening a job to a finished resume | under 3 minutes | Job opened to PDF downloaded |
| Dead listings | under 2 in 100 | 50 random open jobs checked by hand each week |
| AI lines a person had to correct | under 1 in 20 | Lines edited or restored, out of lines written |

These are goals, not results. Nobody has used it yet.

## Competitors

From their public pages and reviews only. **Nobody has used them side by side yet, so test this by hand before relying on it.**

| | Best at | Weakest for this student |
|---|---|---|
| LinkedIn | Size, people, company pages | Listings from everywhere, hard to filter by term and length |
| Indeed | Number of jobs | Same, plus repeats |
| Simplify | Filling in forms. Free tracking | Its own site calls out light organizing. Paid price isn't public |
| Huntr | Tracking like a sales board | Reported free limit of 100 jobs, about US$40 a month for Pro |
| Teal | Resume editing next to a tracker | Reported US$29 a month for the full version |

None of them centres on Canadian co-op terms, or shows which resume line answers which requirement. That is the opening, and it still needs checking.

## Risks

| Risk | Answer |
|---|---|
| **AI costs and terms** | Anthropic says products must use an API key, and may not run on a personal Claude login. The login is for local testing only. One setting switches to the API. Limits per person and a daily stop are built in |
| **Permission for job lists** | SimplifyJobs has no license, so the product doesn't use it. coawp.com (CC BY 4.0) is used with a visible credit. Employers' own public feeds come next |
| **People's resumes** | PIPEDA applies to small companies too: report leaks that could cause real harm, and keep a record of every leak. Collect little, let people download and delete it, keep it in Canada if possible. **A lawyer must check this** |
| **The name** | JobPilot is taken many times over. Working name: Workterm. `workterm.ca` was free on 30 December 2026, `workterm.com` is not. **Needs a trademark check** |
| **Applicant counts** | We don't have them and won't pretend to. We show a labeled guess with its reasons |
| **Time** | The current app stays as it is for Summer 2027. The product lives in its own folder |

## Costs per month, in US dollars

What one active student costs in AI (Sonnet 5.6: $2 per million tokens in, $10 out). The token counts are estimates to be replaced by real ones:

| | Tokens in / out | Math | Cost |
|---|---|---|---|
| Read a resume, once | 3,000 / 2,500 | 0.006 + 0.025 | $0.03 |
| 10 tailored resumes, half needing a second try | 8,000 / 2,500 each | 15 × (0.016 + 0.025) | $0.62 |
| 5 cover letters | 6,000 / 700 each | 5 × (0.012 + 0.007) | $0.10 |
| **Total** | | | **$0.75** |

Finding requirements and matching them is done by rules, so it costs nothing per student. If rules prove too weak, reading 2,000 new posts a month with Haiku 5.5 ($0.10 in, $0.50 out) costs 2,000 × (3,000 × 0.0000001 + 1,000 × 0.0000005) = **$1.60 for everyone together**.

| | 10 students | 100 | 1,000 |
|---|---|---|---|
| Website, 1 GB (Fly.io) | $7 | $7 | $13 (two) |
| Engine and PDFs, 2 GB (Fly.io) | $13 | $13 | $27 (two) |
| Database in Canada (Supabase) | $0 | $25 | $30 (next size up) |
| Email (Resend) | $0 | $0 | $20 |
| AI for students | $8 | $75 | $750 |
| AI for reading posts, if needed | $2 | $2 | $2 |
| **Total** | **$30** | **$122** | **$842** |

- Supabase's free plan pauses after a quiet week and has no backups to rely on, so it is for testing only.
- Resend's free plan stops at 100 emails a day. Past about 100 weekly emails, pay $20.
- AI is almost the whole bill at 1,000. That is where a paid plan or a tighter limit has to come in.

**Hard limit until the owner decides: $0.** Suggested limit for a first test with 10 students: **$40 a month, with AI stopping at $1 a day.**

## Interview kit

For five students who applied somewhere in the last month. Ask, then stay quiet. Never ask "would you use this?"

1. Tell me about the last job you applied to. Start from how you found it.
2. What did you do between finding it and pressing submit? How long did each part take?
3. Which jobs did you open and then not apply to? What stopped you?
4. When did you last change your resume for one job? What did you change, and how did you decide?
5. How do you know what you have applied to and what is coming up? Can you show me?
6. When did you last find out a job was closed, or not what it said? What happened?

## Before this counts as approved

The owner approves the scope, the monthly limit and the name.
