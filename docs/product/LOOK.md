# How Workterm looks

Open `product/design/index.html` to click through all three. If it is empty, run `npm run design` in `product` first, while online.

## What I studied

Fourteen sites, looked at on 30 December 2026. The pictures stay on this computer, because they belong to other people. LinkedIn isn't among them, because its rules forbid automatic visits. The layout follows the description you gave.

| Site | What it does well |
|---|---|
| Apple, MacBook Air | One huge line, one picture, one price. Nothing competes |
| Apple Jobs | Filters stay in one plain column, and results are only text |
| Linear | A dark page where only the work in progress is bright |
| Stripe Jobs | Two weights and one color carry a long list |
| Airbnb | Gray shapes hold the page still while it loads |
| Things | Lots of air around one small thing |
| Notion | Black buttons, so color is left for content |
| Craft | Shows the real product before it explains anything |
| Raycast | A few words, all of them concrete |
| GitHub | Green means go, everywhere |
| Shopify careers | Real people instead of drawings |
| Monocle | Rules and columns do the work of boxes |
| Canada.ca | Plain words. Ugly, but nobody gets lost |
| Arc | A goodbye page written like a letter |

## Point of view

A stressed student should feel that someone tidy got here first. The job is the loudest thing on the page, and we are the quietest. Color belongs to the company, so each page feels like a place and not a form. Nothing is claimed without showing where it came from. There is always one clear next thing to do.

## Three designs, one layout

| | Feels like | Good at | Bad at |
|---|---|---|---|
| **Daylight** (picked) | White sheets, pine green, a sturdy newspaper sans | Balance: 12 jobs on a laptop, and room to read | Least unusual of the three |
| **Timetable** | A printed schedule. Ruled lines, square corners, condensed type | Speed: 14 jobs on a laptop | Can feel strict |
| **Evening** | Big friendly headlines, plum, lots of space | Calm, one job at a time | Shows only 8 jobs |

## Switching

- Everything is in `product/web/theme/`. Each design is one short file of names: colors, type sizes, corners, row height.
- To change the design for everyone, edit one word in `product/web/lib/brand.ts`.
- To compare inside the real app, use Settings, then Look.
- `base.css` builds every part from those names. A test fails if a color or a font size is written anywhere else.

## Rules the parts follow

- **Company color:** only the hue comes from the logo. Lightness is ours, so text stays readable. Black, white, gray and yellow logos get a neutral page.
- **Two weights** on a screen. Size does the rest.
- **State is never only a color.** Full circle, half circle and empty circle, each with words.
- Movement only answers a click, in under 200 ms, and turns off when the computer asks for less motion.

## Fonts and icons

Schibsted Grotesk, IBM Plex Sans, Bricolage Grotesque and Figtree are under the SIL Open Font License. Lucide icons are under the ISC license. All are bundled, so nothing loads from another company.
