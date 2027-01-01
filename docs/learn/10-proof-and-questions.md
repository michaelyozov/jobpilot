# How the proof page and the questions work

Stage C of the next level.

## A page that gives away as little as possible

Code: `server/proofs.ts`, `server/routes/proofs.ts`.

```
your resume lines --> only lines with proof --> only proof you picked --> hide emails,
                                                                          phones, postal codes
                                                                                |
                                                          page is on? --no--> "isn't here"
                                                                 |
                                                                yes --> name + lines + proof
```

Each step can only remove things. Nothing is added back later, so a mistake in one step is less likely to leak something.

- **The address is the key.** It ends in 12 random characters. There are so many possible ones that guessing isn't practical. You can swap it for a new one, and the old one stops working.
- **"Off" and "never existed" look the same.** If they said different things, a stranger could learn that a page used to be there.
- **"Sam attached this", never "verified".** Nobody checked it, so the page says that.

## Is a link really broken?

A page can fail for a minute for no reason. And some sites turn apps away while working fine for people. So:

| What the site answers | What we do |
|---|---|
| The page opens | Good. Start counting from zero |
| "Not found" once | Look again tomorrow |
| "Not found" twice | Tell you, and hide it from others |
| "No apps allowed", or no answer | Nothing. We don't know |

"I don't know" gets its own answer here too, like in `08`.

## Which three lines would an interviewer ask about?

Code: `server/backup.ts`. No AI, only rules:

```
each line --> has a number?      +1 reason
          --> was reworded?      +1 reason      --> most reasons first --> top 3
          --> names a skill
              this job asks for? +1 reason
```

Rules are better than AI here for one reason: the same resume always gets the same questions, so they can be tested.

## The swap test

Code: `server/swap.ts`. For each sentence in a letter, pretend it's going to a different company. Would a single word need to change? If not, it could be sent to anyone, and that's what makes a letter forgettable. It only points this out. You decide.

## The part that's waiting for you

`server/learn.ts` has an empty `learnNext()`. The screen is built, and `npm run learn` runs the tests, which fail until you write it. The tests say what a right answer looks like, not how to find it.
