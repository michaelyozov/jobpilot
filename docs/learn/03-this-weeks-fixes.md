# This week's fixes, in plain words

## Closing dead listings

A list can fail, arrive half finished, or drop a job by mistake. So one look isn't enough.

```
read a whole list -> did it finish, with jobs in it?  no  -> change nothing
                                                      yes -> job still there?  yes -> misses = 0
                                                                               no  -> misses + 1
misses = 2 on every list the job was on -> closed          seen again -> open again
```

The trickiest part is a job that is on two lists. Misses are counted for each list, and the job closes only when all of them have dropped it. The alternative was opening every job page each hour, which would be slow and rude to the sites.

## Search

The database keeps an index, like the one at the back of a book: each word, and which jobs contain it.

```
type "python toronto" -> look up both words -> keep the jobs that are in both -> add matches from titles
```

Words of one or two letters must match whole. Otherwise "C" would find every word starting with c.

## Rating again when the resume changes

```
edit -> wait until nothing changed for 2 minutes -> new resume number
     -> any job rated with an older number is out of date -> rate the best one -> save -> next
```

Each rating stores the number of the resume it used. That is why stopping halfway is safe: what's left is simply every job with an old number. Two failures in a row mean Claude is unavailable, so it stops for an hour and keeps the old ratings.

## The flaky test

One full run in ten failed, because the job list jumped back. The browser scrolls first and *reports* it a moment later. The app only learned its position from the report.

```
key press -> list scrolls -> a refresh lands -> app still knows the old position -> list jumps back
```

Now the app writes down the new position the moment it scrolls. The test holds the browser's report back forever, so the bug shows every time instead of one time in ten.

A second one like it was on the Applied board: an answer requested *before* you moved a card could arrive *after*, and put the card back. Now each request has a number, and an answer that isn't the newest is thrown away.

Both are called races: the result depends on which of two things finishes first.
