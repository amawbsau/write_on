# The synced lists are carried apart from their screens

**Status: decided by Claude, 29 December 2026 (stream #420, the cut, brief P2), within the owner's decision of the same day: "Stored data of a cut feature stays where it is, on devices and on the server, carried through sync and backups untouched." Easy to undo.**

## Context

Six lists of the settings sync with a signed-in person's account as one record ([ADR 0014](0014-the-shelves-sync-with-an-account.md), [0021](0021-the-problem-log-and-positioning-card-sync-with-the-shelves.md), [0026](0026-a-law-a-week-syncs-with-the-shelves.md)): the proof shelf, customer words, the swipe file, the problem log, the positioning card and a law a week. The record is replaced whole on each save, and a list the page reads as empty is merged as emptied here and saved so.

The cut removes the screens that fill these lists. Until now the page's sync leant on those screens' modules: `src/shelf-sync.js` took what makes two entries one from each of them, and the settings, the account's sync and the check for damaged storage each read a list through its screen's tidier. Removing a screen would have broken sync, or, worse, left a list read as empty and so emptied on the account. A law a week's tidier also drops a note on a law it does not know, so removing the laws while the notes still loaded would have deleted the notes and synced the loss.

## Decisions

1. **One small module holds the six lists, and leans on no screen** (`src/synced-lists.js`): their names, what makes two entries of each one (the same rules the screens had, stated again there), and each list read from the settings as it is: every entry, in order, unchanged. `src/shelf-sync.js` takes the names and rules from it. A test holds that neither names a screen's module.
2. **A list is tidied only by a screen it still has.** `src/app.js` lists the screens in the app with their tidiers (`LIST_SCREENS`); reading the stored settings and taking what a sync brought both go through `SyncedLists.stored(settings, screens)`. A list with no line there is carried raw. So a removal deletes its screen's line and module, and the list stays: read, merged, sent back.
3. **A synced list is checked for damage though its screen is gone** (`src/damaged.js`): one stored as something that isn't a list would otherwise read as empty and sync as emptied.
4. **Nothing new is stored or sent.** The settings keep the same six keys, the request and the record are as they were, and the server is untouched: it still checks each entry's fields and sizes, and still keeps the problem log, the card and a law a week when a save leaves them out.

## Consequences

- With every screen still in the app, nothing changes for a person: each list is tidied as before.
- Once a screen is gone, its list is no longer tidied on the page. What is there was tidied when written and is checked by the server on each save, so this is safe; an entry the server refuses would fail the save, as now.
- The lists stay in the settings' defaults (`src/settings.js`) and in what the account holds; a removal must leave those. With no screen and no export, a list can be read only on the account; `docs/CUT.md` records each.
- `src/windows-ui.js` still takes the card's place rule from the positioning screen's module; the removal of that screen drops the line, and the rule here stands in.
