# The makeover, in plain words

## Undo

Before each decision, the app copies everything it knows about that one job. Undo puts the copy back.

```
press S -> copy the job's rows -> change them -> message with Undo
press U -> put the copy back -> restart any work that was dropped
```

The alternative was writing a reverse for each action: unskip, unapply, unmove. That is easy to get slightly wrong, for example losing a note. The test tries random orders of actions, undoes them all, and checks that every row is exactly as it was.

## Drawing only what's on screen

A list of 3,000 jobs would be slow if every row was drawn. Row heights are known, so the app works out which rows are visible.

```
scroll position -> search the running heights -> first and last visible row -> draw those plus 6 on each side
```

The trickiest part was new jobs arriving while you scroll. The app checks how far most of the visible jobs moved and scrolls by the same amount, so they stay put. Following a single job doesn't work: if that one gets re-sorted, the whole list goes with it. The tests missed this at first. Running the real app showed it.

## Checking claims

Before, the checker had a list of suspicious words. "Doubled the speed" passed because "doubled" wasn't on it. Now it works the other way around.

```
each word in the new line
  -> in your own facts, or the same root ("connects", "connecting")?  fine
  -> means the same thing ("crew", "team")?                           fine
  -> harmless ("built", "using", "the")?                              fine
  -> anything else: not supported, so it is retried, then your own line is used
```

It also notices when "helped build" turns into "built". On 24 false claims and 20 honest rewrites it got all of them right, but the same author wrote the checker and the examples, so expect it to be less than perfect on new ones. That's why you still read the marked lines.

## Saving while you type

Edits wait half a second, then save in order. They are kept at the top of the app, not inside the page you're on, so switching places can't lose them. Closing the page sends whatever is still waiting.
