# Every Time-Lapse snapshot is kept: the recent thirty with the draft, older ones in IndexedDB

**Status: accepted, 13 December 2026.** The owner's decisions for writing help item 8 are recorded in issue #22 ("Owner decisions", item 8): keep every snapshot by default, an optional shorter time limit in Settings, never required, and a warning before storage is full rather than snapshots dropped silently. If `localStorage` can't hold them, the storage is chosen in an ADR in that slice. Slice WH8 brings this.

**Amended 31 December 2026, by the cut** ([CUT.md](../CUT.md), removal 23): Today's Ink is gone, so decision 1's list of what reads the recent thirty loses it. The "Start of day" snapshot it brought in is still taken, and stored ones are still listed.

**Amended 1 January 2027, by the cut** ([CUT.md](../CUT.md), removal 25): the slider over the snapshots is gone. Time-Lapse lists them in one native list, newest first, and shows the one chosen (decision 3's "together" is that list). What is kept and stored is unchanged.

## Context

Time-Lapse's snapshots live in each draft's own data, `doc.meta.historySnapshots`, which is saved with every draft to `localStorage` (the primary copy) and IndexedDB (the recovery copy, ADR 0002). Until now each draft kept its last 30 and dropped the oldest.

Each snapshot is the whole draft's blocks as JSON (`blocksJson`; images live in `meta.images`, not in the blocks). Measured with the app's own parser: a 3,000-word draft's snapshot is about 18 KB, so 30 of them are about 0.55 MB, and `localStorage` stores strings as UTF-16. Snapshots are taken at milestones (ghosting, trims, settling, restoring, opening Time-Lapse), at the start of each day and, from this slice, at the start of each writing session and of each revision pass: ten a day is ordinary. A year of one such draft is some 3,600 snapshots, about 65 MB. `localStorage` holds about 5 million characters per origin, shared by every draft and the settings. It can't hold them.

IndexedDB holds far more (in Chromium and Electron, a share of the free disk; in Safari and on the iPad, about a gigabyte before it asks) and the page already uses it for the recovery copy.

## Decisions

1. **The recent 30 stay with the draft**, in `doc.meta.historySnapshots`, as before. What reads them today (Time-Lapse, Today's Ink's start of the day, the iPad's Scriptable copy) reads them unchanged, and the `localStorage` copy grows no larger than it did.
2. **Older snapshots move to an archive in IndexedDB**: the database `writeon_idb_v1`, its existing `kv` store, under the key `writeon_snapshots_v1:<draft id>`, a JSON array of snapshots in the same shape. No new database and no schema version: one key per draft beside the recovery copy. A snapshot leaves the draft only after the archive has been written; a write that fails leaves it with the draft, and the writer is told once that storage may fill. None is dropped. *(Amended by [ADR 0080](0080-nothing-stored-is-written-over-unread.md): the archive is read and written in one transaction, so a failed read writes nothing.)*
3. **Time-Lapse shows the archive and the recent snapshots together**, oldest first: the recent ones at once, the archived ones as soon as they are read.
4. **A time limit is optional** (Settings, "Keep Time-Lapse snapshots": every snapshot, the default, or a week, a month, three months or a year, `settings.snapshotKeepDays`). Older snapshots are deleted from the draft and its archive at boot and when the limit is set; each draft always keeps its newest.
5. **A warning before storage is full**: at 80 % of the browser's estimate of the page's storage (`navigator.storage.estimate()`, where the browser has it), and at 80 % of `localStorage`'s 5 million characters for the drafts' own copy. Once per session each; it says nothing was dropped and what to do.
6. **Deleting a draft deletes its archive.** Archives stay on the device: the hosted app's sync already leaves `historySnapshots` out (`src/sync.js`, `LOCAL_ONLY`), and the archive is never sent.

## Consequences

- Undoing this is easy: the archive is one key per draft; reading the archived snapshots back into `historySnapshots` would restore the old layout.
- A backup that copies only `localStorage`, or the Scriptable copy on the iPad, carries the recent 30 snapshots, not the archive. Clearing the browser's site data clears the archive with the recovery copy.
- Where IndexedDB is missing (some private windows), snapshots stay with the draft past 30, as the owner asked, until the drafts' storage warning says it is nearly full.
- Tested by `tests/snapshots.test.js` (the rules), `tests/snapshots.e2e.test.js` (the page, with an in-memory IndexedDB, and with none) and `tests/snapshots.journey.test.js` (Chromium's real IndexedDB, across a reload).
