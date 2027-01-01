# Starting: a blank page first, where you left off on by default, and Write as the first view

**Status: accepted, 24 December 2026.** The owner's decisions "FW-01: A", "FW-02: A", "FW-03: A" and "FW-04: A" on the decisions page of the focused writing review of 24 December 2026 (`docs/reviews/2026-12-24-focused-writing.md`) are recorded in stream #259. Slice F3 brings them. How a stored setting tells "never set" from "set off", what the hosted app does with an invitation, and what the journeys written on the sample draft boot into were left to the slice; they are decided here.

**Amended 25 December 2026 (slice T5 of stream #309, [ADR 0072](0072-arriving-by-a-link-a-session-a-draft-a-theme-and-a-way-back.md), decisions 40 to 44):** when a first launch arrives by a link that offers a session, the line of decision 2 is held back and offered when the session is over; offered after a sprint it does not go at the first word typed but waits to be used or closed; and that it is still owed is kept in the tab's history entry across a reload. Decision 2's "nothing is stored" stands: the mark is not in storage, and an ordinary first launch is unchanged.

**Amended 25 December 2026 (slice T6 of stream #309): decision 2's "nothing is stored… the line is offered once" is replaced** by decisions 20 to 28 under "The line is owed until it is answered" below. The owner's decision of 25 December, recorded in stream #309: yes, the line is offered again at a later ordinary opening when it was never answered ("if the person hasn't completed the tour, return to that"), and a stored flag for that is accepted. T5's mark in the tab's history entry is gone.

**Amended 25 December 2026 (slice Q1 of stream #259; the owner's answer "OQ-04: B", with "How do you close it, and how does a user know how to close it?"):** decision 16's "for twelve seconds" and "opens no panel" are replaced. The note "Showing Write" **stays until it is answered**: by its Review, by a close (×, named "Close this note") beside it, or by the first word typed on the page. It is said once ever, so it does not leave by itself. Its Review goes to Review as choosing it does, so the Lab opens too (ADR 0068, amended the same day); closing it or typing chooses nothing. `Starting.WRITE_NOTE` has no time; `startingUi.tellOfWrite` draws it.

**Amended by the cut ([CUT.md](../CUT.md), removal 20):** the tour and the tutorial draft are gone, and the sample is a new one, "Leave the Bread Alone". Decisions 1, 3, 4 and 5 stand. Decision 2's line is "New here? Open the sample draft" and offers nothing else; decision 20's answers are the sample opened from it, ×, and a sign-in that brings drafts. With the sample deleted there is nothing to offer: the line is not shown, and no opening is spent. `startOwed` is kept and read as before. Decision 5's "untouched sample" is one place now, `Welcome.untouched` (`src/welcome.js`), used by the sync and by the recovery copy: a draft that is, in all its `.md` holds, this sample or the one before the cut. The picture's data is compared too, since "Edit drawing" changes the figure and no word of the text; what is marked beside the text (a tag, a tick) is not, as it never was, so the sample holds nothing in `meta` that its `.md` does not. The tests of the first launch are now `december-f3`, `start-owed` and `sample-draft`.

**Amended by the cut ([CUT.md](../CUT.md), removal 24):** Skim view is gone. Decision 19 holds for the three views that are left, so spelling is checked in every view.

## Context

A first launch opened the sample draft "Settling Into the Right Words" in Review (in four of the five themes) under an eight-step tour that started by itself; a page of the writer's own was three clicks away (FW-01). A draft reopened at its title with no caret; "Where you left off" (slice K5) puts the caret at the last edit and shows the last line, but was off until found (FW-02). After + New the Library stayed open, over the whole page on a phone; closing it by × left the focus on the body (FW-03). A new draft started in Review, so the Lab's count climbed while a first draft was being written (FW-04).

Three things stood in the way of simply changing defaults.

- **Every copy of the app has stored `leftOff: false`.** The settings are stored whole at each boot (`settingsForPersistence`), defaults included, so the `false` in storage says nothing about whether the writer ever met the switch.
- **Signed in on the hosted app, `leftOff` follows the account** ([ADR 0017](0017-goals-follow-the-account.md)): the server keeps Goals & habits as one record and refuses any field it does not know, and at sign-in the account's copy is applied over the device's. Every account's copy holds the same undecidable `false`.
- **`viewMode` is stored only once it has been set**: by the view switch, its shortcut or commands, by opening the Lab from Write or Edits (which shows Review), or by the tutorial draft (which shows Edits). Absent, the view came from the theme (`firstView` in `SettingsView.THEMES`).

About 170 jsdom and Chromium journeys were written on a first launch that opened the sample, in Review.

## Decisions

### A blank page first (FW-01)

1. **A first launch makes two drafts**: an empty one, open, and the sample behind it in the Library (`Starting.firstDrafts`, `src/starting.js`). The caret starts in the empty draft's title; the view is Write. A first launch is, as before, a boot that finds no drafts stored; it is not a stored flag.
2. **The tour never starts by itself.** One line at the foot of the window offers it: "New here? Take the tour · Open the sample draft", with a ×. It goes at the first word typed in the page or the title, by its ×, and when either is taken. It is not shown over a recovered copy, nor after anything has been written. ~~Nothing is stored to say it was shown: a first launch saves its two drafts as soon as the recovery copy has been read, so the next launch is a return and the line is offered once.~~ (Replaced 25 December 2026 by decisions 20 to 28: that the line is owed is stored on the device, and it is offered at later openings until it is answered.) The tour and the tutorial stay in Tools › Help, More › Help, Settings and the palette.
3. **"Open the sample draft" opens the sample this launch made**, while it is still a draft; the view stays the writer's to choose.
4. **On the hosted app an invitation comes first.** With an invitation in the address the join form opens as before ([H4](https://github.com/amawbsau/write_on/pull/278), HO-06); the line is offered when Settings closes, through the hook that held the tour (`accountUi.afterInvitation`). The line is inside `#appRoot`, so it is inert under any dialog.
5. **An empty draft nobody has written in is not sent to the account**, as an untouched sample is not (`src/account-ui.js`): otherwise each new device would add an empty draft to every other. This holds for any untouched empty draft, one made by + New included; the first word typed sends it.

### Where you left off, on (FW-02)

6. **`leftOff` is on by default, and `leftOffChosen` says the switch was used.** `leftOffChosen` is a new boolean in the settings record, `false` until the writer uses the switch in Settings › Writing, `true` from then on. The setting in force is `Starting.leftOff(settings)`: with `leftOffChosen`, what `leftOff` says; without, on.
7. **No migration, and no guess written down.** A stored `leftOff: false` without `leftOffChosen` is read as the default the app wrote, which for nearly every writer it is. Nothing in storage is rewritten to say so. The one writer this reads wrongly is one who turned the switch on and then off again before this version: the two cases left the same bytes, and nothing else on the device tells them apart (turning it off removed the kept places; never turning it on never made them). For them it comes on once, and one use of the switch settles it for good.
8. **The choice travels with the account's goals.** `leftOffChosen` joins the fields of Goals & habits the page sends and the server accepts (`src/goals-sync.js`, `server/lib/goals.js`): one more boolean in a record that is already sealed, per person, exported and deleted with them. Without it a device that had never been asked would read the account's old `false` as a choice, or two devices would disagree. An account's copy kept before this has no `leftOffChosen`; it is read as the device's stored copy is (`Starting.goalsRead`): its `true` was chosen, its `false` was the default. The page and the server ship together (the server serves the committed page), so a page that sends the field always meets a server that takes it. This amends [ADR 0017](0017-goals-follow-the-account.md)'s list of fields.
9. **What is kept is unchanged**: for each draft a paragraph's id and an offset, under `writeon_place_v1`, on this device only, in no export and no sync. More writers now have it kept. Turning the switch off still forgets it at once.

### The Library gives way (FW-03)

10. **A new draft, however it is made, and a draft chosen in the Library close the Library on every width.** The caret is in a new draft's title; in a chosen draft it is where the writer left off, else at the start of its text.
11. **Closing the Library by its ×, Esc or its own button puts the caret back where it was.** `src/starting-ui.js` keeps the place (the draft, the paragraph, the offset) when the focus leaves a paragraph; nothing is stored. With no such place in the open draft the focus goes to the Library's button, as Esc did before.
12. **Esc that closes a popover over a lost focus puts the caret back too** (the takes list, a menu, the right-click menu): only when the focus was left on the body or on something just hidden, so a control that still has the focus keeps it.

### Write first (FW-04)

13. **With no view stored, the view is Write, in every theme.** `firstView` leaves the themes. A stored view is a view the writer chose or was visibly taken to, and is kept. A writer who never touched the switch and never opened the Lab from Write or Edits was shown Review by their theme; they now start in Write. Review is one press away, and opening the Lab still shows it.
14. **In Write the Lab's and Overflow's buttons show no number**, in the bar and in focus mode's dock (CSS on the root's `wo-mode-write`). The counts are still kept and are back in Edits and Review; the button's tooltip still says how many.

### Told once, and spelling in Write (slice F6, amended 24 December 2026)

The owner's answers to F3's two questions, recorded in stream #259.

16. **A writer who never chose a view is told once.** On the first launch of this version that finds drafts stored, no `viewMode` stored and no `writeFirstTold`, a toast says "Showing Write" with a button "Review", for twelve seconds. The button sets the view to Review and stores it, as the switch would, but opens no panel: it puts back what their theme showed them. Left alone, the view stays Write and nothing is stored about the view.
17. **`writeFirstTold` is a boolean in the settings record**, `false` by default and set to `true` at every launch, told or not, before the settings are stored at boot. It stays on this device: it is not one of the account's goals. "Updated, not new" is read from what is stored, with no version number kept: a launch that finds no drafts is a first launch (decision 1) and sets the flag with nothing said, so a new writer is never told; a launch that finds drafts and no flag was last run by a version before this one. A stored `viewMode`, whatever it holds, is a view the writer chose or was visibly taken to (decision 13), and is never told. A writer whose store was cleared and whose drafts came back from the recovery copy is a first launch here, and is not told.
18. **One writer is told what they knew**: one who ran F3's or F4's build (Write first, no flag yet) and chose no view. Those builds were never shipped: the first Windows build with Write first carries the flag.
19. **Spelling is checked in every view the text is typed in**: Write, Edits and Review, in every theme (`ViewMode.shows(mode, 'spelling')`, `src/view-mode.js`). Before, the browser's spelling marks were Review's alone, so with Write first a new writer saw none. The switch in Settings › Writing turns it off everywhere. Skim, which is read and not typed in, has none. "Nothing is counted or marked" in decision 13 is about the app's own findings; the desktop app's spellchecker and its dictionaries ([ADR 0051](0051-shipped-spelling-dictionaries-languages-and-about.md)) are unchanged.

### The line is owed until it is answered (slice T6, amended 25 December 2026)

Until now a first launch left unanswered was never offered the line a second time: the launch saved its drafts and the next boot was a return. The owner asked that it come back.

20. **A first launch owes the line until it is answered.** An answer is one of three: the tour started (from the line, Tools › Help, More › Help, Settings or the palette; started is answered, finished or not), the sample opened from the line, or the line closed with ×. All three go through one place (`startingUi.answered`).
21. **Typing past the line is not an answer.** The first word typed still takes it away (decision 2), for that opening only. A writer who came to write and wrote has said nothing about the tour.
22. **It is offered at three openings in all, the first launch included.** An opening counts when the line is shown at it, not when it is held back or cannot be shown. Unanswered after the third, it is not offered again and nothing more is kept; the tour stays in Help and the sample in the Library. Without a limit a writer who never presses × would have it at every opening for ever; three is enough to be seen by someone who was busy the first time. An opening is a load of the page: a reload is one.
23. **While it is owed, an ordinary opening offers it as a first launch does**: the same line in the same place, gone at the first word, not over a recovered copy, not once something has been written at that opening, never in the journeys' kit. "You left off at" is shown above it. Arriving by a link that offers a session holds it for the session as at a first launch ([ADR 0072](0072-arriving-by-a-link-a-session-a-draft-a-theme-and-a-way-back.md), decisions 40 to 43), and offered after a sprint it waits for an answer.
24. **It is kept in the settings record as `startOwed: { left, sample }`**: `left` is the number of openings the line may still be offered at (3 when a first launch sets it, one fewer each opening it is shown at, 0 once answered or used up), and `sample` the id of the sample that launch made, so that "Open the sample draft" opens it at a later opening (the sample has no id of its own to be found by). Read by `Starting.owed`: anything but a whole number from 1 to 3 owes nothing.
25. **The default is "nothing owed", and only a first launch sets it: no migration, and nothing guessed.** A copy stored before this version has no `startOwed`; it reads as `left: 0`, the same as answered. So **a writer who already uses the app is never offered the line**, including one whose own first launch went unanswered: they were not owed it under the rule they started with. "Never set" and "owed" cannot be confused, because owed is only ever written by a launch that found no drafts (decision 1) and was not a recovered copy.
26. **It is set as soon as the recovery copy has been read, before anything can hold the line back** (`startingUi.owe`): a first launch that is written in before the line could show, one that arrives by a session link and is closed mid-session, and one that opens on an invitation's join form and is closed there all still owe it. A launch whose drafts came back from the recovery copy is a writer returning to a cleared store, and owes nothing.
27. **It stays on the device: not among the account's goals, not synced.** A new device is its own first launch. A signed-in writer on a second device sees there what they see today, the line at that device's first launch before they have signed in (the device cannot know them yet), and now at up to two more openings there until they answer it once; × ends it on that device for good. That is right for two reasons: answering on one device says nothing about a device with other controls (a phone's bars are not the desktop's), and, the stronger one, a mark that travelled could make the line appear on a device where the writer has been at work for months. Signing in clears nothing and sets nothing.
28. **On the hosted app with an invitation**, decision 4 stands: the join form first, the line when Settings closes. It is owed from the moment the launch is known to be a first launch, under the join form, and that opening is counted only when the line is shown.

What is stored: one more member of the settings record, on the device (`localStorage` and the recovery copy of the settings, as every setting; the iPad build's saved state). It is in no export of drafts, not in the account's goals, and nothing is sent because of it.

Considered:

- **A boolean, offered until answered.** A nag for anyone who never presses ×.
- **A limit by words written or by days.** Either needs the writing log or a date read at boot, for a line whose only job is to be seen; a count of openings needs nothing but itself.
- **`tourOffered: true|false` with "absent means owed".** Every copy stored before this is absent: every writer would have been offered the tour on updating, or a migration would have had to guess from the drafts.
- **Let the first word answer it, as before.** Then the stored mark would do nothing for the writer the owner had in mind, who came to write.
- **Sync it with the account's goals.** See decision 27.
- **Clear it at sign-in when the account brings drafts.** A reasonable guess that the writer is not new, but a guess, and one more thing the account would do to a device; × is one press.
- **Keep T5's mark in the tab's history entry as well.** The stored mark covers both of its cases (a reload mid-session, and a link followed in the open tab), so it was removed. One difference: a line showing at its third and last opening is not carried across a reload, because the limit has been reached.

### The journeys' kit

15. **`window.__WRITE_ON_SAMPLE_FIRST__`** replaces `__WRITE_ON_NO_FIRST_RUN_TOUR__`. Set before boot by the test helpers (`tests/helpers/sample-first.js`, `tests/helpers/app-dom.js`), it makes a first launch open on the sample alone, in Review until a view is chosen, with nothing offered: a state a writer reaches by opening the sample and choosing Review. It keeps the journeys written on the sample honest about what they test without rewriting them. The journeys of the first launch itself (`tests/december-f3.*`, the tour's, the iPad's, the hosted tour's, the desktop app's) do not set it. No build sets it.

## Considered options

- **Rewrite `leftOff` in storage at the first boot of this version.** It writes the guess of decision 7 into every store, where it can no longer be told from a choice. Refused: reading is enough.
- **Keep the choice on the device only.** The server would need no change, but the account's old `false` would turn the setting off on every signed-in device at sign-in, or the device would have to ignore the account for this one field and two devices would send each other their defaults.
- **Offer it once (FW-02 B), or the caret without the note (C).** Not chosen by the owner.
- **Open the sample in Review when it is opened from the line.** It would store Review as the writer's view for every draft after, undoing decision 13.
- **Seed storage in the test helpers instead of a flag.** A seeded store is a return, not a first launch: the journeys of the first save and of recovery would stop testing what they say.

## Consequences

- A new writer types their first word with no click. The sample and the tour are one click away until then, and (T6) the line is back at the next two openings unless they answered it.
- `startOwed` is in the settings record, on the device only. A settings record copied from a device that owes the line to one that does not (the iPad build's saved state restored elsewhere) would bring the line with it, for at most three openings.
- `leftOffChosen` is in the settings record and in the account's goals. A server older than this refuses goals that carry it; none is deployed apart from its page.
- Any writer who had not chosen a view starts in Write after updating, and is told so once (decision 16).
- `writeFirstTold` is in the settings record, on the device only.
- Closing the Library on a touch device puts the focus in the text, which brings the keyboard up, when the caret was in the text before.
- Tests that mean a real first launch ask for it (`firstRun: true`); the rest start on the sample.

**Amended, 27 December 2026 (stream #259, slice K1):** a fourth answer to the line is a sign-in that brings drafts from the account (ADR 0072, decision 49).
