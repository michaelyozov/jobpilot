# JobPilot system design

Status: living document. It describes what is built.

## 1. Problem

Applying to internships means repeating three slow jobs: finding openings that really match, adapting a resume to each, and retyping the same details into a different form every time. Existing auto-apply bots speed this up by breaking site rules, inventing qualifications and submitting without review.

JobPilot automates the repetitive work and keeps the applicant responsible for what is sent.

### Goals
- Work for any resume, role and location through guided setup, with no code edits.
- Turn public listings into one ranked, duplicate-free queue.
- Tailor a one-page resume where every claim traces back to a fact the user confirmed.
- Pre-fill application forms in a visible browser.
- Keep personal data on the user's computer, apart from the text sent to Claude for scoring and tailoring.

### Non-goals
- Automating LinkedIn or any site that prohibits it.
- Clicking the final submit button, solving CAPTCHAs, or evading rate limits.
- Being a hosted, multi-user service.

## 2. Architecture

```
                 React web app (127.0.0.1)
            Jobs | Applied | Me | First run
                          |
                    HTTP JSON API
                          |
  +-----------+-----------+-----------+-------------+
  | Discovery | Matching  | Tailoring | Form filling|
  | listings  | rules     | Claude    | Playwright  |
  | + details | + Claude  | + checks  | + adapters  |
  +-----------+-----------+-----------+-------------+
                          |
             Task queue + rate limiter
                          |
              SQLite          Files (PDFs)
```

One Node process serves the API and runs background tasks. A single user on one machine doesn't need separate services, and one process keeps installation to a single command.

## 3. Pipeline

`discovered -> described -> scored -> tailored -> ready -> filling -> applied`

Side states: `filtered`, `needs_description`, `closed`, `skipped`, `failed`.

Each step is a task stored in SQLite with a unique key, attempt count and next-run time. This means:
- a crash or restart resumes where it stopped;
- running a scan twice creates no duplicate work;
- a rate-limited site delays only its own tasks.

`applied` is set only when the user confirms it.

## 4. Key components

### Source adapters
Two small interfaces, so supporting a new site is one file and one fixture:

```ts
interface ListingSource { id: string; list(ctx): AsyncIterable<Listing> }
interface DetailAdapter { id: string; matches(url: URL): boolean; fetch(url: URL, ctx): Promise<JobDetail> }
```

Detail adapters: Workday, Greenhouse, Lever, Ashby, SmartRecruiters, BambooHR, then a generic adapter that reads the schema.org `JobPosting` data many career sites publish. If none works, the user can paste the description.

### Polite HTTP client
Requests are limited per *provider*, not per hostname, because many Workday employers can share one limit. It honors `Retry-After`, backs off exponentially with jitter, and pauses a provider after repeated 429s. Descriptions are cached. After a 429 it also widens its normal spacing for that provider, then narrows it slowly. If a site answers with a human-verification challenge, JobPilot treats it as a refusal, stops all requests to that platform for the scan, and asks the user to paste those descriptions. Most Workday sites do this. It refuses LinkedIn, Indeed and Glassdoor outright. It never rotates addresses or disguises itself.

### Matching
1. Free deterministic rules: term, location, degree, category, exclusions.
2. A small Claude model scores the remainder against the profile, returning a score, reasons and gaps.

Rules run first so model usage grows with relevant jobs, not all jobs.

### Truthful tailoring
The profile is a set of facts with stable IDs. Claude returns structured output in which each bullet lists its source fact IDs. A deterministic validator then rejects:
- unknown fact IDs;
- numbers absent from the cited facts;
- skills or technologies absent from the profile;
- any other word the cited facts don't support, apart from a short list of harmless ones;
- any change to employers, titles, dates or education (these are copied by code, never generated).

A rejected draft is retried once with the errors, then falls back to the original wording. Code cannot detect every exaggeration, so the interface shows source and tailored text side by side.

