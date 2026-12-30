# Step 3: look and feel

Build three clickable mockups, let him pick one, then record it as a small design system. No production code yet.

## What is wrong with it now

Open the current app with 150 jobs and look. It is tidy but anonymous: one green accent, the same rounded box around everything, a top row of tabs, long forms, and a wall of equal buttons on each job. You mostly read it. There is little to do, and no reason to believe a person designed it.

## What this app is about

Someone tired, doing this between classes, facing hundreds of jobs. They want to get through the pile, trust what gets sent, and not miss a deadline. The one idea nobody else has is that **every line on the resume can point to where it came from.** Build the identity on that.

## Three directions

Make them truly different in layout, not one layout in three colors. Each shows three screens with realistic invented data: triage with 150 jobs, the resume workbench, and the pipeline.

1. **The proofreading desk.** The resume is a real page in the middle. Changes are marked the way an editor marks a proof, with notes in the margin joined by a line to the original fact. Selecting a note lights up its line. The rest of the app stays quiet around it.
2. **The departures board.** Time runs everything. Dense rows sorted by when they close, term and place in fixed columns, a clear sense of what leaves next. It borrows a timetable's logic, not its costume: no flip animation, no fake LEDs.
3. **Yours.** Look at how three excellent dense tools handle lots of items, say what you learned, then propose something that fits this app and isn't either of the above.

Don't ask him to describe his taste. Show him the options, recommend one, and say what each is bad at. He can mix them.

## Interactions to make real

These make it feel like an app. In the mockups they can use fake data, but they must respond.

**Triage**
- `J` and `K` move, `S` skips, `F` keeps, `U` undoes, `/` searches, `?` shows the keys. Show each key next to its button.
- The next job appears at once. Saving happens behind it. Undo works for the last 20 actions.
- After a skip, one more key gives the reason. It can be ignored.
- Select several and act on all of them.

**Quick capture, for sites that block apps**
- One button opens the posting in his normal browser. He copies the page. A shortcut that works anywhere saves it to the right job, confirms with a small notification, and lines up the next one.
- It reads the clipboard only when he presses the shortcut. Never watch it in the background.
- Check that the text matches the job's company or title. If it doesn't, ask.

**Resume workbench**
- Every line can be accepted, edited in place, restored, or swapped for another true one. Drag to reorder.
- Unsupported words are marked as he types, with the fact beside them and one way to fix it.
- The page preview updates as he edits, and shows how full the page is.
- Requested skills light up as lines cover them. Skills he doesn't have are listed honestly and can't be added with a click.

**Why this score**
- Bars that add up to the number. Sliders for what matters to him, and the list visibly reorders.

**Pipeline and Today**
- Drag between stages, with a keyboard way to do the same thing. Dropping on Rejected asks nothing and offers undo.
- Today lists only what needs him, each with its action right there.

**Everywhere**
- `Cmd K` finds any job, company or action.
- Background work shows what it is doing and can be paused.
- Real empty states: what goes here and the one thing to do next.

## Generic check

Take a screenshot, open it, and check it against this list. If three or more are true, start that screen again.

- [ ] Purple, indigo or blue to violet gradients, glowing blobs, glass blur
- [ ] Cream background with a serif headline and a terracotta accent
- [ ] Near black background with one neon accent
- [ ] Everything in identical rounded cards with the same soft shadow
- [ ] A row of big number tiles across the top
- [ ] A small all caps label above every heading
- [ ] Inter, Geist, Space Grotesk, or an untouched component library theme
- [ ] Emoji or sparkle icons, a "magic" button, an icon in a tinted square beside every title
- [ ] Every section fading up as it appears
- [ ] Words like seamless, effortless, supercharge, unlock, elevate
- [ ] Three equal columns of feature blurbs
- [ ] You could change the logo and it would suit any other product

## Craft rules

- Choose one or two typefaces and say why they suit this app. Bundle the files and check their licenses. Use tabular figures wherever numbers line up.
- Density is a feature. Aim for at least 12 jobs visible on a 13 inch laptop.
- Use lines, space and alignment before boxes. A box should mean something.
- Color carries meaning: one for action, one for needs you, one for a problem. Never color alone.
- Motion only answers something he did, in under 200 ms, and respects reduced motion.
- Light and dark are both designed, not inverted.
- It should behave like a Mac app: real menus, standard shortcuts, remembered window size, right click where people expect it.
- Everything works from the keyboard with visible focus. Text contrast is at least 4.5 to 1.
- Write like a person. Buttons say what happens: "Skip job", not "Submit". Errors say what broke and what to do.

## The resume itself

The PDF matters more than any screen. Add a clean single column LaTeX style layout in the spirit of the well known "Jake's resume" template: name centered, ruled section headings, bold title with dates on the right, organization and place in italics below, tight bullets. Real selectable text in the right reading order, no tables or columns, standard section names, so applicant systems such as Workday can read it. Keep today's layout as a second option. Check it by reading the PDF back, and by looking at it.

## Deliver

- `design/mockups/index.html`, one local page linking all three, working offline
- Screenshots of each at 1440x900 and 1100x720, light and dark. Open them and fix what you see first
- After he picks: `docs/DESIGN-SYSTEM.md` with colors, type scale, spacing, each component's states and the voice, plus `web/src/theme.css` tokens

Then stop and let him choose.
