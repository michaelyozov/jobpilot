# Decisions

## New packages

| Package | Why | Used for |
|---|---|---|
| `fast-check` | Finds odd cases by trying many random ones, such as any order of skip, keep and undo | Tests only |
| `@axe-core/playwright` | Checks contrast, names and roles on every screen | Tests only |

`fast-check` 5 returns a promise from `fc.assert`. Always `await` it, or a failure isn't counted against its test.

## Choices

| Choice | Instead of | Why |
|---|---|---|
| Inbox layout | One at a time, Wall | The owner picked it |
| No component or animation library | A UI kit | Three screens don't need one |
| Logos from company websites | A logo service | A service would learn which companies he looks at |
| The font is bundled | A font service | Works offline and tells nobody |
| Undo copies in memory | Undo history in the database | Simple and exact. The cost is that a restart forgets it |
| Fact check allows harmless words | Blocking bad words | A block list always misses the next one. The cost is that some honest wording is refused, and then his own line is used |
| SQLite's built-in search (FTS5) | Searching text in the browser | Descriptions stay on the server, and 3,000 long ones answer in about a millisecond |
| A job closes after two complete looks without it, at least 30 minutes apart | Closing at the first miss | One broken download would close everything |
| An empty list counts as broken | Believing it | Wrongly closing every job is worse than keeping a few dead ones |
| Rate again two minutes after the last resume edit | After each edit | Edits save as he types, and every rating uses his Claude plan |
| Layout worked out from plain text | Keeping the page's HTML | Works for pasted text too, and no code from a website is ever shown |
| Sort and filter kept in the browser | In the database | It is only how one screen looks |
