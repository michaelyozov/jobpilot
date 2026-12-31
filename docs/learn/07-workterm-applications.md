# How application tracking works

Slice 5. Each job you save or apply to is one row: stage, day applied, next step, notes.

```
you change the stage --> screen changes at once --> engine saves it
                              ^                          |
                              '---- goes back if it fails'
```

## Showing it before it's saved

Waiting for the server makes an app feel slow. So the page changes first and saves second. If the save fails, the change is undone and you're told. This is called an **optimistic update**.

## What day is it?

At 9 in the evening in Toronto it's already tomorrow in London, where servers keep time. If the server picked the day, "applied today" would be wrong every evening. So the day is always worked out in Toronto time, and a test checks 9 pm.

## Reminders are worked out, not stored

There's no reminder table. The page looks at your rows and today's date and decides what to show. Nothing can go out of date, because nothing is saved twice.

- A next step in the next 7 days, or one you missed
- A saved job that closes within 7 days
- No news 14 days after applying
