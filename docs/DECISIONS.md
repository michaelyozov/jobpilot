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
