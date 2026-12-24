# Focused writing review of Write_On, December 2026

This review follows one journey through Write_On at commit `bd8b2f7` (main, 24 December 2026): starting the app, typing a piece, reviewing it and publishing it, judged for focus, enjoyment and how well each step leads to the next. It was asked for by the owner as a second review after the full usability and accessibility review of 23 December (`docs/reviews/2026-12-23-full-review.md`, stream #259). It does not repeat what that review found or what the owner has already decided there: small touch targets (ED-10), the tablet bar (ED-11), Settings on a phone (ED-12), the top bar's text size (ED-13), the Publish form's words (ED-15), the right-click menu (ED-16), Tab stops and headings (ED-07, ED-09), the hosted Publish tab (HO-12, HO-13) and focus mode's typewriter scrolling (EN-06) are mentioned by id where the journey meets them and left alone. This review is about sequence, pacing, emphasis, defaults and words: what is shown when.

## How it was reviewed

- **The app.** The committed `write_on.html`, served from a local HTTP server and driven in Chromium with Playwright. The first launch was run with the tour on; later steps with it off. Nothing under `src/`, `server/`, `electron/` or `tests/` was changed.
- **The writer.** Someone who knows writing and has never seen this app.
- **The piece.** A 342-word essay written for the review, "The case for the slow walk": a title, three headings and six paragraphs, typed into a new draft key by key.
- **The journey.** (1) First launch, and a later day with three drafts. (2) + New, the title, a sentence, a paragraph, a heading, the rest; the three views; focus mode. (3) The Lab, a finding back to its words, "Try a shorter take", "Ghost these", the stats popover, Read aloud's bar. (4) Publish… (both tabs), File › export to Word, Copy as Markdown, Mark as finished.
- **Sizes.** The whole journey at 1440 × 900 with a mouse and keyboard. Starting, + New, typing and the Lab at 820 × 1180 and 390 × 844 with touch. Light, warm paper throughout; Dark, midnight blue for the bar, the page and focus mode at 1440.
- **Measured.** Steps and response times with `design-review/tools/flow-cost.mjs` (three flow files, kept with the review's scripts). Seconds for a person are estimates from the keystroke-level model (1.35 s to decide, 1.1 s to point, 0.2 s to click, 0.4 s to move a hand to the keyboard, reading at 250 words a minute) and are marked as estimates.
- **Standards.** Nielsen's ten heuristics, WCAG 2.2 AA, ISO 9241-110:2020 and the design-review principles (cited by id). Severities P1 to P4 as in the usability-review standards, plus E for an enhancement that is not a fault. Option sizes: S under a day, M a slice, L more than a slice.
- **Pictures.** Every finding has a screenshot of today's state with the fault outlined in red, taken at twice the screen's resolution (three times on the phone). Every recommendation but one has a mock-up, made by driving the real app to the state and changing its page in place, so the type, colours and spacing are the app's own. Mock-up callouts are dark chips; a caret is drawn in where a headless screenshot has none.

## The journey's cost, today and as proposed

| Stretch | Today | As proposed | Findings |
|---|---|---|---|
| First launch to the first typed word | 3 clicks (Skip tour, Library, + New), 4 screens, about 14 s (estimate, first tour card read); then 2 more clicks to close the Library and get the caret back. Slowest response 309 ms | 0 clicks: the caret is in the title of an empty page. About 2 s (estimate) | FW-01, FW-03 |
| A finished paragraph to its Lab finding, lit in the text | 2 clicks (Lab, the card), about 5 s, then a 58-word paragraph to read to find the 27-word sentence (about 14 s, estimate). Slowest response 51 ms | 1 click (Review): the Lab opens and the card's sentence is lit. About 3 s (estimate) | FW-09, FW-10 |
| "I'm done" to a Word file and a finished draft | 5 clicks (File, Word, Library, ✓, ×), about 13 s (estimate); a newcomer opens Publish… first and backs out, 2 more. Slowest response 17 ms | 3 clicks (Publish…, Word, Mark as finished), about 8 s (estimate) | FW-13, FW-15 |

The app itself is fast: nothing in the journey took longer than a third of a second to answer. The cost is in steps the writer has to find, not in waiting.

## Summary

16 findings and proposals: 2 at P2, 11 at P3, 1 at P4 and 2 enhancements. None blocks the journey. Two are real faults in what the Lab does to the text (FW-12, FW-11) and one hides the page on a phone (FW-03).

What works and should be kept: the page's type and its calm paper; saving without being asked; + New putting the caret in the title (ED-04, built yesterday); the Lab's plain sentences ("A long sentence: 27 words."); takes and ghosts as ways to change without losing; typewriter scrolling in focus mode; "Where you left off" when it is on; exports that answer in 17 ms.

### Pattern A. The tools come before the page

At each stage the app shows what it can do before it lets the writer do the one thing they came for. The first screen is a sample and a tour; a new draft is reviewed as it is typed; shortcuts sit under the caret; Publish and LinkedIn open on set-up forms.

| Finding | Severity | What |
|---|---|---|
| FW-01 | P3 | The first launch opens a sample draft in Review view under an eight-step tour, and a page of your own is three clicks away |
| FW-04 | P3 | A new draft starts in Review view, so the Lab's count climbs and marks appear while the first draft is being written |
| FW-05 | P4 | A line of five keyboard shortcuts and "+ Add paragraph" sit directly under the line being written |
| FW-06 | E | While typing, the whole top bar stays lit: 16 controls, three live numbers and the save status |
| FW-07 | P3 | Focus mode opens with a notice over the text and keeps counts and a dock on screen while you type |
| FW-13 | P3 | Publish… opens on a form for a Ghost blog's Admin API key; copying or saving a file is in another menu |
| FW-14 | P3 | The LinkedIn tab leads with a developer-app set-up; the post itself is below the fold |

### Pattern B. The next step is not offered

Each stage ends without pointing at the next. + New leaves the Library in the way; a draft reopens at its title; a finished draft says nothing about reading it back; a finding does not point at its sentence; a saved file does not lead to Finished.

| Finding | Severity | What |
|---|---|---|
| FW-02 | P3 | A draft reopens at its title with no caret; "You left off at" exists but is switched off |
| FW-03 | P2 | After + New the Library stays open: on a phone it covers the whole page, and the title is typed unseen |
| FW-09 | P3 | Nothing leads from writing into reviewing: Review, the Lab and Read aloud are three separate doors |
| FW-10 | P3 | A finding lights its whole paragraph and does not quote its sentence; on a phone the Lab covers the page |
| FW-15 | P3 | After an export the app says one line for 2.4 seconds; "Finished" is an unlabelled tick in the Library and answers with one word |

### Pattern C. A remedy changes more than it shows

The Lab's two one-click remedies act on the text in ways the writer cannot see or easily take back.

| Finding | Severity | What |
|---|---|---|
| FW-11 | P3 | "Try a shorter take" opens two identical rows with no word of what to do, and Esc leaves the take in the text |
| FW-12 | P2 | "Ghost these" on a filler finding ghosts "kind of" in "every kind of weather", leaving "in every weather" |

A rule for each, for new work: **the page first** (a place opens on the writer's own text, quiet, with anything to learn offered beside it); **every stage ends with the next** (after + New, after the last full stop, after a finding, after a save: say or show the next step where the eye already is); **a remedy shows what it changed and offers Undo**.

## The findings, by stage of the journey

### 1. Starting

#### FW-01: The first launch opens a sample draft in Review view under an eight-step tour, and a page of your own is three clicks away

**P3** · workflow · step: first launch: to the first typed word

A writer who opens Write_On for the first time sees a sample draft called "Settling Into the Right Words" with wavy underlines, dotted marks and a ghosted sentence, and a tour card of eight steps over its title. To write a word of their own they press Skip tour, Library and + New: 3 clicks and 4 screens (flow-cost), about 14 seconds with the first card read. The first card says "This is your draft. Write here" while it points at a draft the app wrote. Nothing on the screen says how to start a page.

![Write_On at first launch: a tour card reading Your draft, 1 of 8, over a sample draft with underlined phrases.](2026-12-24-focused-writing/fw-01-first-launch-1440.png)

*Today: the tour card (1) covers the title of a sample draft (3) that opens in Review view with its marks on (2).*

![The phone at first launch with the tour card over the sample draft.](2026-12-24-focused-writing/fw-01-first-launch-390.png)

*Today, on a phone: the tour card and the sample fill the screen; the Library is the only way to a new page.*

![Mock-up of the first launch as an empty page with a small line offering the tour and the sample draft.](2026-12-24-focused-writing/fw-mock-01-first-launch-after-1440.png)

*Proposed: an empty page with the caret in its title (1), in Write view (2), and the tour and the sample offered in one line (3).*

![Mock-up of the phone's first launch as an empty page.](2026-12-24-focused-writing/fw-mock-01-first-launch-after-390.png)

*Proposed, on a phone: the same empty page and the same one line above the bar.*

Falls short of: Nielsen H8 Aesthetic and minimalist design; Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks; ISO 9241-110 learnability; core-in-seconds; quiet-blank-slate; invest-in-first-run; cut-steps-from-core-flow.

Options:

- **A. A blank page first** (M) **recommended**. Open on an empty draft with the caret in its title, in Write view. Keep the sample draft in the Library. Offer the tour and the sample in one quiet line at the foot of the window ("New here? Take the tour · Open the sample draft"), which goes at the first keystroke.
- **B. Keep the sample, quieten it** (S). Open the sample in Write view, cut the tour to three steps (the page, Review, Publish…) and add "Start a page of your own" as the tour's first button.
- **C. Ask once** (S). Before anything else, two buttons on an empty page: "Start writing" and "Show me round first".

#### FW-02: A draft reopens at its title with no caret; "You left off at" exists but is switched off

**P3** · workflow · step: a later day: back to where I was · needs the owner

On a later day the app opens the last draft scrolled to its title, with no caret in the text. The 342-word essay's last line is a screen and a half down, so the writer scrolls and clicks before typing again. Settings › Writing has "Where you left off", which opens the draft at the last edit and shows the last line for a few seconds, and it works well, but it is off until found. It needs the owner because turning it on for everyone keeps each draft's place on the device by default.

![The essay reopened at its title with the top bar above.](2026-12-24-focused-writing/fw-02-returning-top-of-draft-1440.png)

*Today: the draft reopens at its title. The last words written are below the fold and nothing has the caret.*

![The essay reopened at its last paragraph with a faint line reading You left off at.](2026-12-24-focused-writing/fw-mock-02-returning-after-1440.png)

*Proposed: the app's own "Where you left off", on by default: the caret at the last word (1) and the last line shown for a few seconds (2).*

Falls short of: Nielsen H6 Recognition rather than recall; Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks; resume-where-left-off; golden-path-defaults; defaults-shape-behaviour.

Options:

- **A. On by default** (S) **recommended**. Turn "Where you left off" on for new and existing writers who have not set it; the switch stays in Settings. The place is already kept on this device only.
- **B. Offer it once** (S). Keep it off; the first time a draft of more than a screen reopens, show "Open drafts where you left off? Yes · Not now" at the foot of the window.
- **C. Caret only** (S). Restore the caret and the scroll position without the "You left off at" line.

#### FW-03: After + New the Library stays open: on a phone it covers the whole page, and the title is typed unseen

**P2** · interaction · step: a new piece: Library, + New, type

+ New puts the caret in the new draft's title but leaves the Library open. At 390 px the Library covers the whole page, so the title and the first paragraph are typed without being seen; the only sign is the row in the list changing. At 820 px it covers the title and the left half of each line. At 1440 px it stays beside the page, which sits off-centre, and closing it with × takes the caret out of the text (the focus goes to the body), so one more click is needed to carry on. That is 2 extra clicks on a desktop and typing blind on a phone.

![The phone showing the Library list over the whole screen after a new draft was typed.](2026-12-24-focused-writing/fw-03-library-stays-open-390.png)

*Today, phone: "Notes from the towpath" and 51 words have been typed. The Library (outlined) covers the page they went into.*

![The iPad with the Library over the left half of the page.](2026-12-24-focused-writing/fw-03-library-stays-open-820.png)

*Today, iPad upright: the Library covers the title and the start of every line being typed.*

![The desktop with the Library docked beside a new draft.](2026-12-24-focused-writing/fw-03-library-stays-open-1440.png)

*Today, desktop: the Library stays docked and the page sits off-centre until it is closed.*

![The phone showing the new draft's title and first paragraph.](2026-12-24-focused-writing/fw-mock-03-new-draft-library-closed-after-390.png)

*Proposed, phone: + New closes the Library, and the title and first lines are in view as they are typed.*

![The iPad showing the new draft with no Library over it.](2026-12-24-focused-writing/fw-mock-03-new-draft-library-closed-after-820.png)

*Proposed, iPad: the same; the page is whole.*

Falls short of: Nielsen H1 Visibility of system status; Nielsen H7 Flexibility and efficiency of use; WCAG 2.2 2.4.11 Focus Not Obscured (Minimum) (AA); WCAG 2.2 2.4.3 Focus Order (A); ISO 9241-110 conformity with user expectations; no-dead-ends-next-step; cut-steps-from-core-flow.

Options:

- **A. + New closes the Library** (S) **recommended**. On every width, + New (and choosing a draft) closes the Library and leaves the caret in the title. Closing the Library by × or Esc puts the caret back where it was.
- **B. Only where it covers the page** (S). Close it after + New at 960 px and narrower, where the Library floats over the page; leave it docked on a wide screen, but return the caret on close.

### 2. Typing

#### FW-04: A new draft starts in Review view, so the Lab's count climbs and marks appear while the first draft is being written

**P3** · workflow · step: writing: the first paragraphs

In the four paper themes a new draft starts in Review, the view that shows everything. While the 342-word essay was typed the Lab's badge went from 0 to 3 to 7 and "was wasted" gained a dotted underline as soon as the sentence was finished. The app is reviewing a sentence the writer has not yet reread. Midnight blue already starts in Write. Opening the Lab switches the view to Review by itself, and closing the Lab leaves Review on.

![The essay's last paragraphs with the Review button, the Lab badge reading 7 and the words was wasted outlined.](2026-12-24-focused-writing/fw-04-review-on-while-writing-1440.png)

*Today: at the end of a first draft, Review is on, the Lab says 7, and a phrase has been marked. All of it arrived during typing.*

![Mock-up of the page while typing with only the title left in the top bar.](2026-12-24-focused-writing/fw-mock-04-typing-after-1440.png)

*Proposed: the same moment of typing in Write view: nothing counted, nothing marked (3).*

![Mock-up of the page with the full top bar and no badges.](2026-12-24-focused-writing/fw-mock-04-typing-paused-after-1440.png)

*Proposed: when typing stops the bar returns; in Write the Lab and Overflow carry no numbers (2).*

Falls short of: Nielsen H8 Aesthetic and minimalist design; ISO 9241-110 suitability for the user's tasks; ISO 9241-110 user engagement; pull-not-push-counts; signals-true-and-rare; content-over-chrome; change-defaults-gently.

Options:

- **A. Write is where every theme starts** (S) **recommended**. New installs start in Write in every theme. In Write the Lab and Overflow buttons show no count. A writer who has chosen a view keeps it.
- **B. Review rests while you type** (M). Keep the default, but hold new marks and the badge until typing has stopped for a few seconds or the paragraph is left.
- **C. Start in Edits** (S). Start in Edits, which shows the writer's own takes and ghosts but none of the Lab's findings.

#### FW-05: A line of five keyboard shortcuts and "+ Add paragraph" sit directly under the line being written

**P4** · surface · step: writing: the first sentence

For the first screen of any draft, the nearest thing to the caret is not the writer's text: it is "+ Add paragraph" and a two-line hint of 5 shortcuts in 26 words ("Select text for + Take (Ctrl+/) · Ghost…"). It moves down with every new paragraph. Enter already adds a paragraph, and the same commands appear on the selection toolbar as soon as text is selected. The hint is hidden in focus mode and on touch devices, which shows the page works without it. The contrast and layout specs pass it; a rule that counts the words of chrome inside the page sheet would catch it.

![A new draft with one paragraph and, outlined beneath it, Add paragraph and a line of shortcuts.](2026-12-24-focused-writing/fw-05-hint-line-under-the-caret-1440.png)

*Today: one paragraph written. The outlined block is the next thing under the caret.*

![The page while typing, with the full top bar and the hint line under the text.](2026-12-24-focused-writing/fw-mock-04-typing-before-1440.png)

*Today, while typing the third paragraph (caret drawn in): the hint, the button and the paragraph handles surround the line.*

![Mock-up of the page while typing with no hint line.](2026-12-24-focused-writing/fw-mock-04-typing-after-1440.png)

*Proposed: nothing under the line being written (2).*

Falls short of: Nielsen H8 Aesthetic and minimalist design; ISO 9241-110 suitability for the user's tasks; content-over-chrome; help-that-melts-away; earn-its-place; epicenter-design.

Options:

- **A. Take both away** (S) **recommended**. Remove the hint line and "+ Add paragraph" from the page. The shortcuts stay on the selection toolbar, in Ctrl+K and in the tutorial draft. FW-09 proposes what the foot of a draft should say once there is something to read back.
- **B. Only on an empty draft** (S). Show the hint while the draft has no words, and take it away at the first keystroke.
- **C. Only "+ Add paragraph" goes** (S). Keep the hint; remove the button, since Enter does the same.

#### FW-06: While typing, the whole top bar stays lit: 16 controls, three live numbers and the save status

**E** · surface · step: writing: a paragraph

This is an enhancement, not a fault. Outside focus mode the bar keeps all 16 of its controls at full strength during typing, and three of them change as you type: the word count, the Lab's badge and "Saved just now". Focus mode removes the bar but has to be found (an icon with no word beside it, or Ctrl+Shift+M) and then left again to reach anything. The proposal is that the ordinary page behaves like a quiet page without a mode: the bar fades to the title while keys are being pressed and returns when typing stops or the mouse moves.

![The top bar outlined above the essay's first lines.](2026-12-24-focused-writing/fw-06-top-bar-while-typing-1440.png)

*Today: the bar during typing. Words, Lab and Overflow counts and the view switch are all live.*

![The page while typing with the full top bar.](2026-12-24-focused-writing/fw-mock-04-typing-before-1440.png)

*Today: the whole window while the third paragraph is typed.*

![Mock-up: the page while typing, the bar faded to the draft's title.](2026-12-24-focused-writing/fw-mock-04-typing-after-1440.png)

*Proposed: while keys are being pressed the bar fades to the title (1).*

![Mock-up: the full bar returned after a pause.](2026-12-24-focused-writing/fw-mock-04-typing-paused-after-1440.png)

*Proposed: stop typing or move the mouse and the bar is back (1).*

Falls short of: Nielsen H8 Aesthetic and minimalist design; ISO 9241-110 suitability for the user's tasks; ISO 9241-110 controllability; content-over-chrome; obvious-easy-possible; one-dominant-lead.

Options:

- **A. The bar rests while you type** (M) **recommended**. After about two seconds of typing the bar's controls fade out and only the title stays, dimmed. Any mouse movement, a pause of a few seconds, Esc or Ctrl+K brings it back at once. Controls stay in the tab order. Off under reduced motion only for the fade, not the hiding; a switch in Settings › Writing.
- **B. Dim, do not hide** (S). Keep every control but drop the bar to about 40% strength while typing.
- **C. Enter focus mode by itself** (M). After a set number of words typed without a pause, go into focus mode and say so once.

#### FW-07: Focus mode opens with a notice over the text and keeps counts and a dock on screen while you type

**P3** · surface · step: writing: focus mode

Ctrl+Shift+M takes the bar away, then puts four things back: "342 words · 0 min · +342 added · Saved" at the top left, "Leave focus ×" at the top right, a dock at the foot ("Library · Lab 7 · Overflow 0 · Ctrl+K") and, for a few seconds, a dark notice "Focus mode: Esc leaves" in the middle of the lower page. The Lab's count is still shown in the one mode meant for writing only. In Midnight blue the title scrolls under the corner icons. Typewriter scrolling works: the line holds about two-fifths down. Dimming to the paragraph exists but is off.

![Focus mode with a word count top left, Leave focus top right, a notice and a dock at the foot.](2026-12-24-focused-writing/fw-07-focus-mode-chrome-1440.png)

*Today: focus mode just entered. The outlined notice, dock, count and Leave button share the screen with the paragraph being written.*

![Midnight blue focus mode with icons in the corners and a notice at the foot.](2026-12-24-focused-writing/fw-mock-05-focus-midnight-before-1440.png)

*Today, Midnight blue: the same four corners as icons, and the text running under the top ones.*

![Mock-up of Midnight blue focus mode showing only text, earlier paragraphs dimmed.](2026-12-24-focused-writing/fw-mock-05-focus-midnight-after-1440.png)

*Proposed, Midnight blue: while typing only the page shows (1), the paragraph in hand stays lit (2), the corners return with the mouse (3).*

![Mock-up of focus mode in the light theme showing only text.](2026-12-24-focused-writing/fw-mock-05-focus-light-after-1440.png)

*Proposed, Light warm paper: the same.*

Falls short of: Nielsen H8 Aesthetic and minimalist design; ISO 9241-110 suitability for the user's tasks; content-over-chrome; pull-not-push-counts; golden-path-defaults.

Options:

- **A. Only the page while typing** (S). In focus mode the corners and the dock fade out while keys are being pressed and return on mouse movement. The entry notice goes; "Leave focus" in the returned corner says the same. The dock drops the Lab's count.
- **B. A, and dim by default** (S) **recommended**. As A, and "Dim all but" starts on the paragraph for new installs, since focus mode is where it is wanted.
- **C. Keep the corners, drop the notice** (S). Remove the notice and the Lab count only.

#### FW-16: Outside focus mode the line being written rides the bottom edge of the window

**P3** · interaction · step: writing: past the first screen

Once a draft is longer than the window, each new line appears as the last line of the window, hard against its edge, with nothing beneath it. The writer looks at the bottom of the screen for the rest of the session. Typewriter scrolling (EN-06, built yesterday) fixes this in focus mode only. The ordinary page needs less than that: room under the last line.

![The essay scrolled so the line being written touches the bottom edge.](2026-12-24-focused-writing/fw-16-writing-line-on-the-bottom-edge-1440.png)

*Today: the last line of the essay, just typed, is the last line of the window.*

![Mock-up with the last line a little below the middle of the window.](2026-12-24-focused-writing/fw-mock-06-writing-line-off-the-bottom-after-1440.png)

*Proposed: the line being written keeps clear of the bottom edge, with space under it.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks; epicenter-design; golden-path-defaults.

Options:

- **A. Room under the line** (S) **recommended**. Give the page's scroll area about 40% of the window's height below the last block, and keep the caret's line above that band when typing at the end. No setting.
- **B. Typewriter scrolling everywhere** (S). Let Settings › Writing's "Typewriter scrolling" apply outside focus mode too.

#### FW-08: The page sets 76 to 82 characters a line at the default size; Midnight blue sets 65

**E** · surface · step: writing: reading back a paragraph

This is a preference, not a fault. At the default 19 px Charter the text column is 610 px wide and the essay's lines measured 76, 78 and 82 characters. That is inside the 45 to 90 the design-review principle allows and outside the 45 to 75 most typography guides give for continuous reading; the app's own Midnight blue theme chose 65. A column of 535 px gives about 69 characters and one more line in every five.

![A paragraph of the essay outlined, with a marker reading 82 characters on this line.](2026-12-24-focused-writing/fw-08-measure-80-characters-1440.png)

*Today: the outlined paragraph's first line holds 82 characters.*

![Mock-up of the same page with a narrower text column.](2026-12-24-focused-writing/fw-mock-14-measure-70-characters-after-1440.png)

*Proposed: the same page with a 535 px column, about 69 characters a line.*

Falls short of: Nielsen H8 Aesthetic and minimalist design; ISO 9241-110 suitability for the user's tasks; body-text-size-leading-measure; decide-instead-of-preferences.

Options:

- **A. Narrow the column to about 70** (S) **recommended**. Set the text column in the paper themes to about 33 em (535 px at 19 px), so the measure follows the text size.
- **B. Let the writer choose** (S). A "Line length" choice in Settings › Appearance: narrow (about 62), medium (about 70), wide (today's).

### 3. Reviewing

#### FW-09: Nothing leads from writing into reviewing: Review, the Lab and Read aloud are three separate doors

**P3** · workflow · step: reviewing: from the last full stop to the first finding

When the last paragraph is done the page offers no next step. Reading it back is spread over three controls: Review in the view switch (marks on the page, no list), the Lab (the list; it turns Review on by itself, and leaves it on when closed), and Tools › Read aloud and Outline & reorder. A newcomer cannot tell from their names that Review and the Lab are two halves of one thing. Getting from a finished paragraph to a finding lit in the text takes 2 clicks (flow-cost: 51 ms slowest response), then reading.

![The finished essay with the view switch, the Lab button and the Tools menu outlined.](2026-12-24-focused-writing/fw-09-three-doors-to-reviewing-1440.png)

*Today: the draft is finished. The ways to read it back are in three places in the bar (1, 2, 3) and none is suggested.*

![Mock-up: under the last paragraph, a line reading 342 words, 2 minutes to read, Read it back: Review, Read aloud, Outline.](2026-12-24-focused-writing/fw-mock-07-write-to-review-1-foot-of-draft-1440.png)

*Proposed, 1 of 2: the foot of the draft gives the count, the reading time and the ways to read it back.*

![Mock-up: Review selected, the Lab open beside the page with one sentence lit.](2026-12-24-focused-writing/fw-mock-07-write-to-review-2-review-opens-the-lab-1440.png)

*Proposed, 2 of 2: Review turns the marks on and opens the Lab in one move (1); "Back to writing" undoes both (4).*

Falls short of: Nielsen H6 Recognition rather than recall; Nielsen H4 Consistency and standards; ISO 9241-110 self-descriptiveness; ISO 9241-110 learnability; no-dead-ends-next-step; one-home-for-each-thing; few-top-level-places; job-beginning-middle-end.

Options:

- **A. Review is one move, offered at the foot** (M) **recommended**. Choosing Review opens the Lab beside the page; choosing Write closes it and hides the marks; the Lab has "Back to writing". The foot of the draft, where the shortcut hints are today, says "342 words · 2 minutes to read. Read it back: Review (7 things worth a look) · Read aloud · Outline".
- **B. Only join Review and the Lab** (S). Review opens the Lab, Write closes it. No line at the foot.
- **C. Only the line at the foot** (S). Add the line; leave the switch and the Lab as they are.

#### FW-10: A finding lights its whole paragraph and does not quote its sentence; on a phone the Lab covers the page

**P3** · interaction · step: reviewing: a finding leads to its words

The first card reads "¶ 3 · A long sentence: 27 words." Clicking it lights all four sentences of the paragraph (58 words), and the writer has to count words to find the one meant. Filler and passive cards do quote their words; the long-sentence card does not. At 390 px the Lab fills the screen, so tapping the card changes nothing the writer can see: the paragraph is behind the sheet.

![The Lab's first card outlined, and beside it a whole paragraph highlighted.](2026-12-24-focused-writing/fw-10-finding-lights-whole-paragraph-1440.png)

*Today: the card says 27 words; the page lights a paragraph of four sentences.*

![The phone with the Lab's cards filling the screen.](2026-12-24-focused-writing/fw-10-finding-on-phone-covers-page-390.png)

*Today, phone: the card has been tapped. The page it points at is behind the Lab.*

![Mock-up: one sentence highlighted and the Lab card quoting its first words.](2026-12-24-focused-writing/fw-mock-07-write-to-review-2-review-opens-the-lab-1440.png)

*Proposed: the sentence alone is lit (2) and the card quotes it (3).*

![Mock-up of the phone with a highlighted sentence and one finding card with Next.](2026-12-24-focused-writing/fw-mock-08-finding-on-phone-after-390.png)

*Proposed, phone: the Lab folds to one card above the bar; the sentence is lit in the page above it.*

Falls short of: Nielsen H6 Recognition rather than recall; Nielsen H1 Visibility of system status; ISO 9241-110 self-descriptiveness; highlight-what-changed; no-dead-ends-next-step; manage-where-shown.

Options:

- **A. Quote and light the sentence** (M) **recommended**. A long-sentence card quotes the sentence's first dozen words, and choosing it lights that sentence only. On a phone, choosing a card folds the Lab to one card above the bar ("1 of 7", the remedy, Next, All 7) with the page and the lit sentence above it.
- **B. Desktop only** (S). Quote and light the sentence; leave the phone's sheet as it is.
- **C. Phone only** (M). Build the one-card strip; leave the cards' words as they are.

#### FW-11: "Try a shorter take" opens two identical rows with no word of what to do, and Esc leaves the take in the text

**P3** · interaction · step: reviewing: acting on a finding

The button makes a take of the sentence and opens the takes list showing the same sentence twice, both rows cut off at the same words; nothing says the second is a copy to shorten, and the caret is not in it (the focus is on the page's body). The paragraph breaks into three lines while the list is open. If the writer backs out with Esc, the take stays: the sentence keeps a wavy underline, the draft has an open take of two identical sentences, and Publish… then says "1 thing still open".

![The takes list with two rows that both read There is a heron that stands on the same.](2026-12-24-focused-writing/fw-11-shorter-take-two-same-rows-1440.png)

*Today: "Try a shorter take" was pressed. Two rows show the same words and nothing has the caret.*

![The paragraph with one sentence underlined with a wavy line after the list was closed.](2026-12-24-focused-writing/fw-11-take-left-behind-after-esc-1440.png)

*Today: after Esc the sentence is still a take of two identical sentences (outlined).*

![Mock-up of the takes list with an instruction, a 27-word original and a 16-word copy being edited.](2026-12-24-focused-writing/fw-mock-09-shorter-take-after-1440.png)

*Proposed: the list says what to do (1), the copy is open with its word count (2), and Cancel removes the take (3).*

Falls short of: Nielsen H3 User control and freedom; Nielsen H5 Error prevention; Nielsen H10 Help and documentation; WCAG 2.2 2.4.3 Focus Order (A); ISO 9241-110 self-descriptiveness; ISO 9241-110 use error robustness; say-what-happened-next; recover-dont-warn; automation-narrow-visible.

Options:

- **A. Open the copy for rewriting, and let Cancel undo it** (M) **recommended**. The list says "Shorten the copy. The first stays as it is until you keep one." The caret is in the copy, each row shows its word count, the buttons are "Keep the shorter take" and "Cancel". Esc or Cancel with the copy unchanged removes the take.
- **B. Only clean up after Esc** (S). A take whose options are identical is removed when its list closes.

#### FW-12: "Ghost these" on a filler finding ghosts "kind of" in "every kind of weather", leaving "in every weather"

**P2** · trust · step: reviewing: acting on a finding

The Lab reported "Filler: basically, kind of, really" for a paragraph whose words were "a man who paints the same bridge in every kind of weather". There "kind of" is not filler. One click on "Ghost these" ghosted all three at once, and the sentence now reads "in every weather". No message follows and no Undo is offered; the count went from 342 to 338. A writer who trusts the button has a broken sentence that exports that way. Reproduce: type that sentence, open the Lab, press Ghost these on its card.

![The Lab with a filler card naming basically, kind of and really.](2026-12-24-focused-writing/fw-12-filler-kind-of-before-1440.png)

*Today: the outlined card lists "kind of" as filler in a paragraph that says "every kind of weather".*

![The paragraph with basically, kind of and really greyed out.](2026-12-24-focused-writing/fw-12-filler-kind-of-ghosted-1440.png)

*Today, after Ghost these: "kind of" (outlined) is ghosted and the line reads "in every weather". Nothing offers Undo.*

Falls short of: Nielsen H5 Error prevention; Nielsen H3 User control and freedom; Nielsen H1 Visibility of system status; ISO 9241-110 use error robustness; automated-answers-high-bar; automation-narrow-visible; recover-dont-warn; say-what-happened-next.

Options:

- **A. Fix the rule and show each cut** (M) **recommended**. "kind of" and "sort of" are filler only when no determiner comes before them (every, what, that, this, the, a, which, any). "Ghost these" then ghosts the words and shows "3 words ghosted · Undo", with each ghost lit for a few seconds.
- **B. One at a time** (M). Replace "Ghost these" with a walk through each word: Ghost, Keep, Next, as the trim walk-through already does.
- **C. Rule only** (S). Fix the "kind of" rule and add its failing case to the Lab's tests.

### 4. Publishing

#### FW-13: Publish… opens on a form for a Ghost blog's Admin API key; copying or saving a file is in another menu

**P3** · workflow · step: publishing: I'm done, get it out

"Publish…" is the one accent-coloured control in the bar, so it is where a writer who is done goes. On the offline page and the desktop app it opens on "Your blog (Ghost)" with nine fields, three of them a blog's admin connection. A writer without a Ghost blog or a LinkedIn developer app has nothing to do there, and nothing in the dialog mentions that File holds Markdown, Word, HTML, LaTeX and Copy as Markdown. Yesterday's HO-12 (slice H5) makes the hosted app open on its own page tab and ED-15 (P7) rewords the Ghost form; this is about what comes first everywhere else.

![The Publish dialog on its Ghost tab with post details and a Ghost admin connection.](2026-12-24-focused-writing/fw-13-publish-opens-on-ghost-form-1440.png)

*Today: Publish… opens here. The outlined part asks for a blog address and an Admin API key.*

![Mock-up of the Publish dialog with a Copy or save a file tab listing Copy the text, Copy as Markdown, Word, Markdown and HTML.](2026-12-24-focused-writing/fw-mock-10-publish-copy-or-save-first-after-1440.png)

*Proposed: a first tab (1) with the two copies (2) and the files (3), each with a line saying what it is for.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; Nielsen H6 Recognition rather than recall; ISO 9241-110 suitability for the user's tasks; ISO 9241-110 conformity with user expectations; golden-path-defaults; hide-advanced-keep-reachable; one-home-for-each-thing; prominence-follows-frequency; fit-output-to-use.

Options:

- **A. "Copy or save a file" is the first tab** (M) **recommended**. Publish… gains a first tab with Copy the text, Copy as Markdown, Word, Markdown, HTML and "More formats…", each with one line saying what it is for. Ghost and LinkedIn follow. The dialog reopens on the tab last used. File keeps its exports.
- **B. A line that points to File** (S). At the top of the dialog: "No blog? File › Export saves Word, Markdown or HTML; Copy as Markdown puts it on the clipboard."
- **C. Rename the button** (S). Call the bar's button "Share…" or "Finish…" and make its menu list Copy, Save a file, Blog and LinkedIn.

#### FW-14: The LinkedIn tab leads with a developer-app set-up; the post itself is below the fold

**P3** · surface · step: publishing: a LinkedIn post

The tab opens on "Guided LinkedIn setup (developer app, OAuth & token)": three numbered steps, a Client ID, a Client secret, an access token and an Author URN, then a section on mention URNs. The post's text, its 1,727 of 3,000 characters and its visibility are under all of that, out of view at 1440 by 900. "Copy & open LinkedIn composer", which needs none of the set-up, is in the footer as the secondary button and nothing says it is the easy way.

![The LinkedIn tab showing a guided set-up with client ID, secret, token and URN fields.](2026-12-24-focused-writing/fw-14-linkedin-setup-first-1440.png)

*Today: the LinkedIn tab. The outlined set-up fills the dialog; the post is further down.*

![Mock-up of the LinkedIn tab with the post text at the top and Copy and open LinkedIn composer as the main button.](2026-12-24-focused-writing/fw-mock-13-linkedin-post-first-after-1440.png)

*Proposed: the post first (1), the set-up folded to one line (2), and the route that needs no set-up as the main button (3).*

Falls short of: Nielsen H8 Aesthetic and minimalist design; Nielsen H2 Match between system and the real world; ISO 9241-110 suitability for the user's tasks; hide-advanced-keep-reachable; golden-path-defaults; epicenter-design; plain-language-no-jargon; recommend-one-option.

Options:

- **A. The post first, the set-up folded** (S) **recommended**. Put "Your post" (text, count, visibility, image) at the top with one line: "No set-up needed: Copy & open LinkedIn composer…". Make that the accent button. Fold the developer set-up and the mention list under "Post straight from Write_On (needs a LinkedIn developer app; set up once)".
- **B. Fold the set-up only** (S). Close the set-up by default until a token is present; leave the order.

#### FW-15: After an export the app says one line for 2.4 seconds; "Finished" is an unlabelled tick in the Library and answers with one word

**P3** · workflow · step: publishing: what done feels like · needs the owner

Saving the essay as Word shows "Exported Microsoft Word (the-case-for-the-slow-walk.docx)" for 2.4 seconds and the page is as it was. Ending the piece takes three more clicks the app never suggests: Library, a ✓ that appears on the row, and ×. Marking it gives no message; the row leaves the Drafts list, and the page gains a small grey "Finished · Move back to Drafts" while the bar still says Lab 7 and the text can still be edited. From "I'm done" to a saved file and a finished draft is 5 clicks. Option A's record of when and how a draft was finished is a new stored field, so it needs the owner.

![The essay with a small dark message at the foot reading Exported Microsoft Word.](2026-12-24-focused-writing/fw-15-after-export-a-toast-only-1440.png)

*Today: the outlined line is everything the app says after a file is saved. It goes after 2.4 seconds.*

![The Library row for the essay with a small tick button outlined.](2026-12-24-focused-writing/fw-15-finished-is-a-tick-in-the-library-1440.png)

*Today: "Mark as finished" is the outlined ✓ on the Library row, between # and ×.*

![The finished draft with a small line reading Finished, Move back to Drafts, and the Lab badge outlined.](2026-12-24-focused-writing/fw-15-finished-says-one-word-1440.png)

*Today: the draft is finished. The page says so in one grey word, and the bar still counts 7 findings.*

![Mock-up: a message reading Saved the-case-for-the-slow-walk.docx, 342 words, Mark as finished, Keep writing.](2026-12-24-focused-writing/fw-mock-11-after-export-next-step-after-1440.png)

*Proposed: the message says what was saved and offers the step that ends the piece.*

![Mock-up of a finished draft with a line reading Finished 24 December 2026, 342 words, saved as Word.](2026-12-24-focused-writing/fw-mock-12-finished-page-after-1440.png)

*Proposed: a finished page says when, how long and where it went (1), can be copied or saved again (2), and the reviewing tools step aside (3).*

Falls short of: Nielsen H1 Visibility of system status; Nielsen H6 Recognition rather than recall; Nielsen H3 User control and freedom; WCAG 2.2 2.2.1 Timing Adjustable (A); ISO 9241-110 self-descriptiveness; ISO 9241-110 user engagement; say-what-happened-next; no-dead-ends-next-step; job-beginning-middle-end; human-touches.

Options:

- **A. Offer the end, and mark it** (M) **recommended**. After a save, a copy or a publish the message stays until dismissed and offers "Mark as finished" beside "Keep writing". A finished draft's page says "✓ Finished 24 December 2026 · 342 words · saved as Word" with Copy, Save a file… and Move back to Drafts, and the Lab, Overflow and the view switch step aside. Stores the date and the last way out with the draft.
- **B. The offer only** (S). Add "Mark as finished" to the message after a save, copy or publish, and a "Marked as finished · Undo" message. Nothing new stored.
- **C. A labelled control** (S). Put "Mark as finished" in the File menu and the Publish dialog's footer.

## Two faults to fix whatever else is decided

1. **FW-12.** Type "a man who paints the same bridge in every kind of weather" in a paragraph with "basically" or "really". Open the Lab. The filler card lists "kind of". Press "Ghost these": the sentence reads "in every weather", with no message and no Undo offered.
2. **FW-11.** In the Lab press "Try a shorter take" on a long sentence, then Esc. The sentence is left as a take of two identical sentences; the stats popover says 1 open take and Publish… says "1 thing still open".

A third, smaller one is in FW-03: closing the Library with × leaves the focus on the page's body, so typing goes nowhere until the text is clicked.

## The ranked slices

| Rank | Slice | Kind | Findings |
|---|---|---|---|
| 1 | The Lab's remedies do only what they say: the "kind of" rule, an Undo after Ghost these, a shorter take that explains itself and cleans up | routine | FW-12, FW-11 |
| 2 | + New closes the Library and keeps the caret; drafts reopen where you left off | design | FW-03, FW-02 |
| 3 | A quiet page while writing: start in Write, no hint line, room under the line, a bar that rests, a shorter measure | design | FW-04, FW-05, FW-16, FW-06, FW-08 |
| 4 | Review in one move, offered at the foot of the draft, with findings that point at their sentence | design | FW-09, FW-10 |
| 5 | Publish leads with the ways out that need no set-up, and the piece can be ended | design | FW-13, FW-14, FW-15 |
| 6 | The first launch is a blank page, with the tour and the sample offered | design | FW-01 |
| 7 | Focus mode shows only the page while typing | routine | FW-07 |

Slice 1 is first because it is the only one where the app changes the writer's words wrongly. Slice 2 is small and removes the phone's blind typing. Slices 3 and 4 are the heart of the request: what the screen looks like while writing, and how writing turns into reviewing. Slices 3 to 6 change `src/app.js` and the page's stylesheets, so they queue behind P5 to P7 in stream #259's Page lane. FW-02 and FW-15 need the owner's answer before their slices start.

## What was not tested

- **The hosted app.** The server was not started, so Publish › Write_On page and its Preview were not walked. HO-12 and HO-13 (slice H5) already cover which tab opens and what it shows; FW-13's first tab would sit before it.
- **The desktop app.** Electron was not run. File dialogs, "Saved to report.md" and Open Recent were reviewed yesterday.
- **The whole journey on a phone and an iPad.** Starting, + New, typing and the Lab were done at 390 and 820 px; reviewing actions, Publish and export were done at 1440 only. P6 is rebuilding the tablet bar and the phone's rows, so those are better judged after it.
- **The on-screen keyboard.** Chromium's touch emulation shows none, so what the phone's bars do while it is up was not seen.
- **Sound.** Read aloud's bar opened and counted sentences ("Reading aloud (1 / 28)") but no voice can be heard in a headless browser.
- **Three of the five themes.** Dark warm paper, Light ivory and Dark charcoal were not opened. Midnight blue was checked for the bar, the page and focus mode only.
- **Outline & reorder, the Board, Overflow, Review ink, Skim view, Time-Lapse, the stats popover's target and AI suggestions.** Opened or read where the journey passed them; not judged in depth. The stats popover was read once: it is clear.
- **A screen reader, 200% zoom and reduced motion.** Covered by yesterday's review; the fades proposed in FW-06 and FW-07 would need a reduced-motion check when built.
- **People.** No writer other than the reviewer used the app. The seconds in the cost table are model estimates, not timings of a person.
