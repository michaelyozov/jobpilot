# Putting Workterm online: the checklist

Nothing here has been done. Every step needs Michael: an account, money, or a decision. Prices change, so check each one on its own page before paying.

## Decide first

- [ ] Who runs it, and an email address people can write to
- [ ] Ask someone who knows the law: does Ontario count Workterm as a job posting platform? See `docs/product/ONTARIO.md`
- [ ] Have them read the three drafts: `/privacy`, `/terms` and `/reports`. Fill in each "Still to be decided"
- [ ] The most you'll spend on the AI in a month

## Must be built or swapped before strangers use it

| What runs now | Why it isn't enough | What to do |
|---|---|---|
| PGlite, a database inside the app | One process only, and no backups | A hosted Postgres in Canada. The SQL and the rules that keep people apart are written for real Postgres, but have only been run on PGlite |
| My own email and password sign-in | Can't check an email or reset a password | A sign-in service, or add a mail service and build both |
| Your Claude login writes resumes | **Not allowed for a public site** | An API key and `WORKTERM_AI=api`. This path has never been run with a real key |
| Sign-in tries are counted in memory | A restart forgets them, and two servers don't share them | Move the count into Postgres |
| Website and engine on one computer | Both answer only on this Mac | Put both behind one https address. The engine must not be open by itself |
| Chrome makes the PDFs | Needs a server with enough memory | Test 10 PDFs at once on the real server |
| Reports go into a table | Nobody can read them on a screen | A small private page, or read the table each day |

## Before opening it

- [ ] Secrets are in the host's settings, never in the repo
- [ ] `WORKTERM_HTTPS=1` is set, which marks cookies as secure. Check in the browser on the real address
- [ ] Daily backups, and **one practice restore**. A backup nobody has restored is a guess
- [ ] An alert when the site is down, when job lists stop updating, and when the AI spending passes half the limit
- [ ] A hard spending limit at Anthropic, not only the one in `server/config.ts`
- [ ] Error reports that leave out resume text, emails and setup answers
- [ ] Try deleting an account, and decide how long it stays in backups
- [ ] Ask each job source whether a public site is fine. coawp.com asks for credit, which is there
- [ ] Test on a real iPhone and Android phone, Safari and Firefox, and with a screen reader

## The first people

- [ ] Five students, one at a time, with one task each. Watch and stay quiet
- [ ] Fix the top three problems, then try again
- [ ] 20 students for two weeks
- [ ] Before anyone hears "98% right": label new posts that nobody used to write the rules
