# How "Can I take this job?" works

Stage A of the next level. Code: `server/parts.ts`, `server/match.ts`, `server/eligible.ts`.

## The bug that started it

A post asked for "MEng in Electrical Engineering, 3.7 GPA, PyTorch". A second year computer science student was told "You have it", because one word matched. One match was allowed to answer for the whole sentence.

The fix is to split a sentence into parts, check each one, then join the answers:

```
"BSc or MSc in CS, 3.7 GPA, and Python or Java"
      |              |              |
   degree          grade        any of two
      |              |              |
   have it      check this       have it
      '--------------+--------------'
                     v
               "Check this"
```

- **Have it:** every part is answered
- **Partly:** some are
- **Check this:** there's a part the app can't know, like a grade
- **Not on your resume:** none are

The rule worth remembering: **when you join answers with "and", the weakest one wins.**

## Can I apply?

The same idea, for the whole job. Each check says can, can't or unknown, and brings the sentence it read.

```
year --------.
dates --------\
place ---------+--> any "can't"?   --> "You can't take this one"
languages ----/     any unknown?   --> "Two things to check"
co-op -------'      otherwise      --> "You can apply"
```

Two choices keep it honest:

1. **Unknown is a real answer.** If you skipped a question or we couldn't read the post, it says so. It never guesses in your favour.
2. **A wrong "can't" is worse than a wrong "check".** One hides a job from you, the other costs you a minute. So only your own setup answers can say "can't".

## How we know if it's right

`test/labels` holds 150 real lines, each with an answer written down before the code changed. Before the fix, "You have it" was right 18 of 47 times on them.

There's a trap here. Once you've fixed your code by looking at those lines, a good result on them proves little. It's like practising with the answer key. A fair check needs new lines.

## A bug in the tests themselves

Some tests try hundreds of random cases. In this version of the library that call takes time and must be waited for with `await`. Without it the test finished before it had checked anything, and always passed. **To trust a test, break the code on purpose and watch it fail.**