### Next step and undo
One pure function, `nextStep`, decides what the main button on a job does, so the list and the open job never disagree. Before each decision the job's own rows are copied in memory, and undo puts them back exactly. The last 20 can be undone until the app restarts.

### Logos
A company's website is used only if it is in a checked list or the posting is on a site carrying the company's name: a wrong logo is worse than none. Icons are redrawn as PNG in an offline browser page, so a hostile file never reaches the app.

### Screening check
Scoring also extracts the keywords screening software would look for. Code sorts them into three groups: in the resume, true but unused, and absent from the profile. Only supported keywords are passed to tailoring; absent ones are shown to the user. The finished PDF is then parsed back to text to confirm nothing was lost. Hidden text and keyword stuffing are not used: they mislead employers and are easy to detect.

### Email
Gmail is opened over IMAP in read-only mode. Two narrow searches run: job alerts from three known senders, and mail whose sender or subject names a company the user applied to. A model reads the message, code confirms that alert jobs really appear in the email, and replies only create a *suggestion* the user accepts or dismisses. That limits what a spoofed or malicious email can do. Message bodies are not stored. The app password is stored in macOS Keychain; it is not itself limited to read access, which is the main cost of avoiding a Google Cloud OAuth setup.

### Application tracker
Stages: applied, assessment, interview, offer, rejected, withdrawn. Every change is logged with its source. Applying creates a 10-day follow-up reminder, which ends once the stage moves on.

### Form filling
Forms are read by their labels rather than by site, so one engine covers Greenhouse, Lever, Ashby and other standard forms. It works in three steps: read the visible fields, plan every answer, then fill. Planning is pure code with no model, so it is predictable and easy to test.

- Answers come only from the profile, the user's form answers, or an answer saved for exactly the same question.
- Work permission is answered only when the country is clear and the user listed it.
- Personal, legal and consent questions are always left to the user.
- While filling, the page is locked against submitting. The code never presses Enter or clicks a button. A test uses a page that tries to submit itself.

### Jobs that need a pasted description
A model ranks these from their titles in one batch, so the user can open the best ones first and add each from the clipboard.

## 5. Security and privacy

| Threat | Mitigation |
|---|---|
| Hidden instructions in a job description | Claude runs with no tools, output must match a schema, and the validator checks every claim |
| Another website calling the local API | Binds to loopback, checks `Host` and `Origin`, requires a per-run token |
| Script injection from descriptions | Rendered as text, never HTML; strict content security policy |
| Source adapter fetching internal addresses | HTTPS only; private and loopback addresses refused, including after redirects |
| Personal data committed to git | Lives in `data/`, which is ignored; CI fails if such files are tracked |
| Someone spoofs a recruiter's email | Suggestions need confirmation; links in emails are never opened |
| Site passwords | Never stored; the user signs in inside a dedicated browser profile |

## 6. Decisions

| Decision | Why | Cost |
|---|---|---|
| SQLite | No server, transactional, one file to back up | One writer at a time |
| Local app | Resume data stays with the user | Scans run only while the computer is on |
| Claude CLI behind a provider interface | No API key to set up; can be swapped or faked in tests | Requires Claude Code to be installed |
| HTML to PDF via Chromium | Playwright is already needed; selectable text for applicant systems | Large browser dependency |
| Human submits | Accuracy, accountability, site rules | Slower than full automation |

## 7. Testing

- Unit: matching rules, URL parsing, rate limiter with a fake clock, validator.
- Contract: every adapter against a saved sample response.
- Adversarial: fabricated skills, altered numbers, prompt injection.
- End to end: fixture listing to PDF to tracked application, through the HTTP API. A local form is filled in a real browser, asserting that nothing is submitted.
- CI runs offline with a fake model, so it needs no secrets.

## 8. Delivery

1. Discovery, persistence, rate limiting, matching.
2. Profile import, tailoring, validation, PDF, web app.
3. Screening check, application tracker, Gmail replies and alert emails.
4. Form filling, title ranking and start at login.
