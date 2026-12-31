# Ontario job posts: what to build

Study for feature 5, done on 31 December 2026. This describes what we counted and what the official pages say. It is not legal advice.

## Answer

| Item                                  | Build it? | Why                                                                         |
| ------------------------------------- | --------- | --------------------------------------------------------------------------- |
| Pay stated                            | **Yes**   | 29 of 50 posts say it. The rule made no mistakes                            |
| Says if AI is used in hiring          | **Yes**   | 12 of 50 posts say it, just over our 1 in 5 line. The rule made no mistakes |
| Says if the opening is real right now | **Yes**   | 15 of 50 posts say it clearly. The rule made no mistakes                    |
| Asks for Canadian experience          | **No**    | 0 of 50, and 0 of all 145 Ontario posts we have                             |
| 45 day reply clock                    | **Yes**   | It needs only the date of the last interview                                |

Our line was: at least 1 in 5 posts say it, and the rule is right at least 95% of the time.

The AI item is the weakest yes. With 50 posts, the true share could be anywhere from about 14% to 37%. Across all 145 Ontario posts it is 30%.

## What we read

- The export has 433 public posts. 256 are in Ontario, and 145 of those have text. The other 111 have no text, so the checklist must stay hidden for them.
- We picked 50 with a fixed random seed (20261231), at most 3 per employer. They come from 31 employers. Each was read in full before any rule was written.

| In the 50 posts read by eye          | Posts | Share | Employers |
| ------------------------------------ | ----: | ----: | --------: |
| Pay or a range                       |    29 |   58% |        20 |
| Says AI is or isn't used in hiring   |    12 |   24% |         9 |
| Says clearly if there is a vacancy   |    15 |   30% |        12 |
| Only hints at a vacancy              |     6 |   12% |         4 |
| Asks for Canadian work experience    |     0 |    0% |         0 |
| Asks for study at a school in Canada |     3 |    6% |         2 |
| All of pay, AI and vacancy           |     8 |   16% |           |
| None of pay, AI and vacancy          |    20 |   40% |           |

Of the 15 clear vacancy statements, 13 say there is one and 2 say there isn't one yet.

**Hints** are lines like "Vacancies: 3", "Reason for Vacancy: Replacement", "This is a new position" and "Status: Currently Hiring". We did not count them as a statement. The rule skips them.

**Study in Canada** is lines like "from a university in Canada (required)". Whether that counts as a "Canadian experience" requirement is a legal question. Don't flag it.

## How well the rules work

"Right" is precision: of the posts the rule picked, how many were correct. "Found" is recall: of the posts that say it, how many the rule picked.

| Posts                              | Item    |           Right |           Found |
| ---------------------------------- | ------- | --------------: | --------------: |
| The 50 read in full                | Pay     |        29 of 29 |        29 of 29 |
|                                    | AI      |        12 of 12 |        12 of 12 |
|                                    | Vacancy |        15 of 15 |        15 of 15 |
| Other 95 in Ontario, first version | Pay     | 57 of 57 (1.00) | 57 of 59 (0.97) |
|                                    | AI      | 31 of 31 (1.00) | 31 of 32 (0.97) |
|                                    | Vacancy | 28 of 28 (1.00) | 28 of 29 (0.97) |
| 123 outside Ontario, after fixes   | Pay     | 50 of 50 (1.00) | 50 of 51 (0.98) |
|                                    | AI      | 28 of 28 (1.00) | 28 of 29 (0.97) |
|                                    | Vacancy |   5 of 5 (1.00) |   5 of 5 (1.00) |

The Canadian experience rule found nothing in any of the 268 posts, so we can't say how good it is.

Read these numbers with care:

- The rules were written after reading the 50, so a perfect score there proves little. The other two groups are the fairer test.
- In those two groups we looked at everything the rules found. For what they missed, we searched with a wide word list and read those lines. We did not read every post in full, so "found" may be a little high.
- Employers reuse the same sentence. The 95 posts include 25 from 20 employers that are not in the 50. The first version was right on all it found there: 14 pay, 8 AI, 6 vacancy. Outside Ontario, 21 of the 28 AI finds are one employer's sentence.
- The first version missed four posts: one French pay line, one pay line inside a wall of text, one AI line, one vacancy line. All are fixed below. With the fixes, the rules find 88 pay, 44 AI and 44 vacancy statements in the 145 Ontario posts.
- After the last test we added guards against lines like "Please do not use AI" and duties in a bullet list. We ran all 268 posts again and the counts stayed the same.
- "No vacancy" was seen in only 3 posts, all from one employer. "AI is not used" was seen in only 3 posts, all with the same sentence. Always show the sentence itself.
- French is mostly not covered. For a French post, hide the AI and vacancy rows.

