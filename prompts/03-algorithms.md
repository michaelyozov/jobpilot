# Algorithm spec

A reference for the design and build steps. One rule covers all of it: **an algorithm earns its place by beating something simpler on real data.** Build the simple version, measure, then build the better one. If it doesn't win, ship the simple one and write that down. That is a good result, not a failure.

Each algorithm gets: pure functions with no I/O, a fixture, a baseline, a number, and a page in `docs/learn/` with a step by step diagram.

## 1. Places

**Problem:** "Ontario" keeps 4 of 187 Ontario jobs.

**Approach:** treat places as a tree, not text.
- Parse every location once into city, region, country and work style (on site, hybrid, remote).
- Keep a small bundled place list with coordinates and other names: ON, Ont., QC, Québec, GTA, Bay Area. GeoNames works if its license credit is included. Ship only the size you need.
- To match, walk up the parents: Markham, then GTA, then Ontario, then Canada. Regions like the GTA are sets of cities.
- Offer "within X km of" using the haversine formula. Straight line distance is not commute time, so label it honestly.
- Handle unclear names with context first, then country preference, then population. London could be in Ontario or England. "Ontario, CA" is in California. "CA" can mean Canada or California.
- Text it can't parse is **unknown**. Show those jobs with a flag. Never drop them silently.

**Measure:** hand check 200 real location strings. Report recall and wrong matches separately.

## 2. Duplicates

**Problem:** 19 company and title pairs appear more than once among 151 Toronto matches. Some are the same job on two career sites. Others may be separate openings.

**Approach:**
1. **Exact identity.** Pull each platform's own ID from the link: Greenhouse number, Lever and Ashby UUID, Workday requisition within its employer. Some Workday links add a suffix like `-1` to the same requisition.
2. **Block.** Compare only jobs with the same normalized company, which avoids comparing every pair.
3. **Compare.** Token overlap on titles after removing term, city and "co-op" noise, plus place overlap and description similarity when both exist.
4. **Merge** with union-find.

**Never merge** two postings on one platform with different requisition numbers, whatever their titles say. A wrong merge hides a job, which is worse than seeing it twice. Let the user split a merge.

**Measure:** at least 100 labeled pairs. Precision at least 0.98, then as much recall as possible.

## 3. Skill detection

Used by ranking, screening and the fact checker, so it must be one shared module.

- A list of skills with other names and related groups. Start with today's `TECH` and `ALIASES`.
- Find all of them in one pass with Aho-Corasick. For a few hundred terms a single combined regex may be just as fast, so time both and keep the simpler one if it is close.
- Short or ordinary words (Go, R, C, Swift, Spring, Excel, REST) need case and context: a nearby skill, a list, or a word like "programming".
- Treat C, C++, C# and Objective-C as different things.
- "Related" is not "the same". React experience is not evidence of Angular.

## 4. Ranking

**Problem:** the order depends on one model's number, which is hard to explain, correct or check.

**Stage A: requirements.** Each is pass, fail or unknown: term, work term length, job type, degree, graduation window, work permission, place. Only a clear fail hides a job, and the reason is shown. Unknown never hides anything.

**Stage B: free score, for every job.** A few features, each from 0 to 1:

| Feature | How |
|---|---|
| Skill fit | Share of requested skills the profile supports. Required counts double, rare skills count more (IDF) |
| Text fit | BM25F over title, skills and description, scaled against the current pool |
| Role fit | Title compared with the roles he wants |
| Place fit | From section 1 |
| Freshness | Halves every 14 days |

A missing description means skill fit and text fit are unknown. Spread their weight over the rest and mark the score as an estimate. Don't treat missing as zero.

**Stage C: model judgment, for the best 40 or so per day.** Keep today's assessment, but as one more feature. Cache it by profile, job and prompt version. This is where usage goes, so it runs only where it can change the order.

**Final score:** a weighted sum. The parts add up to the number on screen, so "why this score" is the real calculation and not a story written afterwards. Moving a priority slider reorders the list instantly.

**Learning.** Each keep or skip is a label. Fit a logistic regression whose weights are pulled toward the starting weights (L2 around the prior), so ten clicks can't wreck it. Turn it on after 30 decisions, and only if it beats the starting weights on decisions it hasn't seen, split by time. Ask for a skip reason with one key. "Too far" and "not qualified" should teach different things. Always offer a reset.

**Deadlines are not fit.** Closing soon affects the Today view and gets a badge. It never raises the match score.

**Variety.** Without it, one bank fills the first screen. Rerank with MMR, using shared company and similar titles as the similarity.

**Measure:** he labels about 60 real jobs in the app as yes, maybe or no. Compare NDCG@10 for: newest first, today's model score, Stage B, B plus C, and with learning. Report it with the sample size, and say when a gap is too small to mean anything. These labels stay in his local data and never go in the repo.

## 5. Choosing what fits on one page

**Problem:** the page is trimmed by dropping the last bullet of the longest entry.

**Approach:** this is a knapsack problem.
- **Items:** every bullet that passed the fact check, including shorter versions of the same fact.
- **Cost:** its real height, measured once in the browser at the final width. Don't guess from character counts.
- **Value:** relevance to this job, plus requested skills it covers. A skill already covered adds much less the second time.
- **Limits:** the page height, at least one bullet for every job, one version per fact, and no job ever removed.

The falling value of repeats means a plain knapsack table isn't exact. Use branch and bound for normal sizes, and greedy by value per line if it passes 50 ms. Check it against brute force on small random cases with property tests.

Fill 92% to 100% of the page. If there is too much space, add the next best true bullet. Never shrink body text below 10 pt or add filler.

## 6. Fact checking

**Problem:** it blocks listed words, so any claim not on the list gets through.

**Approach:** turn it around. Everything needs support unless it is known to be harmless.

1. **Hard rules, by code.** Numbers, names, technologies, dates, scale, seniority and results must appear in the cited facts. Number checks include words like doubled, half, zero and dozens.
2. **Leftover words, by code.** Reduce each word to its base form. Remove what the facts contain, accepted synonyms, and a short list of harmless verbs and connecting words. Whatever is left is unsupported. Show those exact words highlighted.
3. **Second opinion, by model.** Ask only: "Does the source state everything in this sentence?" It may add a warning. It may never clear one.
4. **Negation and role.** "Helped build" must not become "built". "Did not" must not disappear.

Rules 1 and 2 run as the user types, in under 16 ms per line. If the user writes a line themselves, they are the source: ask "Is this true? Add it to your profile" instead of blocking them. If no wording passes, use the original text.

**Measure:** 100 false claims and 100 honest rewrites, all invented people. Report both rates, because a checker that rejects everything is useless. Have a different agent write some of the cases, so the author isn't grading their own work.

## 7. Form answers

- Work permission: answer only questions that match a short list of fully understood patterns, with a clear country. Anything else is left blank. Build a table of 60 real phrasings, covering need, have, require, with, without, now, future, and double negatives. **A wrong answer is a failed build. A blank is fine.**
- Saved answers: fill only when the question is the same after cleanup. For similar questions, suggest the saved answer and let the user accept it. Never fill on similarity alone.

## 8. Keeping it cheap

- Cache every model result by a hash of its exact inputs.
- When the profile changes, recompute the free score for all jobs and mark model scores as out of date. Refresh only the top ones.
- Show today's usage and what is about to be spent.

## Not worth building

Embeddings or a vector database, neural ranking, MinHash or LSH, microservices, and anything needing a GPU. A few thousand jobs fit in memory. Bring one back only with a measurement showing the simple version falls short.
