# At boot, Write_On starts from whichever stored copy of the drafts holds the newer edits

**Status: decided by Claude, 11 December 2026 (a fix to rev_04's recovery store; easy to undo).**

Rev_04 keeps two copies of the drafts in the browser: localStorage (the primary copy, read synchronously at boot) and IndexedDB (a recovery copy, written on every save). In Chromium, two faults made the recovery copy useless in the cases it exists for:

- **localStorage cleared** (by the browser, a privacy tool, or a reset): boot found no drafts, made a Welcome draft and saved it to both stores before reading IndexedDB, so the save overwrote the drafts it was meant to recover.
- **localStorage full** (long drafts with inline images reach the 5 MB quota): saves reached only IndexedDB ("Saved to recovery store"), but boot read the stale localStorage copy and never looked at IndexedDB.

## Decisions

1. **Boot compares the two copies** (`src/storage-policy.js`, `chooseDocsPayload`): it takes the recovery copy when it holds a draft edited later than any in the local copy, or when it is the only copy; otherwise the local copy.
2. **A Welcome draft is saved only after the recovery copy is read**, so it never overwrites drafts it hasn't seen.
3. **The switch happens only before the first edit.** If someone types before IndexedDB answers (a few milliseconds), their session stands and is saved as usual. *(Replaced by [ADR 0080](0080-nothing-stored-is-written-over-unread.md): both are kept.)*
4. **One IndexedDB connection is reused** for the page's life, not one per save.

## Consequences

- After the switch the recovery copy is written back to localStorage where it fits; a toast says the drafts were restored.
- The rule compares `updatedAt`, which the active draft's save sets (and, since [ADR 0081](0081-several-windows-on-the-same-drafts.md), a mark on any draft): a recovery copy that differs otherwise only in an inactive draft counts as no newer. That matches how saves happen.
- Tested by `tests/storage-policy.test.js` (the rule) and `tests/browser.journey.test.js` (both cases, in Chromium with real IndexedDB).
