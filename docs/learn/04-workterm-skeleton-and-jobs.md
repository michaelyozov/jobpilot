# How Workterm finds and shows jobs

Slices 1 and 2. This is the new product in the main folder, separate from the app you use now.

```
job lists ----> worker ----> database ----> engine ----> website ----> you
 every hour      |  reads each post once      |   /api      |
                 |  pulls out the facts       |             '- arrives already filled in,
                 '- finds the logo's color    '- hides other     so Google can read it
                                                 people's rows
```

## The worker is a to-do list

Each thing to do is a row in a table called `tasks`: check this list, read this post, find this logo. The worker takes a row, pushes its time 15 minutes ahead, does the job, then deletes it or sets the next time.

Why push the time ahead? If the computer dies halfway, the row simply comes due again. Nothing is lost and nobody has to clean up. This trick is called a **lease**.

It also never takes two tasks for the same website at once, so nobody gets hammered.

## How a job closes

```
check 1: missing ---> miss = 1 ---> still shown
check 2: missing ---> miss = 2 ---> closed
check 3: it's back -> miss = 0 ---> open again
```

One bad download can't wipe the list. If a list suddenly halves, it isn't trusted at all.

## Facts keep their sentence

Rules look for pay, dates and lengths. Each one keeps the exact sentence. A test feeds in hundreds of random posts and checks that every quote really appears in the post.

"Pay is $28 to $34 per hour" becomes a fact. "We manage $6 billion" doesn't, because the size and the unit make no sense as pay.

## Why Postgres guards your rows

Every personal table has a rule inside the database: you only see rows with your id. If I write a careless query that forgets to filter, Postgres returns nothing instead of everyone's data. This is called **row level security**. The test really does run careless queries.

## Words worth knowing

- **Server rendering:** the page is built before it is sent, so it shows at once.
- **Virtual list:** 427 jobs, but only the 20 near the screen exist. Scrolling stays smooth with 5,000.
- **Idempotent:** doing it twice changes nothing. Reading the same list again never makes copies.
