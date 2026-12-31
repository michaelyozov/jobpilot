# How the threads and the filter counts work

Stage B of the next level.

## Drawing a line between two words

A thread runs from the words in a job post to your line that answers them. Code: `web/parts/Thread.tsx`.

```
find both ends --> measure where they are --> draw a line --> something moved?
      ^                                                             |
      '---------------------- measure again <-----------------------'
```

Text moves all the time: a window gets narrower, a font loads, a line is added. So positions are never stored. They're measured again whenever something changes size.

Measuring is slow if you mix it with drawing, because the browser has to work out the page again each time. So all the measuring happens first, then all the drawing.

## Counting the other choices

The Place menu says "Ontario 256". If you've already picked Ontario, what should "Quebec" say? If the count used every filter, Quebec would say 0, which is useless.

So each menu is counted with **every filter except its own**:

```
filters on:  Place = Ontario,  Work type = Hybrid

count for the Place menu     --> use only Hybrid
count for the Work type menu --> use only Ontario
```

Now each number answers "what would I get if I picked this instead?"

## Two screens, one name

Three people built three screens at the same time, and two of them picked the class name `beside`. Each worked alone. Put together, an invisible box covered the job page and swallowed every click. Eight browser tests caught it at once.

Class names in plain CSS belong to the whole site. Pick names that say which screen they're for.
