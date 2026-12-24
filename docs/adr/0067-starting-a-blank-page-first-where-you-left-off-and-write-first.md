# Starting: a blank page first, where you left off on by default, and Write as the first view

**Status: accepted, 24 December 2026.** The owner's decisions "FW-01: A", "FW-02: A", "FW-03: A" and "FW-04: A" on the decisions page of the focused writing review of 24 December 2026 (`docs/reviews/2026-12-24-focused-writing.md`) are recorded in stream #259. Slice F3 brings them. How a stored setting tells "never set" from "set off", what the hosted app does with an invitation, and what the journeys written on the sample draft boot into were left to the slice; they are decided here.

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
2. **The tour never starts by itself.** One line at the foot of the window offers it: "New here? Take the tour · Open the sample draft", with a ×. It goes at the first word typed in the page or the title, by its ×, and when either is taken. It is not shown over a recovered copy, nor after anything has been written. Nothing is stored to say it was shown: a first launch saves its two drafts as soon as the recovery copy has been read, so the next launch is a return and the line is offered once. The tour and the tutorial stay in Tools › Help, More › Help, Settings and the palette.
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

### The journeys' kit

15. **`window.__WRITE_ON_SAMPLE_FIRST__`** replaces `__WRITE_ON_NO_FIRST_RUN_TOUR__`. Set before boot by the test helpers (`tests/helpers/sample-first.js`, `tests/helpers/app-dom.js`), it makes a first launch open on the sample alone, in Review until a view is chosen, with nothing offered: a state a writer reaches by opening the sample and choosing Review. It keeps the journeys written on the sample honest about what they test without rewriting them. The journeys of the first launch itself (`tests/december-f3.*`, the tour's, the iPad's, the hosted tour's, the desktop app's) do not set it. No build sets it.

## Considered options

- **Rewrite `leftOff` in storage at the first boot of this version.** It writes the guess of decision 7 into every store, where it can no longer be told from a choice. Refused: reading is enough.
- **Keep the choice on the device only.** The server would need no change, but the account's old `false` would turn the setting off on every signed-in device at sign-in, or the device would have to ignore the account for this one field and two devices would send each other their defaults.
- **Offer it once (FW-02 B), or the caret without the note (C).** Not chosen by the owner.
- **Open the sample in Review when it is opened from the line.** It would store Review as the writer's view for every draft after, undoing decision 13.
- **Seed storage in the test helpers instead of a flag.** A seeded store is a return, not a first launch: the journeys of the first save and of recovery would stop testing what they say.

## Consequences

- A new writer types their first word with no click. The sample and the tour are one click away until then.
- `leftOffChosen` is in the settings record and in the account's goals. A server older than this refuses goals that carry it; none is deployed apart from its page.
- Any writer who had not chosen a view starts in Write after updating.
- Closing the Library on a touch device puts the focus in the text, which brings the keyboard up, when the caret was in the text before.
- Tests that mean a real first launch ask for it (`firstRun: true`); the rest start on the sample.
