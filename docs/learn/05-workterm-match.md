# How the match table works

Slice 3. You add a resume, check it, and every job shows what you have and what you don't.

```
your file --> text --> Claude sorts it --> you check it --> your facts --+
                       into parts          and press save                |
                                                                         v
job post --> rules find the requirements -----------------------> compare, line by line
```

## Nothing counts until you say it's true

Claude only sorts your words into boxes. Then code checks that every piece appears word for word in your file. Anything that doesn't is marked for you.

## Why slow work gets its own table

Reading a resume takes a few seconds to a minute. The website doesn't hold the line open that whole time. It writes "running" in a table called `work`, and the page asks every second and a half. You can close the page and come back.

## Two windows, one resume

Each save says which version it started from. If someone saved in between, the numbers don't match and the save is refused. This is called **optimistic locking**: assume nobody clashes, but check.

## Counting before spending

Every AI request is counted in the database before it is sent. The check and the count are one step, so two requests at the same moment can't both take the last place.

## Switching to the paid API

`server/model.ts` has one small interface with two versions behind it. `WORKTERM_AI=api` picks the paid one. No other code knows the difference.
