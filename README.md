# Workterm

**Find a co-op or internship in Canada, see how you match it, and make an honest resume for it.**

Workterm collects open student jobs, shows the facts that matter, and puts your own resume lines next to what each job asks for. Then it writes a one page resume and a cover letter using only things you confirmed are true.

![A job in Workterm, with its pay, dates and a match table](docs/images/workterm/jobs.png)

<sub>Every company, job and person in these pictures is invented.</sub>

> **Where it stands:** Workterm runs on your own computer. It isn't a public website yet. See [what isn't done](#what-isnt-done-yet).

**Jump to:** [What it does](#what-it-does) · [Try it](#try-it) · [How it works](#how-it-works) · [How it stays honest](#how-it-stays-honest) · [Privacy](#privacy) · [What isn't done](#what-isnt-done-yet) · [For developers](#for-developers)

## Why I built it

Looking for a co-op means reading hundreds of posts, and the parts you need are buried: the pay, the term, the closing date, whether you even qualify. AI tools can write you a resume in seconds, but they also make things up, and you're the one who has to defend it in an interview.

Workterm tries to fix both. **It shows where every fact came from, and it won't add a skill you don't have.**

## What it does

### 1. Finds student jobs and pulls out the facts

- Search titles, companies, places and the whole post
- Filter by place, term, length, work type and pay
- Click any underlined fact to see the exact sentence it came from
- If a post doesn't say something, Workterm says "Not stated" and doesn't guess

### 2. Shows how you match

Upload a resume or paste it in, then check what Workterm read. Each job then gets a table with what they ask for on the left and **your own line that proves it** on the right. There's no mystery score, just a count like "4 of 5".

Forgot to mention something? Add it from the table and every job updates.

### 3. Writes a one page resume for that job

![The resume editor next to a preview of the page](docs/images/workterm/resume.png)

It picks and rewords your best lines for the job. Under each reworded line you see your original, and one click puts it back. You can edit anything, then download a PDF.

### 4. Writes a cover letter you can back up

![The cover letter editor](docs/images/workterm/letter.png)

Each sentence about you is linked to the resume line it came from. If a sentence can't be backed up, it's taken out.

### 5. Keeps track of your applications

![The applications list with reminders](docs/images/workterm/applications.png)

Save a job or mark it as applied, then add a stage, next step and notes. The page reminds you about interviews, closing dates, and jobs you haven't heard from in two weeks.

<details>
<summary><b>See the board view</b></summary>

![Applications as a board with six columns](docs/images/workterm/board.png)

</details>

### 6. Works on your phone, in light or dark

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
npm install --prefix product
```

**Start it**

```sh
npm start --prefix product
```

Open **http://localhost:4400**. The first jobs take a moment to arrive, and details keep filling in after that, because Workterm reads employers' pages slowly on purpose. Press Control and C to stop it.

**Your first five minutes**

1. Click **See open jobs** and open one.
2. Click an underlined fact to see where it came from.
3. Make an account. It's saved only on your computer.
4. Add your resume and check what Workterm read.
5. Go back to a job and click **Make my resume**.

<details>
<summary><b>Something not working?</b></summary>

| What you see | What to do |
|---|---|
| `Cannot find package 'playwright'` | Run `npm install` in the main folder too, not only in `product` |
| The address is already in use | Pick other ports: `WEB_PORT=4500 API_PORT=4501 npm start --prefix product` |
| No jobs in the list | Wait a minute and check your internet connection |
| Resumes can't be written | Run `claude` in a terminal and make sure you're signed in |
| You want to start over | Stop Workterm and delete `product/.data`. This also deletes your account and resumes |

</details>

## How it works

```mermaid
flowchart LR
  A[Job lists and<br>employers' own feeds] --> B[Worker<br>checks every hour]
  B --> C[Rules read the facts<br>and keep the sentence]
  C --> D[(Database)]
  D --> E[Website]
  F[Your resume] --> G[You check<br>every line]
  G --> D
  D --> H[Claude writes<br>a draft]
  H --> I{Can each line<br>be backed up?}
  I -- yes --> J[One page PDF]
  I -- no --> K[Your own words,<br>or taken out]
  K --> J
```

There are three parts, and one command starts them all:

| Part | What it does | Made with |
|---|---|---|
| **Website** | Everything you see | Next.js, React, plain CSS |
| **Engine** | Answers the website, checks every request, keeps people's data apart | Hono, Zod |
| **Worker** | Finds jobs, reads posts, collects logos | Node.js |

They share a real Postgres database that runs inside the app (PGlite), so there's nothing extra to install.

**Where jobs come from:** [coawp.com's Canadian Tech Internships 2027](https://github.com/coawp-com/Canadian-Tech-Internships-2027) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reformatted), plus the public job feeds of 24 employers. A job closes only after two complete checks in a row don't find it, so one bad download can't empty the list.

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

- Your account, resume and applications stay in `product/.data` on your computer. Git ignores that folder.
- When you add a resume or ask for a new one, its words are sent to Claude. The file you upload isn't kept.
- Each person's data is locked to them inside the database itself. A test signs in as one person and tries to open another's.
- You can download everything or delete your account in Settings.
- Job posts are treated as text, never as instructions, in case one tries to trick the AI.

## What isn't done yet

- **No public website.** There's no hosting, password reset or email reminders.
- **The Claude API route has never made a real call.** It's written and tested with a pretend reply. A public version has to use it, because a personal Claude Code login is only for your own use.
- **Some posts can't be read.** Some employers only allow human visitors, so those jobs have no facts or match.
- **Rules can miss odd wording.** "Not stated" sometimes means "Workterm didn't spot it".
- **Not tried yet:** Safari, Firefox, a real screen reader, or lots of real resumes.

## For developers

```sh
npm test --prefix product            # everything, including a real browser
npm run typecheck --prefix product
npm run build --prefix product && npm run pictures --prefix product   # retake the pictures above
```

The 65 tests run offline with invented people and a pretend AI, so they cost nothing. They cover the fact rules, the honesty checks, one person trying to read another's data, and whole visits in a real browser. Automatic accessibility checks run on all three designs, light and dark. GitHub runs everything on each push.

**Find your way around**

```
product/            Workterm
  server/           engine and worker
    facts.ts        reads pay, dates and requirements from a post
    match.ts        compares a job with a resume
    letter.ts       checks cover letters
    model.ts        the only place that talks to Claude
    config.ts       ports, daily limits, list of employers
  web/              website
    theme/          one file of colors, type and spacing per design
  test/             tests
src/, web/, test/   JobPilot, the first version. Workterm shares some of its code
docs/               plans, designs and how each part works
```

**Settings,** given as environment variables:

| Name | Normally | What it does |
|---|---|---|
| `WORKTERM_AI` | `claude-code` | `api` uses an API key, `off` turns AI off |
| `WORKTERM_DAILY_REQUESTS` | `200` | The most AI requests everyone together can make in a day |
| `WEB_PORT`, `API_PORT` | `4400`, `4401` | Where the website and engine run |
| `WORKTERM_DATA` | `product/.data` | Where everything is saved |

**Read more:** [what it should do](docs/product/REQUIREMENTS.md) · [system design and what I didn't choose](docs/product/DESIGN.md) · [the three designs](docs/product/LOOK.md) · [progress](docs/PROGRESS.md)

How each part works, in plain words: [jobs](docs/learn/04-workterm-skeleton-and-jobs.md) · [match](docs/learn/05-workterm-match.md) · [resume and letter](docs/learn/06-workterm-resume-and-letter.md) · [applications](docs/learn/07-workterm-applications.md)

## The first version

Workterm grew out of **JobPilot**, a personal tool that's still in this repo and still works. It also fills in application forms for you to review, and spots replies in Gmail. [Read about JobPilot](docs/JOBPILOT.md).

## License

[MIT](LICENSE). Job listings and company logos belong to their owners.
