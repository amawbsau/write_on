# See which view is on, change it in one tap, and have less in the bar

Status: framing (begun 2 January 2027). From item 8 of [the polish list](../polish/pitch.md), which has the owner's words in full.

## Problem
Not settled. A guess to correct, from what the owner has said: on a phone they wanted to change view, and "tapping on 'More' on the phone doesn't feel intuitive". Nothing on the page said which view was on, so in Review a note that stayed in sight looked broken. On the iPad on its side the opposite is wrong: "lots of things in the menu bar".

![The bar today at four widths, and the phone with More open](today.png)

## Appetite
To be set by the owner, before any solution.

## Notes
What the built page shows today (Chromium, 2 January, `main` at #464):

- **At 1366 px the bar has 15 controls:** Library, the nib, the title, Write, Edits, Review, the word count, Lab, Overflow, Sources, Source, Tools, focus mode, Settings, File.
- **The view switch is in the bar only from 1280 px up.** From 641 to 1279 px it is inside More, and on a phone in More at the foot. At those widths nothing on the bar names the view that is on.
- **The word count is 7 px from the view switch and 4 px from the divider** on its right.
- **The counts** beside Lab, Overflow and Sources show in Edits and Review, 0 included; Lab's is muted, the others in the highlighter.
- **Choosing Review already opens the Lab**, and opening the Lab shows Review (ADR 0068, decision 20), so the two controls overlap.
- **The bar already rests** after two seconds of typing and comes back after a pause of three (ADR 0068). What is crowded is the bar at a pause, not while typing.
- On a phone the foot has five words (Library, Overflow, Lab, Format, More), each a 44 px target; the top bar has only the nib and the title.
- **His tool** (Jason Fried's) had three dots at the top centre and a click on the count line, both turning the marks on or off. The app once had one dot per view, in Midnight blue only.

To decide in the next sitting, not now: where the view switch goes, what leaves the bar and for where, Source's name, whether a 0 is shown.

**Taken by default:** mock-ups use the app's own sample draft, not one of the owner's.
