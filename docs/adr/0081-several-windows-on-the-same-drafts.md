# Several windows on the same drafts: each joins what another stored before it saves, and follows it when idle

**Status: decided by Claude, 26 December 2026 (stream #188, `two-windows`; settles what ADR 0080 left open).** Nothing new is stored or sent: no new key, no new field, no new format.

## Context

Each window or tab holds every draft in memory, and each save stores all of them, in `localStorage` and in the recovery copy. So the last window to save wrote over the other's words, even in another draft. The settings, stored whole, had the same fault, and so had the sync's books: two windows could send a draft twice, or an older draft over a newer one.

The desktop app can't have two windows: `electron/main.js` takes the single-instance lock (EL-01), and a second launch brings the first window forward and hands it the file. This is about the browser and the hosted app.

## Decisions

1. **Before every save a window looks at what `localStorage` holds, and joins it if another window stored it** (`src/windows.js`, pure; `src/windows-ui.js`). The join has three sides: the drafts here, those stored, and those this window last knew stored. It goes draft by draft and field by field: what one side changed is that side's. So a new draft, a rename, a folder, a finished mark, a deletion and a restored draft all stand.
2. **Words changed on both sides make two drafts**, as a sync conflict does. The version edited first keeps the draft's id and file. The other becomes a draft of its own, whose id is made from its words. Every window that sees the two versions therefore makes the same two drafts, and they settle at once. The window whose version moved goes on in it, on the same page, with its caret and its Undo steps. The writer is told once of each. Two versions that have been made two drafts stay so: a window that still holds the other version is put right, not followed, or the windows would undo it for one another without end. As a second guard, a window answers another's save at most once in 0.4 seconds.
3. **Words outweigh marks.** A draft deleted in one window and written in in the other stays. A piece finished in one stays as it was finished, and the words typed in the other become a draft of their own.
4. **An idle window follows** 0.4 seconds after the other's last save (the `storage` event), and at once when the writer comes to it. It keeps its draft, focus, caret and scroll. The older words leave its Undo steps (`stepsAfterSync`). It stores nothing unless what is stored lacks something of its own. While Source, Time-Lapse, reading aloud, a popover or a field is open, the draft shown waits; what the window stores meanwhile holds the other's version.
5. **A window that loses focus saves at once** what waits to be saved, so the next window has it before the writer types there.
6. **A write that another window hadn't seen can't take words back.** A browser passes `localStorage` between its processes some milliseconds late. For two seconds a window remembers what it knew stored and what it wrote itself. The drafts' own dates (`editedAt`, `updatedAt`) say which version is the later. Two edits of one draft less than 50 milliseconds apart, the later with nothing of the earlier in it, are taken as two windows' and both are kept, even by a third window that wrote neither. A mark now moves its draft's `updatedAt`, as an edit does.
7. **The recovery copy is written in one transaction, and holds what `localStorage` holds by then**, so an older save that lands late never stands. Where `localStorage` is full, the windows meet in the recovery copy instead, and tell each other through a `BroadcastChannel` that something was stored (no words go through it). The boot rule (ADR 0002) and the unread rule (ADR 0080) are as they were.
8. **Settings: each window stores only what was changed in it** over what is stored. A list changed in both (the shelves, folders, the watch list) keeps both's entries, and the lists come into the other window at once. The theme, the view and the like don't change in a window under the writer; they are taken at its next launch.
9. **One window syncs at a time** (the Web Lock `writeon_sync`), with the books and the drafts read again from storage first. A deletion for good made in one window while another syncs is kept.

Web Locks alone, around every save, were not enough: a save on the way out can't wait for a lock, and a lock doesn't make another process's `localStorage` arrive sooner. IndexedDB alone was not either, for the same way out.

## Consequences

- With one window open, a save costs one more comparison of two texts. Measured in Chromium with 80 drafts of 3.8 million characters, a save held the page for 22 to 39 ms (24 ms before this change), and 90 to 140 ms when it had another window's save to join. An idle window's joining is done in the idle window.
- A browser without the `storage` event, `BroadcastChannel` or Web Locks still saves safely, since each save looks first. Without Web Locks (Safari before 15.4), two visible windows that sync in the same moment can still send a new draft twice.
- Known limit: a browser delivers another window's save as an event. If two windows save different words to one draft in the same few milliseconds and both close, a third keeps both from the events. With no third window open, or one too busy to be told, only the later save is left.
- Where a browser refuses storage, channels or locks (Scriptable's web view), the page opens and works without them, and Scriptable's own store gets every save and every setting.
- An idle window takes in a paragraph changed elsewhere as a whole draft; two windows writing in different paragraphs of one draft in the same moment get two drafts, not one merged.
- A card, a note or a brief changed in both windows at once makes two drafts too, as words do.
- Tested by `tests/windows.test.js` (the join), `tests/windows-any-order.test.js` (the real window code on a simulated clock: up to three windows writing, saving, closing and following in any order, 150 runs of each of five kinds, and one writer going from window to window who must never find a draft kept twice), `tests/two-windows.e2e.test.js` (the page, in jsdom) and `tests/two-windows.journey.test.js` (two Chromium tabs).
