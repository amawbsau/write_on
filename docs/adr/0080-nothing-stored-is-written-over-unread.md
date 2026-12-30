# The app never writes over something stored that it failed to read

**Status: decided by Claude, 26 December 2026 (stream #188, `failed-reads`; amends ADR 0002 and ADR 0009).** Nothing new is stored: no new key, no new field.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the Scriptable build is gone, and with it decision 8 and what is said of it below. The rest stands.

## Context

The page's one way of reading IndexedDB answered null both for "nothing stored" and for an open or a read that failed. What came after took the null for "nothing there" and wrote over it. Reproduced on `main`:

- **A draft's older snapshots:** one failed read, and the next snapshot moved to the archive replaced the whole archive with itself.
- **The drafts:** with `localStorage` empty (cleared by the browser) and the recovery copy's read failing, opening the page was enough: the first launch's empty draft and the sample were saved over every draft. With `localStorage` older than the recovery copy, the first save did the same to the newer words. Typing before a read that did succeed also dropped the newer copy (ADR 0002, decision 3).
- **Two windows:** each kept the archive as it first read it, and wrote over what the other had added.
- **On the iPad's Scriptable build:** a `write_on_state.json` that couldn't be read (not yet downloaded from iCloud) opened the app as new, and its first save replaced the file.

## Decisions

1. **"Nothing stored" is said only by a read that succeeded** (`src/device-db.js`): a failed open or read rejects. A connection that fails is dropped, so the next try opens another.
2. **An archive is changed in one read-and-write transaction** (`update`), never from a copy in memory. A failed read ends the transaction, so nothing is written; the snapshots stay with the draft until a later change succeeds. Two windows' changes follow each other.
3. **What is stored in an archive but damaged stays in it**, first in the list, as an entry in the snapshots' own shape (its id starts `damaged_`, its `blocksJson` is the text as found). New history goes on after it. Time-Lapse doesn't show it and says so; a time limit leaves it.
4. **Until the recovery copy has been read, saves go to `localStorage` alone** (`src/recovery-ui.js`). The read is tried again after a second, then at longer waits up to a minute; ten seconds with no answer counts as a failure. The writer is told once in a message, and in the save status for as long as it lasts. Nothing is deleted for good meanwhile, and the launch isn't taken for a new writer's.
5. **Meanwhile a draft's `updatedAt` stays as it was when the page opened, and a draft made since has none.** `editedAt` moves on. So if the page closes before the copy is read, the next launch still finds the recovery copy the newer (ADR 0002's rule, unchanged), and `editedAt` after `updatedAt` says which drafts were written in without it.
6. **Once read, both are kept** (`joinDrafts`). The stored drafts come back; a draft written meanwhile stays beside them; one changed in both becomes two drafts, as a sync conflict does, the stored version under a new id and with no file. The writer stays in the draft they are typing in. This replaces ADR 0002's decision 3.
7. **A damaged recovery copy waits for the writer**: it is left as it is until they press "Use these drafts".
8. **Scriptable's script doesn't open Write_On without the drafts it couldn't read**: "Try again" or "Close".

## Consequences

- A draft deleted while the recovery copy was unread can come back with it. Losing nothing was put first.
- While it is unread there is one copy of the new words, not two; if `localStorage` is full as well, the save says it failed.
- A browser that never lets the page open its database shows the message at every launch.
- Two windows' **drafts** are joined, not written over, since [ADR 0081](0081-several-windows-on-the-same-drafts.md). A `localStorage` value that is there but damaged is set aside before it is replaced, since [ADR 0082](0082-a-damaged-stored-value-is-set-aside.md); the sync's books are not.
- Tested by `tests/device-db.test.js`, `tests/storage-policy.test.js`, `tests/snapshots.test.js`, `tests/failed-reads.e2e.test.js`, `tests/scriptable-script.test.js`, and with Chromium's own IndexedDB by `tests/failed-reads.journey.test.js`.
