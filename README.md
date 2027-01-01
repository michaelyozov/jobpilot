# Workterm

**Find a co-op or internship in Canada you can really take, and prove every line you send.**

Workterm collects open student jobs, shows the facts that matter, and puts your own resume lines next to what each job asks for. Then it writes a one page resume and a cover letter using only things you confirmed are true.

![A job post in Workterm, with threads joining what it asks for to lines on a resume](docs/images/workterm/jobs.png)

<sub>Every company, job and person in these pictures is invented.</sub>

> **Where it stands:** Workterm runs on your own computer. It isn't a public website yet. See [what isn't done](#what-isnt-done-yet).

**Jump to:** [What it does](#what-it-does) · [Try it](#try-it) · [How it works](#how-it-works) · [How it stays honest](#how-it-stays-honest) · [Privacy](#privacy) · [What isn't done](#what-isnt-done-yet) · [For developers](#for-developers)

## Why I built it

Looking for a co-op means reading hundreds of posts, and the parts you need are buried: the pay, the term, the closing date, whether you even qualify. AI tools can write you a resume in seconds, but they also make things up, and you're the one who has to defend it in an interview.

Workterm tries to fix both. **It shows where every fact came from, and it won't add a skill you don't have.**

## What it does

### 1. Tells you if you can take a job, and why

Answer a few optional questions once: your year, the terms you're free, where you can work. Then every job starts with one line: **You can apply**, **Two things to check**, or **You can't take this one**. Each answer points at the exact words in the post.

If Workterm doesn't know, it says so. It never guesses in your favour.

### 2. Draws the line between what they ask and what you did

The job post is on the page, and your own resume lines are in the margin. **A thread joins their words to yours.** No thread means you haven't shown it yet. There's no mystery score.

If a post doesn't say what it pays, Workterm says "Not stated". Click any underlined fact to see the sentence it came from.

### 3. Writes a one page resume, edited right on the page

![Editing a resume on the page, with your original words in the margin](docs/images/workterm/resume.png)

It picks and rewords your best lines for the job. Your original words stay beside each one, and one click puts them back. What you see is what the PDF looks like.

Before you send it, **Can you back it up?** picks up to three lines an interviewer may ask about. Your answers become notes for the interview.

### 4. Writes a cover letter that isn't for just anyone

![A cover letter with each claim joined to the resume line behind it](docs/images/workterm/letter.png)

Each sentence about you is joined to the resume line it came from. If it can't be backed up, it's taken out. Sentences that would fit any company are pointed out too.

### 5. Lets you show your proof

Attach a link, or a person who agreed to be asked, to any line of your resume. Turn on a short page that shows only the lines you picked. It's off until you say so, leaves out your contact details, hides any it spots inside a line, and doesn't track who opens it. It says "Sam attached this", never "verified".

### 6. Keeps track, and keeps the post

![The applications list, with what comes next](docs/images/workterm/applications.png)

**Today** shows at most three things to do. Applications keeps the stage, your next step, and a copy of the post as it was when you applied, because posts often disappear before the interview. For Ontario interviews it counts the 45 days many employers have to tell you if a decision was made, and has a polite message ready to copy. It never sends anything.

<details>
<summary><b>See the board view</b></summary>

![Applications as a board with six columns](docs/images/workterm/board.png)

</details>

### 7. Helps if you have no experience yet

Short questions about real things, like a class project or a part time job, become a few honest lines in your own words. A cashier stays a cashier.

### 8. Works on your phone, in light or dark

<p>
  <img src="docs/images/workterm/phone-list.png" width="290" alt="The job list on a phone, in dark mode">
  &nbsp;&nbsp;
  <img src="docs/images/workterm/phone-job.png" width="290" alt="One job on a phone, in dark mode">
</p>

There are three designs to pick from in Settings. The first pictures show Daylight. Each job page is softly tinted with the company's own color.

| Timetable | Evening |
|---|---|
| ![The Timetable design](docs/images/workterm/timetable.png) | ![The Evening design](docs/images/workterm/evening.png) |

## Try it

**You need**

- [Node.js 24 or later](https://nodejs.org)
- [Google Chrome](https://www.google.com/chrome/), which makes the PDFs
- [Claude Code](https://claude.com/claude-code), signed in. Only the resume and letter parts use it. Jobs, filters and tracking work without it

**Run these once**

```sh
git clone https://github.com/michaelyozov/workterm.git
cd workterm
npm install
```

**Start it**

```sh
npm start
```

Open **http://localhost:4400**. The first jobs take a moment to arrive, and details keep filling in after that, because Workterm reads employers' pages slowly on purpose. Press Control and C to stop it.

**Your first five minutes**

1. Click **See open jobs** and open one.
2. Click an underlined fact to see where it came from.
3. Make an account. It's saved only on your computer.
4. Add your resume and check what Workterm read, or start from a few questions if you don't have one.
5. Answer the setup questions. Skip any you like.
6. Go back to a job and click **Make my resume**.

<details>
<summary><b>Something not working?</b></summary>

| What you see | What to do |
|---|---|
| `Cannot find package 'playwright'` | Run `npm install` again |
| The address is already in use | Pick other ports: `WEB_PORT=4500 API_PORT=4501 npm start` |
| No jobs in the list | Wait a minute and check your internet connection |
| Resumes can't be written | Run `claude` in a terminal and make sure you're signed in |
| You want to start over | Stop Workterm and delete `.data`. This also deletes your account and resumes |

</details>

## How it works

```mermaid
flowchart TD
  A[Job lists and employers' own pages] -->|checked every 1 to 6 hours| B[Rules read the facts<br>and keep the sentence]
  F[Your resume] -->|you check every line| D
  B --> D[(Database)]
  D --> E[Jobs with your match]
  D --> H[Claude writes a draft]
  H --> I{Can each line<br>be backed up?}
  I -->|yes| J[One page PDF]
  I -->|no| K[Your own words,<br>or taken out]
  K --> J
```

There are three parts, and one command starts them all:

| Part | What it does | Made with |
|---|---|---|
| **Website** | Everything you see | Next.js, React, plain CSS |
| **Engine** | Answers the website, checks every request, keeps people's data apart | Hono, Zod |
| **Worker** | Finds jobs, reads posts, collects logos | Node.js |

They share a real Postgres database that runs inside the app (PGlite), so there's nothing extra to install.

**Where jobs come from:** [coawp.com's Canadian Tech Internships 2027](https://github.com/coawp-com/Canadian-Tech-Internships-2027) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reformatted), plus the public job pages of about 290 Canadian employers, most of them small: a dairy, a robotics lab, a game studio. When a listed job links to an employer Workterm doesn't know, it reads that employer's whole page too. Students can add a company in Settings. The small ones are checked every six hours, the rest every hour. A job closes only after two complete checks in a row don't find it, so one bad download can't empty the list.

**What it won't do:** automate LinkedIn, Indeed or Glassdoor, get around a "prove you're human" check, or submit an application for you.

## How it stays honest

This is the hardest part of the project. AI is good at wording and bad at admitting it doesn't know, so Claude only suggests. Ordinary code makes the decision.

```mermaid
sequenceDiagram
  participant You
  participant Workterm
  participant Claude
  You->>Workterm: Confirm the facts on your resume
  Workterm->>Claude: Your facts, numbered, and the job post
  Claude->>Workterm: A draft, with the fact number behind each line
  Workterm->>Workterm: Check skills, numbers and claims against those facts
  Workterm->>You: Lines that passed, next to your original words
```

For example, say your resume has this line:

> Built a web app in Python and Flask that shows live bus times for 3 routes

| Claude suggests | What happens |
|---|---|
| Built a Python and Flask web app that shows live bus times for 3 routes | **Kept.** Same facts, new order |
| Built a **Kubernetes** app that shows live bus times for 3 routes | **Rejected.** You never said Kubernetes |
| Built a web app that shows live bus times for **30** routes | **Rejected.** The number changed |

You can still type anything you like into your own resume. Workterm warns you when a line goes past your confirmed facts, but it's your resume.

**It isn't perfect.** The checker catches many false claims, not all of them. Read every resume before you send it.

## Privacy

- Your account, resume and applications stay in `.data` on your computer. Git ignores that folder.
- When you add a resume or ask for a new one, its words are sent to Claude. The file you upload isn't kept.
- Each person's data is locked to them inside the database itself. A test signs in as one person and tries to open another's.
- You can download everything or delete your account in Settings.
- Your citizenship or permit answer is never sent to the AI, and never changes the order of jobs.
- Job posts are treated as text, never as instructions, in case one tries to trick the AI.

## What isn't done yet

- **The list of small employers hasn't been run in full yet.** The code is tested with pretend pages. Some of those pages may be gone, and those are skipped.
- **No public website.** There's no hosting, password reset or email reminders.
- **The Claude API route has never made a real call.** It's written and tested with a pretend reply. A public version has to use it, because a personal Claude Code login is only for your own use.
- **Some posts can't be read.** Some employers only allow human visitors, so those jobs have no facts or match.
- **"You can apply" is sometimes wrong.** In the last check of 25 posts nobody had looked at before, 8 were wrong. Most of those causes are fixed, but it hasn't been measured again on new posts. Read the post before you apply.
- **Rules can miss odd wording.** "Not stated" sometimes means "Workterm didn't spot it".
- **"What should I learn next" says "Coming soon".** The screen is ready. I'm writing the algorithm myself.
- **The privacy page and terms are drafts.** No lawyer has read them.
- **Not tried yet:** Safari, Firefox, a real screen reader, or lots of real resumes.

## For developers

```sh
npm test            # everything, including a real browser
npm run typecheck
npm run learn       # the algorithm I'm still writing, so these fail for now
npm run build && npm run pictures   # retake the pictures above
```

The tests run offline with invented people and a pretend AI, so they cost nothing. They cover the fact rules, the honesty checks, one person trying to read another's data, and whole visits in a real browser. Automatic accessibility checks run on all three designs, light and dark. GitHub runs everything on each push.

**Find your way around**

```
server/           engine and worker
  facts.ts        reads pay, dates and requirements from a post
  match.ts        compares a job with a resume
  eligible.ts     decides if you can take it
  employers.ts    the small employers, and how a link leads to more
  letter.ts       checks cover letters
  model.ts        the only place that talks to Claude
  config.ts       ports, daily limits, list of employers
web/              website
  theme/          one file of colors, type and spacing per design
test/             tests
src/              shared pieces: job lists, resume files, logos
docs/             plans, designs and how each part works
```

**Settings,** given as environment variables:

| Name | Normally | What it does |
|---|---|---|
| `WORKTERM_AI` | `claude-code` | `api` uses an API key, `off` turns AI off |
| `WORKTERM_DAILY_REQUESTS` | `200` | The most AI requests everyone together can make in a day |
| `WEB_PORT`, `API_PORT` | `4400`, `4401` | Where the website and engine run |
| `WORKTERM_DATA` | `.data` | Where everything is saved |

**Read more:** [what it should do](docs/product/REQUIREMENTS.md) · [system design and what I didn't choose](docs/product/DESIGN.md) · [the three designs](docs/product/LOOK.md) · [progress](docs/PROGRESS.md)

How each part works, in plain words: [jobs](docs/learn/04-workterm-skeleton-and-jobs.md) · [match](docs/learn/05-workterm-match.md) · [resume and letter](docs/learn/06-workterm-resume-and-letter.md) · [applications](docs/learn/07-workterm-applications.md) · [can I take it?](docs/learn/08-can-i-take-this-job.md) · [threads and filters](docs/learn/09-threads-and-filters.md) · [proof and questions](docs/learn/10-proof-and-questions.md)

## How AI was used

I planned Workterm and made the decisions. Most of the code was written by Claude Code under my direction, and checked by tests and by separate AI reviews. The learning algorithm is mine to write, and that's why it isn't done yet.

## License

[MIT](LICENSE). Job listings and company logos belong to their owners.
