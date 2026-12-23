# When the drafts were last backed up, and focus mode's typewriter settings: in the settings record, on this device

**Status: accepted, 23 December 2026.** The owner's decisions "EN-01: A" and "EN-06: B" on the decisions page of the full review of 23 December 2026 are recorded in stream #259: say when the drafts were last backed up, nudge after a set number of days in which drafts changed without a backup, and ask the browser to keep the page's storage at the first save; and give focus mode typewriter scrolling with a switch in Settings › Writing and an option to dim all but the current paragraph or sentence. Slice P2 brings both. What is stored, and where, was left to the slice; it is decided here.

## Context

In a browser the drafts live in that browser's storage, which the browser may clear. "Back up all drafts (.zip)" is the only copy outside the app, and nothing said when it was last used. To say so, the page has to remember a moment; to nudge "after days in which drafts changed", it has to remember those days.

The settings are one record, `writeon_settings_v1` (with its IndexedDB copy), read through `Settings.stored` (`src/settings.js`). Signed in to the hosted app, named parts of it travel to the account (Goals & habits, the shelves, the AI choice: ADR 0015, 0016, 0017, 0021), each picked by name; the rest stays on the device.

A backup is a file on one device. Another device's backup says nothing about this one's storage, so the record must not sync.

## Decisions

1. **One group in the settings record, `backup`**, owned by `src/backups.js` (gated):
   `backup: { at, changedDays, nudgedOn, persistAsked }`. `at` is the moment of the last backup in ms since 1970, 0 for never; `changedDays` the local days (`YYYY-MM-DD`) since then on which a draft's text changed, at most seven; `nudgedOn` the day the nudge was last shown; `persistAsked` whether the browser has been asked to keep storage. No new storage key. Anything malformed reads as never backed up.
2. **On this device only.** No sync module names `backup`, so it is never sent; the server is unchanged. It is not a credential and holds no text of a draft.
3. **A backup is counted when the file has left the app**: after the browser's download or the share sheet, and in the desktop app only when the save dialog was not cancelled. It clears `changedDays` and `nudgedOn`.
4. **A changed day is a day on which a draft's text changed and was saved**, by the same test that moves "last edited" (`Drafts.editedAfterSave`): opening the app, switching drafts or re-saving the same text does not count.
5. **The line says the age in days**: "Never backed up", "Last backed up today", "yesterday", "12 days ago", beside both backup buttons (the Library's and Settings › Library & backup). This is a fifth distinction under [ADR 0042](0042-one-way-to-say-when.md): the age of a backup is what the writer weighs, and the owner's choice words it so; the line's title says the moment the usual way ("Backed up 11 Dec at 09:00").
6. **The nudge is quiet and at most once a day**: once drafts have changed on seven days (`Backups.NUDGE_DAYS`) without a backup, the line turns to ink and adds "· drafts have changed on 7 days since", and the next start of the page shows one toast with "Back up now". It never appears while typing.
7. **`navigator.storage.persist()` is asked once per device**, at the first save, where the browser has it. Its answer is not stored and nothing depends on it: a browser that refuses, or lacks the request, is left alone.
8. **Focus mode's two settings are plain settings**, read through `src/typewriter.js` (gated): `typewriter` (boolean, on unless turned off) and `focusDim` (`'off'`, `'paragraph'` or `'sentence'`; off unless chosen). Both act only in focus mode. They stay on the device like the other appearance settings.
9. **Typewriter scrolling holds the caret's line two-fifths down the writing area** (`Typewriter.HOLD`), on typing and on moving the caret by the keys, never on a click; the page gets room under its last line so the last line can be held too. It scrolls smoothly, and at once when the system asks for reduced motion (the owner's instruction for this slice; the review's option A would have turned it off).
10. **Dimming changes nothing in the draft.** The stylesheet fades every paragraph but the one with the caret; for a sentence the page marks the sentence with the CSS Custom Highlight API (as Find does) and the stylesheet leaves it lit. Where that API is missing, the current paragraph stays lit instead. Printing shows everything.

## Consequences

- Undoing this is easy: dropping the fields loses only the date of the last backup and two preferences. An older copy of the app ignores them and keeps them when it saves the settings.
- The settings record grows by under 200 bytes.
- A writer who backs up on one device is still told "Never backed up" on another: true of that device's storage.
- The nudge counts changed days, not calendar days: a writer away for a month is not nagged on return.
- Sentence ends are found by a simple rule (a stop, closing quotes, then space): "e.g. this" ends a sentence early. It only decides what stays lit.
- Tested by `tests/backups.test.js`, `tests/typewriter.test.js` (the rules), `tests/backups.e2e.test.js`, `tests/typewriter.e2e.test.js` (the page) and `tests/december-p2.journey.test.js` (Chromium: the line across a reload, the request, real scrolling, reduced motion, dimming).
