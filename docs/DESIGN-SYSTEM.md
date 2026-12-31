# Design system

Paper, ink and a highlighter. **Yellow means one thing: do or read this next.** The values are at the top of `web/src/style.css`.

## Colors

| Name | Light | Dark | For |
|---|---|---|---|
| `--bg` | `#fff` | `#262624` | Page |
| `--side` | `#f3f3f0` | `#1e1e1c` | Sidebar, hover |
| `--ink` | `#1c1c1a` | `#f0efea` | Text |
| `--soft` | `#5f5f59` | `#b3b2aa` | Second text |
| `--line`, `--edge` | `#e2e2dc`, `#8b8b84` | `#3d3d3a`, `#7b7b74` | Dividers, input borders |
| `--go` | `#ffd12e` | same | The main button and where you are |
| `--wash` | `#fff3bf` | `#4a4220` | Chosen row or option |
| `--mark` | `#ffe88a` | `#6b5a12` | Lines to read |
| `--bad` | `#a3241a` | `#ffa79c` | Problems |

## Type and space

Instrument Sans. 30 page title, 26 job title, 19 and 16 headings, 15 text, 13 small. Rows are 48 px and group headings 30 px. `web/src/list.ts` uses the same two numbers, so change both.

## Pieces

- **Main button:** one per screen, yellow, with its key on it. Everything rare goes under `•••`.
- **Logo:** always on white, in a fixed box. Without one, a letter whose color comes from the company name.
- **Match:** three bars and words. Solid is a real rating, outlined is a guess.
- **Sort and filter:** plain menus at the top of the list. Each choice shows how many jobs it would leave. The last choice is remembered in the browser.
- **Job post:** at most 68 characters wide, with its own headings and lists. Words searched for are marked.
- **Message:** says what happened, with Undo. 7 seconds, or 12 for a problem.
- **Line:** text that becomes a box when clicked. Enter saves, Escape puts it back.
- **States:** every list has an empty, loading and problem version that says what to do.

## Motion

A skipped job slides away in 160 ms. Nothing slides if the computer asks for less motion.

## Voice

Plain and short. Say which company and what to do. No scores out of 100, "tailoring", "screening" or "pipeline", and no em dashes. Never say an application was sent: the user sends it.
