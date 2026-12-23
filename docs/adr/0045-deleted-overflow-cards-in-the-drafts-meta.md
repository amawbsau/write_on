# Deleted Overflow cards: one field in the draft's meta, synced as meta, in no export

**Status: accepted, 23 December 2026.** The owner's decision "ED-02: B and C" on the decisions page of the full review of 23 December 2026 is recorded in stream #259: deleting an Overflow card shows "Card deleted · Undo", and deleted cards are kept 30 days in a list at the foot of Overflow (Restore, Delete now), as deleted drafts are. Slice P1 brings this. Where the cards are stored was left to the slice; it is decided here.

## Context

Overflow is where cut passages are kept "so nothing is lost", yet a card's Delete removed it from `doc.overflow` at once: no Undo, and Ctrl+Z does not reach it. A deleted draft, by contrast, waits 30 days in Recently deleted ([ADR 0012](0012-finished-and-deleted-drafts-in-their-meta.md)), told by one field of its meta.

A draft is stored whole in `writeon_docs_v1` (with the IndexedDB recovery copy, ADR 0002). Its Overflow cards are `doc.overflow`, and in the working `.md` they sit under `<!-- overflow -->`. The hosted app's sync sends a draft's title, its working Markdown and its `meta`, less `LOCAL_ONLY` (`src/sync.js`); the server keeps `meta` as it is given (ADR 0006). The working `.md` is also what Save, "Back up all drafts" and Source write, and it is a format people keep: changing it is hard to reverse.

## Decisions

1. **Deleted cards are one field of the draft's meta**, owned by `src/overflow-bin.js` (gated):
   `meta.deletedCards: [{ id, text, createdAt, deletedAt }]`, newest first; absent when none is waiting. `deletedAt` is in ms since 1970. Delete moves the card there from `doc.overflow`; Undo puts it back where it was, Restore at the top; both drop `deletedAt`. No new storage key: the draft is stored as before, with the field inside.
2. **The working `.md` does not change.** Deleted cards are not written to it, so they are in no saved file, no backup, no Source view, and no clean export (which already leaves Overflow out). They are in no count either: the Overflow badge, the stats and the Starter read `doc.overflow` only. A `.md` file opened has no deleted cards; a draft saved to a file keeps its deleted cards in the app's stored copy, not in the file.
3. **They travel as meta.** The field is not in `LOCAL_ONLY`, so a signed-in sync sends it with the draft, and another device's copy shows the same list. The server needs no change. A card deleted on one device and restored on another follows the draft's own rule: the later save wins, and a draft changed in both places is kept twice, as before.
4. **Kept through Source.** `overflow-bin.js` exports `metaFields` and is listed in `META_FIELDS` ([ADR 0035](0035-a-drafts-meta-fields-kept-by-one-list.md)), so a trip through Source keeps the list. A channel copy does not copy it.
5. **Gone for good after 30 days**, the same `KEEP_DAYS` as a deleted draft: checked in every draft at boot and before each sync pass (`purgeDeletedDrafts`). "Delete now" removes one at once. A draft deleted for good takes its deleted cards with it.
6. **An image in a deleted card is kept while the card waits**: images live in `meta.images` and are written to the working `.md` only when a block or a live card refers to them, so the file leaves it out and Restore still finds it.

## Consequences

- Undoing this is easy: dropping the field loses only cards already deleted; nothing else reads it.
- Deleted cards take room in `localStorage` and in the synced meta for up to 30 days.
- An older copy of the app on another device does not show the list, but keeps the field when it saves (it sends `meta` as it has it) — except through Source there, which drops it, as it would any field that copy does not know.
- Ctrl+Z still does not bring a deleted card back; the toast's Undo and Restore do.
- Tested by `tests/overflow-bin.test.js` (the rules, the working `.md` and the counts), `tests/overflow-bin.e2e.test.js` (the page, Undo, the list, the purge at boot, Source), `tests/sync.e2e.test.js` (the field travels, out of the text) and `tests/december-p1.journey.test.js` (Chromium, the row's layout, across a reload).