**The app's pay reader misses pay.** `payIn` in `product/server/facts.ts` was right every time, but found 19 of the 29. It drops amounts with no unit next to them, such as "Hiring Range: $25 - $28", and "CAD 60,000 per year" with no dollar sign. The checklist would say "not found" when pay is there. Use the rule below for the checklist row, or fix `payIn` first.

## The rules

```js
// One sentence at a time. A line break always ends a sentence.
export const lines = (t) =>
  t
    .split(/\n+/)
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=\S)/))
    .map((s) => s.replace(/[\u200b\u00a0]/g, " ").trim())
    .filter(Boolean);

// PAY
const MONEY =
  /(?:\$|\bCAD\s?\$?|\bCA\$)\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?|\b(\d[\d,]*(?:\.\d+)?)\s?CAD\b/gi;
const PAY_WORD =
  /\b(?:pay|paid|pays|salary|salaries|wages?|compensation|hourly|hiring range|rate|per (?:hour|year|annum|month|week)|taux horaire|salaire|rémunération)\b|\/\s?(?:hr|hour|yr|year)\b/i;
const NOT_PAY =
  /\b(?:million|billion|revenue|assets|raised|funding|valuation|sales of|referral|reward|scholarship|stipend|bursary|allowance|reimburse\w*|budget|discount|donat\w+)\b|\$\s?[\d.,]+\s?(?:M|B|bn)\b/i;
const looksLikePay = (n) => (n >= 15 && n <= 150) || (n >= 500 && n <= 250000);
export function pay(text) {
  const all = lines(text);
  for (let i = 0; i < all.length; i++) {
    const near = all.slice(Math.max(0, i - 2), i + 1).join(" ");
    if (!PAY_WORD.test(near)) continue;
    for (const m of all[i].matchAll(MONEY)) {
      if (
        NOT_PAY.test(
          all[i].slice(Math.max(0, m.index - 40), m.index + m[0].length + 30),
        )
      )
        continue;
      const n = Number((m[1] ?? m[3]).replace(/,/g, "")) * (m[2] ? 1000 : 1);
      if (looksLikePay(n)) return all[i];
    }
  }
  return null;
}

// AI IN HIRING
const AI =
  /\bartificial intelligence\b|\bA\.?I\.?(?=\W|$)|\bAI-(?:powered|based|enabled|assisted)\b/;
const USES =
  /\b(?:uses?|using|used|utili[sz]es?|leverag(?:e|es|ing)|embrace)\b/i;
const HIRING =
  /\b(?:screen(?:s|ing)?|assess(?:es|ing|ment)?|select(?:s|ing|ion)?|filter(?:s|ing)?|evaluat(?:e|es|ing|ion)|review(?:s|ing)?|rank(?:s|ing)?|match(?:es|ing)?)\b[^.]{0,60}\b(?:applicants?|applications?|candidates?|resumes?)\b|\b(?:our|its|the|this)\s+(?:(?:screening|assessment|recruitment|recruiting|hiring|and|selection),?\s+)+process(?:es)?\b/i;
const ABOUT_YOU =
  /\b(?:you|your|candidates?|applicants?)\s+(?:may|must|should|can|will|are)\b[^.]{0,30}\b(?:not\s+)?us(?:e|ing)\b/i;
// Headings, duties in a bullet list, and orders to the applicant.
const NOT_THEM = /^\s*(?:#|[•*\-–]|please\b)/i;
const NOT_USED =
  /\b(?:do(?:es)?|did|will|is|are)\s*(?:not|n['’]t)\b[^.]{0,40}\b(?:use[ds]?|using|involve|rely)\b/i;
export function ai(text) {
  const s = lines(text).find(
    (s) =>
      !NOT_THEM.test(s) &&
      AI.test(s) &&
      USES.test(s) &&
      HIRING.test(s) &&
      !ABOUT_YOU.test(s),
  );
  return s ? { used: !NOT_USED.test(s), quote: s } : null;
}

// VACANCY
const OPEN =
  /\b(?:existing|current|active|new|immediate|open)\b(?:,?\s+\w+){0,2}\s+vacanc(?:y|ies)\b|\bvacancy status\b|\bcurrently (?:available and )?vacant\b/i;
const NOT_OPEN =
  /\b(?:no|not)\b[^.]{0,30}\b(?:existing|current|immediate|active)\s+(?:vacanc(?:y|ies)|openings?)\b|\bfuture (?:opportunity|vacancy|opening) posting\b|\bbuilding a (?:talent |candidate )?pool\b/i;
const ABOUT_POST =
  /\b(?:post(?:ing|ed)?|job|role|position|opportunity|openings?|advertisement|vacancy status)\b/i;
export function vacancy(text) {
  const all = lines(text);
  const no = all.find((s) => NOT_OPEN.test(s));
  if (no) return { open: false, quote: no };
  const yes = all.find((s) => OPEN.test(s) && ABOUT_POST.test(s));
  return yes ? { open: true, quote: yes } : null;
}

// CANADIAN EXPERIENCE
const CANADIAN =
  /\bCanadian\s+(?:(?:work|industry|professional|business|job|workplace|market)\s+){0,2}experience\b|\bexperience\s+(?:working\s+)?in\s+(?:Canada|the Canadian (?:market|workplace))\b/i;
export const canadian = (text) =>
  lines(text).find((s) => CANADIAN.test(s)) ?? null;
```

