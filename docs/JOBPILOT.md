# JobPilot, the first version

[Workterm](../README.md) is the newer app in this repo. JobPilot still works, and it is the one that fills in application forms and reads replies in Gmail.

Finds jobs that match you, tailors a truthful one-page resume to each, and tracks every application. It runs on your own computer, and you submit every application yourself.

## What it does

- **Looks for jobs every hour while it's open,** from public listings and company job pages, and from the alert emails LinkedIn, Indeed and Glassdoor send you.
- **Closes dead listings** once a job has been missing from its list two times in a row.
- **Sorts and filters** by date, closing date, match, place, length and work type, and searches whole descriptions.
- **Rates each match** in words and tells you what's missing, such as a graduation date outside the required window.
- **Fits your resume** to each job. Code checks every line against facts you confirmed and rejects invented skills, numbers and claims. Reworded lines are marked, with your own wording underneath.
- **Checks what they ask for:** which of the job's skills your resume covers, and whether the PDF's text reads back correctly.
- **Fills application forms** in a visible Chrome window on Greenhouse, Lever, Ashby and other standard forms. It learns the answers you save, and leaves personal, legal and unclear questions for you. It never submits.
- **Tracks applications** on a board or in a list, with notes, history, reminders and a count for each week.
- **Spots replies in Gmail** and suggests the next stage. Nothing changes until you confirm.

## Start

You need [Node.js 24 or later](https://nodejs.org), Google Chrome, and [Claude Code](https://claude.com/claude-code) signed in. Gmail needs macOS, because the app password is kept in Keychain.

Run these in the main folder of the repo, not in `product/`:

```sh
npm install
npm start
```

The app opens in your browser. Drop in your resume, answer three questions, and the first jobs appear.

It has three places: **Jobs**, **Applied** and **Me**. Each job has one yellow button that does the next step. The keys are `↑ ↓` to move, `Enter` for the yellow button, `S` to skip, `K` to keep, `U` to undo, `/` to search and `?` to see them all.

## How it works

```
listings + alert emails -> rules -> job description -> score -> tailor -> fact check -> PDF -> fill form -> you submit -> tracker
```

One Node process serves a React app and runs a task queue stored in SQLite, so stopping at any point loses nothing. See the [system design](DESIGN.md) for the reasoning and trade-offs.

| Problem | Approach |
|---|---|
| Models can exaggerate | Every bullet cites source facts. A deterministic checker rejects anything unsupported, and your own wording replaces it |
| Job posts can contain hidden instructions | The model has no tools, and its output must fit a schema and pass the checker |
| Job sites limit requests | One queue per platform that honors `Retry-After` and learns a pace the site accepts |
| Other websites could call a local server | Loopback only, with host, origin and token checks |

## Job data

Listings come from [SimplifyJobs](https://github.com/SimplifyJobs/Summer2027-Internships) and from [coawp.com](https://coawp.com) ([Canadian Tech Internships 2027](https://github.com/coawp-com/Canadian-Tech-Internships-2027), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reformatted), plus any company job pages you add.

## Limits

- It doesn't automate LinkedIn, Indeed or Glassdoor, and refuses to load their pages.
- Some career sites, including most Workday ones, only allow human visitors. JobPilot doesn't try to get around that: you open the page and paste the description.
- The checker catches many kinds of false claims, not all of them. Read each resume before you send it.
- Logos come from each company's own website. A company without a usable one gets a letter.
- Remote, hybrid or on site is shown only when the post says so. Most posts don't, and those are under "Not stated".
- A company page with no jobs left at all is treated as broken, so its last jobs stay in the list.
- Form filling works on one page at a time. Workday and other sites that check for human visitors may not work with it.

## Privacy

Your data stays in `data/`, which git ignores. To show logos, JobPilot visits the websites of companies in your list. Job descriptions, the text of relevant emails and your profile are sent to Claude. Contact details are left out when scoring and tailoring, but importing a resume sends its full text.

## Develop

```sh
npm test
npm run typecheck
```

Tests run offline with a fake model and invented people. They include the whole app in a real browser, so they need Chrome. To support another career site, add a file in `src/sources/details/` and register it in `src/sources/index.ts`.

## License

MIT
