# The quiet page: a bar that rests, a line length, room under the line, and Review in one move

**Status: accepted, 24 December 2026.** The owner's decisions "FW-05: A", "FW-06: A", "FW-07: B", "FW-08: B, default to the proposal in A", "FW-16: A" and "FW-09: A" on the decisions page of the focused writing review of 24 December 2026 (`docs/reviews/2026-12-24-focused-writing.md`) are recorded in stream #259. Slice F4 brings them. The names of the stored settings, how "never set" is told from "set", what counts as typing and as a pause, what brings the bar back by touch, how a line length applies in Midnight blue, where typing goes once "+ Add paragraph" is off the page, and when the foot of a draft speaks were left to the slice; they are decided here.

**Amended 25 December 2026 (slice Q1 of stream #259; the owner's answers "OQ-03: B" and "OQ-08: A"):** decision 20's "a launch into a stored Review opens no Lab" is replaced. The rule is now one: **wherever Review is entered outside focus mode, the Lab opens; focus mode is the page alone, whatever the view** (`ViewMode.opensLab`, asked by `setViewMode`, so the switch, the commands, the foot of the draft, the "Showing Write" note's Review and coming back from Skim all follow it). A launch into a stored Review opens the Lab beside the page, with the caret where the writer left off. One exception, decided here: at a launch on a phone (640 px and below) the Lab, which covers the page there, is not opened; the marks show and the Lab is one tap away in the bar. Choosing Review by hand on a phone opens it, as before (decision 24). A launch onto a finished draft opens nothing: its page shows as Write does (ADR 0065). The Lab's × still closes the Lab and leaves Review on; Review chosen again from the switch opens a Lab that was closed.

**Amended by the cut ([CUT.md](../CUT.md), removal 19):** the line length is no longer chosen. Every look is drawn at what was medium, 28.2 em (about 61 characters in Inter, 76 in Alegreya Sans); a stored `lineLength` is kept and read by nothing. Decisions 14 to 16 are the record of the choice.

**Amended by the cut ([CUT.md](../CUT.md), removal 24):** Skim view is gone: what decision 23 says of it, and “leaving Skim” under the rejected options, are the record. A stored `viewMode` of `skim` is no mode, and the app opens in Write.

## Context

While a draft was typed the nearest thing to the caret was a button and a line of five shortcuts (FW-05), the bar above kept 16 controls and three live numbers lit (FW-06), and past the first screen each new line was the last line of the window (FW-16). Focus mode took the bar away and put a notice, a count line and a dock back (FW-07). The text column held 76 to 82 characters a line (FW-08). When the last paragraph was done nothing led into reading it back: Review, the Lab and Read aloud were three doors (FW-09).

Three things were already there to build on: `src/typing-pause.js` (ADR 0049) holds whole-draft work until typing stops; the bar's size is one custom property (P7); and `leftOffChosen` (ADR 0067) showed how a default can change when every copy has stored the old one.

## Decisions

### Nothing under the line being written (FW-05)

1. **The hint line and "+ Add paragraph" are off the page.** The shortcuts stay on the selection toolbar, in the palette and in Settings (the tutorial draft, which had them too, went with the cut, removal 20).
2. **There is still somewhere to type after a draft's last block.** A draft always has a paragraph (deleting the last one leaves an empty one), Enter makes the next, and Enter in a table's last row or in a code block's last empty line leaves it, as before. Two things replace the button: a click or tap on the empty page under the text puts the caret at the end of the last block, or in a new paragraph when the draft ends in a rule, a table, a code block or a figure (`QuietPage.needsParagraphAfter`); and Down at the end of the last paragraph, when only rules follow it, makes that paragraph. Both are undone by Undo.

### The bar rests while you type (FW-06)

3. **Typing is an `input` in the page's text** (a paragraph, a heading, a table's cell), never the title box or any other field. A run of typing starts at its first key; **once it has lasted two seconds the bar rests** (`REST_AFTER_MS`), and **a pause of three seconds ends the run and brings the bar back** (`WAKE_AFTER_MS`). One key, or a second of typing, rests nothing. The clock is passed in (`QuietPage.rest`), as typing-pause's is.
4. **Resting is one class on the page's root, `wo-bar-resting`**, and the rest is the stylesheet's: the bar's controls go to no opacity and its colour and rule to none; the title and the nib stay, at half strength; a save status that needs the writer stays at full strength. Nothing is hidden from the keyboard or a screen reader: every control keeps its place in the Tab order and its name.
5. **It comes back at once** on a mouse move (one that goes somewhere: Chromium may send a move when the page shifts under a still mouse), the wheel, Esc, the palette's key, the focus moving into the bar, and a press anywhere outside the page's text. Other shortcuts (bold, a take) are typing still and leave it resting.
6. **By touch** there is no mouse: a tap anywhere outside the text (the dimmed title, the bar, the page's edge, the phone's own bar) brings it back, and so does the pause. While the bar rests by touch its controls take no press, so the tap that brings it back presses nothing the writer could not see. The phone's bar at the foot of the screen does not rest: it is where Format is, which is used while typing.
7. **Under reduced motion there is no fade**; the hiding still happens.
8. **The desktop app's window controls and drag region stay.** Where the bar is the title bar (ADR 0058) it is still the drag region, resting or not, and the frameless window's own minimise, maximise and close (`#minWinControls`) are left out of the fade.
9. **A switch in Settings › Writing, "Rest the toolbar while typing", on by default: `restBar` in the settings record.** A copy stored before this has no `restBar` and reads as on. This device only: not in the account's goals, in no export.

