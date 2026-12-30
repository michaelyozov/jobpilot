# Quick start fixes, in plain words

## Work permission questions

Before, the app looked for words like "visa" and "eligible" and guessed. That turned "Do you require a visa?" into "Yes". Now it only answers whole questions it fully knows, for a country you listed.

```
question -> clean up -> matches a known question in full? -> country you listed? -> answer
                                  | no                            | no
                                  v                               v
                             leave blank                     leave blank
```

The alternative was adding more words to avoid. That fails on the next phrasing nobody thought of. This way, a new phrasing gives a blank, which costs you a click and not a false legal statement.

## Places

Before, "Ontario" had to appear in the text, so "Toronto, ON" didn't count. Now each location is read into city, province and country, then compared.

```
"Markham, ON" -> city Markham, province Ontario, country Canada
search "GTA"  -> is Markham in the GTA set? -> yes
```

The tricky part is shared names. Aurora is in Ontario, Illinois and Colorado, so the app uses the rest of your search to decide. If a location is too vague, like "Canada", the job stays and is marked.

## Daily tailoring limit

Before, each job was tailored as soon as it scored high enough, so early jobs used up the limit. Now the app waits until scoring is finished, sorts by score, and spends the limit from the top.
