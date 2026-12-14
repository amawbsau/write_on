# Finished and deleted drafts: two fields in the draft's meta, synced as meta; an untitled draft stores no title

**Status: accepted, 14 December 2026.** The owner's decisions "14 December 2026, leaving the Drafts list (slice WH17)" and "14 December 2026, a new draft's title is a placeholder (slice WH17)" are recorded in issue #22: delete can be undone, a deleted draft waits 30 days in Recently deleted, a Finished list with Mark as finished, both states synced with the account when signed in, and "storing a finished flag and a deleted-at date is approved". Slice WH17 brings this.

## Context

Until now the × on a Drafts row removed the draft from `state.docs` at once, with its snapshot archive (ADR 0009) and, signed in, the account's copy (`Sync.forget`). Each draft is stored whole in `writeon_docs_v1` (`localStorage`, with the IndexedDB recovery copy, ADR 0002), and the hosted app's sync sends a draft's title, working Markdown and `meta`, less `LOCAL_ONLY` (`src/sync.js`). The server keeps `meta` as it is given, with every version (ADR 0006).

## Decisions

1. **A draft is on one of three lists, read from two fields of `doc.meta`** (`src/draft-shelf.js`):
   - `meta.finished: true` once marked as finished; absent otherwise (Move back deletes it).
   - `meta.deletedAt: <ms since 1970>` once deleted; absent otherwise (Undo and Restore delete it).
   Deleted wins over finished, so a finished draft restored is finished again. No new storage key: the drafts are stored as before, with the fields inside.
2. **The fields travel as meta.** They are not in `LOCAL_ONLY`, so the sync sends them with every save and another device's copy takes them with the draft (`draftFromServer`). The server needs no change: `meta` is any object within its limits.
3. **Deleting is two steps.** The × sets `deletedAt` (the draft keeps everything: text, takes, notes, brief, snapshots and its archive). "Delete now" in Recently deleted, or 30 days after `deletedAt` (checked at boot and before each sync pass), deletes it for good as the × used to: its archive, its place and, signed in, the account's copy.
4. **Gone for good elsewhere, gone here.** A draft in Recently deleted here whose server copy has gone (deleted for good on another device) is dropped here, not sent again (`Sync.pass` gives a `drop` change). A draft not deleted here whose server copy has gone is still kept and sent again as new, as before: nothing that was live here is lost.
5. **An untitled draft stores an empty title.** A new draft's title (and its title heading) is `''`; the page shows "Untitled draft" as a placeholder and uses it for the list, the top bar and export file names. The sync sends `''` (before: `'Untitled'`). A draft stored with the old literal title "Untitled Draft" is given an empty title (and an empty heading, if its heading said exactly that) at boot. The working `.md` writes an empty title heading as `# `, and a lone `#` line now reads back as an empty title heading rather than a paragraph.
6. **The last draft that is not deleted can't be deleted**, and if a sync leaves none (every draft deleted on another device), a new empty draft is made to show.

## Consequences

- Undoing this is easy: dropping the two fields puts every draft back on Drafts; nothing else reads them.
- Recently deleted drafts still take room in `localStorage` for up to 30 days, and still sync.
- "Back up all drafts" still writes every draft, finished and deleted ones included.
- An older copy of the app on another device sees a finished or deleted draft as an ordinary draft, and keeps the fields when it saves (it sends `meta` as it has it).
- Tested by `tests/draft-shelf.test.js` (the rules), `tests/sync.test.js` and `server/test/drafts-routes.test.js` (the fields travel; a draft gone for good elsewhere is dropped), `tests/draft-shelf.e2e.test.js` and `tests/sync.e2e.test.js` (the page, Undo, the lists, the placeholder, both states on another device) and `tests/draft-shelf.journey.test.js` (Chromium, across a reload).
