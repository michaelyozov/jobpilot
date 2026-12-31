# Workterm: how it is designed

## One page picture

```
            on your Mac now                              later, hosted
Website (Next.js, port 4400) ----> /api ----> Engine (Hono, port 4401)
Swift apps (later) ------------------------->   |  every request checked with Zod
                                                |  /api/openapi.json describes it all
                                                v
                                    Postgres (PGlite now) ---> hosted Postgres in Canada
                                     every personal row is locked to its owner
                                                ^
                                                |
                                    Worker (same process now)
                                      |-> job lists and employer job pages, politely
                                      |-> reads facts with rules, keeps the sentence
                                      |-> company logo -> company color
                                      '-> Model: your Claude login now, Claude API later
```

One engine, one source of truth. The website holds no rules of its own, so a Swift app can't disagree with it.

## Parts, and what I didn't choose

| Part | Choice | Other option, and why not |
|---|---|---|
| Website | Next.js 16, React 19 | Vite only: visitors and Google need job pages that arrive already filled in |
| Styling | Plain CSS with one tokens file per design | Tailwind and a component kit: the plan's suggestion. With three switchable designs, plain variables are fewer parts and look like nobody's kit |
| Data on screen | TanStack Query and Virtual | Hand-written loading and caching: that is where the current app's two races came from |
| API | Hono, Zod, OpenAPI. The website gets its types straight from the engine | A generated client: `openapi-typescript` is now marked as no longer maintained. Swift will generate from the same OpenAPI file |
| Database | Postgres. PGlite runs the real thing inside Node, no install or account | SQLite: no row locks per person, and a rewrite later. Docker: not installed |
| Database code | SQL with numbered migrations | Drizzle: good, but the interesting parts here (row locks, search, `skip locked`) are SQL anyway |
| Background work | One small `tasks` table | pg-boss: wants its own connections, and PGlite has one. Move to it when hosted if this hurts |
| Sign-in | Email and password, scrypt, sessions in the database | Supabase sign-in needs an account. Replace it at launch, since it also does email checks and resets |
| AI | One `Model` interface with three versions: your login, API, pretend | Calls scattered through the code |
| PDF | Playwright, already works | |

## Data

| Table | Holds | Who can read it |
|---|---|---|
| `companies` | Name, website, logo, color | Everyone |
| `jobs` | The job, its facts, first seen, last seen, closed | Everyone |
| `postings` | Each place a job was found | Everyone |
| `changes` | What changed on a job, and when | Everyone |
| `sources` | Last check, last complete check, last problem | Everyone |
| `users`, `sessions` | Email, scrambled password, sign-ins | The engine only |
| `profiles` | Confirmed facts from the resume | Owner |
| `resumes`, `letters` | One version per job, every line with its source | Owner |
| `applications` | Stage, dates, next step, notes, a count they saw | Owner |
| `usage` | What each person spent on AI today | Owner |

Personal tables use Postgres row level security. The engine sets the person's id at the start of a transaction and drops to a role that owns nothing. If a query forgets to say whose row it wants, Postgres returns nothing. A test signs in as one person and tries every address with another person's ids.

## Freshness

- Every list is asked "has this changed?" each hour. Employer pages are read once, slowly, and again only when needed.
- A job closes after **two complete checks in a row** without it. A failed check counts for nothing.
- A closed job stays visible to people who saved it, clearly marked.
- We obey rate limits, say who we are, and never read LinkedIn, Indeed or Glassdoor.

## Job facts

Pay, term, length, place, work type, deadline, study level, documents and requirements. Each keeps the sentence it came from. No sentence, no fact: the screen says **Not stated**. Facts are read by rules first, because rules are free, instant and can't invent.

## Resume match

For each requirement line in the post:

| Shown as | When |
|---|---|
| **You have it** | Your resume names everything it asks for. For "Python or Java", one is enough. Your own line is shown |
| **Partly** | It names some of it, or your degree is in a nearby field |
| **Not shown** | It names none of it. You can say "I have this" and describe it in your words |
| **You judge** | Things like "strong communicator". No resume line proves it, so we don't pretend |

There is no score out of 100. The list can sort by how many requirements are met, and shows the count: "5 of 7".

## Competition

A guess, and it says so: **lower, typical or higher**, with reasons. Known signals only, each worth one step either way:

| More people likely | Fewer people likely |
|---|---|
| Open 3 weeks or longer | Open under 3 days |
| Very well known employer | |
| On several lists | |
| Remote | |
| Toronto, Vancouver or Montreal | A smaller place |
| | Asks for 5 or more specific skills |

Two or more steps up is higher. One or more down is lower. People can type in a count they saw. If the guess doesn't match what happens, remove it.

## Limits

| | |
|---|---|
| Per person per day | 10 resumes, 10 letters, 5 resume uploads |
| Everyone per day | An AI spending stop, set by one setting |
| Sign-in | 10 wrong tries in 15 minutes, then wait |
| Files | 5 MB. PDF, Word or text, checked by content and not by name |
| Job posts and resumes | Treated as data. The AI has no tools, and every line it writes is checked against the person's facts |

## When something is down

| Down | What people see |
|---|---|
| Claude, or the limit is reached | "Resume writing is resting. Your facts and match table still work." |
| A job list | Jobs stay, with an honest "Last checked 5 hours ago" |
| One employer page | The job shows, with "The full post couldn't be read" and a link |
| Logo | A quiet letter |
| Database | One plain page: "Workterm can't load right now", and nothing is lost |

## How it should feel

A stressed student should feel that someone tidy got here first. The job is the loudest thing on the page, and we are the quietest. Color belongs to the company, so each page feels like a place and not a form. Nothing is claimed without showing where it came from. There is always one clear next thing to do.