## What to show

- Title: "What this post says". Show it only when the job is in Ontario and we have the full text.
- When found, show the sentence from the post. For AI, use "Uses AI in hiring" or "Says AI isn't used". For vacancy, use "Says there is an opening now" or "Says there is no opening yet".
- When not found: "We didn't find this in the post."
- Under a missing AI line, add: "Employers only have to say so if they use it."
- Never say an employer broke a rule, and never give a score. A missing line can be fine for many reasons, listed below. Our copy of a post can also be cut short: several posts hold only the employer's opening paragraph.
- Link to the [official guide](https://www.ontario.ca/document/your-guide-employment-standards-act-0/requirements-related-publicly-advertised-job). Say "This is not legal advice."

**The clock**

- Start from the date of the **last** interview. Adding a later interview moves the date.
- Ask "Was this an interview, or a first screening call?" Start the clock only for an interview.
- For a recorded one way video, let the student choose. The definition talks about a meeting between the applicant and the employer, and the guide does not mention recordings.
- Day 45 is the interview date plus 45 days. Offer the message the day after.
- Say "Many Ontario employers have to tell you within 45 days if a decision was made. Some don't." Keep the message a polite question, and never send it for them.

## What the law says

All pages read on 31 December 2026. The two law pages need JavaScript, so we read the official Word copy that ontario.ca offers for each.

- **Guide:** [Requirements related to publicly advertised job postings](https://www.ontario.ca/document/your-guide-employment-standards-act-0/requirements-related-publicly-advertised-job), updated 24 February 2026
- **Regulation:** [O. Reg. 476/24](https://www.ontario.ca/laws/regulation/240476) ([Word copy](https://www.ontario.ca/laws/docs/240476_e.doc))
- **Act:** [Employment Standards Act, 2000](https://www.ontario.ca/laws/statute/00e41), Part III.1 and section 15 ([Word copy](https://www.ontario.ca/laws/docs/00e41_e.doc), consolidated from 10 December 2026)

### The plan's claims, checked

| Claim                                          | Result                                                                                        | Official words                                                                                                                                                                                       |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Started 1 January 2026                         | Right, for posts from that day                                                                | "posted on or after January 1, 2026" (Guide). The interview rule covers interviews from that day, even for older posts                                                                               |
| 25 or more staff                               | Right. Counted on the day of posting, in Ontario, and part time staff count as one each       | "fewer than 25 employees on the day the publicly advertised job posting is posted" (Regulation, s. 1)                                                                                                |
| Must state pay or a range                      | Right, but the plan leaves out the limits                                                     | "shall not exceed an amount equivalent to $50,000 annually" for a range (Regulation, s. 4). No pay needed if the pay, or the top of the range, is over $200,000 a year (s. 3)                        |
| Must say whether AI screens applicants         | Partly. Only if they use it, and it covers more than screening                                | "who uses artificial intelligence to screen, assess or select applicants" (Act, s. 8.4)                                                                                                              |
| Must say whether the opening is real right now | Right in spirit. They must say either way, so a post with no opening is allowed if it says so | "a statement disclosing whether the posting is for an existing vacancy or not" (Act, s. 8.5)                                                                                                         |
| Can't ask for Canadian experience              | Right, and wider than work. The application form is covered too                               | "any requirements related to Canadian experience" (Act, s. 8.3). The guide lists work experience, education credentials and an established network. Professional licences are not covered by the ban |
| 45 days after an interview                     | Right, but it runs from the last interview                                                    | "within 45 days after the date of the last interview" (Regulation, s. 5). If interviews are more than 45 days apart, the guide says they must inform the applicant after each                        |

### More on the 45 days

- **What they must tell:** "Whether a hiring decision has been made" (Regulation, s. 5). Nothing there asks for reasons or a promise.
- **How:** "in person, in writing or using technology" (Regulation, s. 5). The guide includes phone, email, text, or a status page if they give the applicant the link.
- **What is an interview:** a meeting, in person or by technology, "where questions are asked and answers are given to assess the applicant's suitability for the position". It "does not include preliminary screening" (Regulation, s. 2). The guide's example of screening is a call to confirm minimum qualifications.

### Who is not covered

The plan mentions only small employers. There are more:

- **Work under an approved school program.** The Act does not apply to "An individual who performs work under a program approved by a college of applied arts and technology or a university" (Act, s. 3 (5)). **This matters most for us, because it may describe many co-op terms.** The pages we read don't say how it affects the job post rules or the 45 days. Ask the ministry or a lawyer. Until then, don't promise a co-op student a reply.
- **Federal sectors.** The [guide's main page](https://www.ontario.ca/document/your-guide-employment-standards-act-0) lists "airlines, banks, the federal civil service, post offices, radio and television stations and inter-provincial railways". See also Act, s. 3 (2). Banks and railways are common in our posts.
- **The Crown**, Crown agencies, and bodies whose members are all appointed by the Crown (Guide).
- **Some posts:** general campaigns with no specific position, posts only for current staff, and most work done outside Ontario (Regulation, s. 2).

### Records employers keep

Three years for each post and its application form after it comes down, and three years for what they told an interviewed applicant (Act, s. 15 (7.1) and (7.1.1)). A student's own saved copy of the post is still useful.

## If we add "Report this job"

These rules are in the Act (s. 8.7), not in O. Reg. 476/24.

- **What counts as a platform:** "an online platform that displays publicly advertised job postings" (Act, s. 8.1). An employer's site with only its own jobs does not count. We found no other exemption in O. Reg. 476/24.
- Workterm shows other employers' posts, so the words look like they could cover it. **Get a lawyer's answer before launch, and plan as if they do.**
- **There is no small company exception.** The guide says these duties apply "regardless of the number of employees they employ".

| Needed                                                                                         | What it means for us                          |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------- |
| A way to report fraudulent posts, in "a conspicuous place"                                     | The button on every job page                  |
| A written policy that says how we will address them                                            | A short public page, linked beside the button |
| The policy stays posted, and is replaced when it changes                                       | Show the date on the page                     |
| Keep each version "for three years after the policy ceases to be in effect" (Act, s. 15 (8.3)) | Keep old versions in the repo                 |

- The guide says a post is generally fraudulent when there is "an intent to defraud". An honest mistake is different. Give "Looks like a scam" its own choice, apart from "Closed" and "Wrong details".
- The guide says we decide how to handle reports. It does not require one set action. We found no rule about keeping the reports themselves. Keeping them is still sensible.
- For a scam, point people to local police and the Canadian Anti-Fraud Centre, as the guide does.

## Still open

1. Do the job post rules and the 45 days cover co-op terms in an approved school program?
2. Is Workterm a "job posting platform"?
3. Does a recorded one way video count as an interview?

Section 8.2 of the Act, on pay, has a repeal written into law that is not in force. Check these pages again before launch and every few months.