### Focus mode shows only the page while typing (FW-07)

10. **Focus mode opens with no notice.** `FocusView.enterToast` and its three wordings are removed; "Leave focus ×" is in its corner on entry, which says the way out by touch as well. Leaving still says "Toolbar back".
11. **In focus mode the first key rests the count line, the view icons, "Leave focus", the dock and the target's hairline**, with the same class and the same ways back as the bar. It does not follow the switch of decision 9: the owner's choice for focus mode has no switch. The frameless window's controls stay there too.
12. **Focus mode's dock shows no number on the Lab or Overflow, in any view.**
13. **"Dim all but" starts on the paragraph, and `focusDimChosen` says the choice was used.** As with `leftOffChosen` (ADR 0067, decisions 6 and 7): every copy has stored `focusDim: 'off'` whether or not the writer ever met the choice, so `focusDimChosen` is a new boolean in the settings record, set the first time the choice in Settings › Writing is used. Without it a stored `off` reads as the paragraph; a stored paragraph or sentence was always a choice and is kept. No migration. A writer who chose a dimming and then chose "Nothing" again before this version gets the paragraph once; one use of the choice settles it. This device only, as ADR 0049 has it.

### Line length (FW-08)

14. **"Line length" in Settings › Appearance: narrow, medium, wide; `lineLength` in the settings record, medium unless chosen.** The text column is set in ems of the page's text, so the measure follows the text size: medium 28.2 em (536 px at 19 px, about 70 characters of Charter), narrow 25.2 em (about 62). (The review's "about 33 em" is the same 535 px counted in 16 px ems.) Wide is the sheet as it was, 740 px, about 80 at the usual size. One attribute on the root, `data-measure`.
15. **Every writer starts on medium**, those updating included: the owner chose the proposal of FW-08 A as the default, and a line length was never stored before, so there is nothing to tell apart. Wide is one choice away.
16. **In Midnight blue the column is counted in characters, and 65 stays its medium.** Its own measure is already inside "about 70" and is the theme's design; narrow is 62 characters there and wide is 80. So the default changes nothing in Midnight blue. *(Midnight blue was removed by the cut, removal 16: [CUT.md](../CUT.md).)*
17. **Print keeps its own measure** (F5, `src/styles/print.css`): the rules are for the screen only.

