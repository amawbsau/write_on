# See which view is on, change it in one tap, and have less in the bar

Status: shaping (framed 2 January 2027). From item 8 of [the polish list](../polish/pitch.md), which has the owner's words in full.

## Problem
On a phone the owner wanted to change view, and "tapping on 'More' on the phone doesn't feel intuitive". Nothing on the page said which view was on, so in Review a note that stayed in sight looked broken. The view being hidden is the problem (the owner, 2 January). The iPad's full bar, "lots of things in the menu bar", comes second: thinning it makes the room.

![The bar today at four widths, and the phone with More open](today.png)

## Appetite
Medium: 2 or 3 briefs, and about an hour of the owner's time in all, choosing between mock-ups included. Set by the owner on 2 January, before any solution. Small would have left the iPad's bar as full as it is.

## Approaches, to choose between
Mock-ups on the built page, with the sample draft. In all three the bar is thinner: Source, focus mode and Settings are in Tools, a count of 0 isn't shown, the counts are one colour, and the word count has room round it.

![The phone: today, and three ways](views-phone.png)

![The bar at three widths](views-wide.png)

- **A. The switch, always there.** One tap, and the view that is on is always named. Gives up title room: on a 384 px phone the title has 141 px, not 305, and on an iPad upright the word count goes into More.
- **B. One button, named.** Always named, with a line on what each view shows. Two taps, not one. The cheapest: about one brief.
- **C. Three dots.** One tap and the quietest, nearest to Jason Fried's. Says which is on only to someone who has learnt the order.

## Answers
- **The owner, 2 January:** what goes wrong most is that the view is hidden; the appetite is Medium; pressed in the past week: Lab, Overflow or Sources. Source and the word count were offered and not chosen; Tools, Settings and focus mode could be added and were not.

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

To decide: which approach, what leaves the bar, Source's name.

**Taken by default:** mock-ups use the app's own sample draft, not one of the owner's.