### Room under the line (FW-16)

18. **The page's scroll area ends with two-fifths of the window's height below the last block** (in place of 96 px), and **typing in the draft's last block, the caret's line is kept above that band** (`QuietPage.roomScroll`): lifted when it falls into it, left alone otherwise, so the page is kept off the bottom edge and never held in place. No setting.
19. **Typewriter scrolling is left to hold the line its own way** (ADR 0049): where it is on, the room's scroll does nothing and its three-fifths of padding stands. Focus mode with typewriter scrolling turned off gets the room as the ordinary page does.

### Review is one move, offered at the foot (FW-09)

20. **Choosing Review opens the Lab beside the page**: from the view switch (the bar's and More's), its commands and shortcut, and the foot of the draft (`chooseViewMode`). Write and Edits close it, as they did. The Lab's own button still shows Review as it opens. The Lab's × closes the Lab and leaves Review on; a launch into a stored Review opens no Lab. In focus mode, which shows the page alone, choosing Review (its three dots, the shortcut) shows the marks and opens nothing: the Lab is opened from the dock.
21. **The Lab has "Back to writing"**: Write, the Lab closed, the marks hidden and the caret back where it was (ADR 0067's kept place).
22. **The foot of a draft, where the hint line was, says "342 words · 2 minutes to read" and "Read it back: Review (7 things worth a look) · Read aloud · Outline".** It says nothing until the draft has 40 words (`FOOT_FROM_WORDS`): a few sentences, something to read back. It is worked out with the other counts, on a pause in typing and never per key, so in Write, where the bar's buttons carry no number (ADR 0067), this is where the count of findings is said. Read aloud and Outline are the Tools menu's own.
23. **Where the foot is not shown**: in focus mode and Skim view (the page's foot never was), on a finished page, which has its own line (ADR 0065), and on paper.
24. **On a phone Review opens the Lab as its button does**, over the page; a card chosen there folds it to one card above the bar (F2), and "Back to writing" is in its header.

### What is stored

Three new fields in the settings record, all on this device only, none in the account's goals, the working `.md`, an export or a sync: `restBar` (boolean), `lineLength` (`narrow`, `medium`, `wide`) and `focusDimChosen` (boolean). `focusDim`'s default is now `paragraph`. Nothing is sent.

## Considered options

- **Hide the resting controls from the Tab order (`visibility: hidden`).** It would be simpler to style and safer by touch, but the owner's choice keeps them in the Tab order, and a control that Tab cannot reach while the hands are on the keyboard is the one case where the bar is wanted without the mouse.
- **Rest on a timer from the first key.** A single key would rest the bar two seconds later, with nobody typing. The rest is taken on a key, once the run is two seconds old.
- **Rewrite `focusDim` in storage at the first boot of this version.** Refused as in ADR 0067: it writes a guess where it can no longer be told from a choice.
- **Make Midnight blue's medium 70 characters.** It would change the theme's own design for every writer of it to match a number the theme already sits beside.
- **Open the Lab in `setViewMode` itself.** Every internal change of view (leaving Skim, the tutorial's Edits, the Lab asking for Review) would open or close panels; the one move is the writer's choosing, so it is where the writer chooses.
- **Show the foot line from the first word.** A line of counts under a first sentence is the chrome FW-05 took away.

## Consequences

- A writer who types for two seconds sees the title and the page. A writer who never moves the mouse gets the bar back after three seconds of thought, or with Esc.
- Journeys that type for long and then look at the bar must bring it back first (a mouse move does; Playwright's `click` moves the mouse).
- Every writer's page is narrower after updating, in the four paper themes, until they choose Wide.
- A writer who had not chosen a dimming sees all but the paragraph dimmed in focus mode.
- Tests that pressed "+ Add paragraph" press Enter or click under the text.
