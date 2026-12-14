# The shelves sync with an account: one sealed record per person, merged three ways on the page

**Status: accepted, 14 December 2026.** The owner's decision "13 December 2026, the shelves sync with an account" is recorded in issue #42: when the author has signed in to the hosted app, the proof shelf, customer words and swipe file sync to their account with the rest of their writing (W4's sync); without an account they stay on the device only, as now; pasted notes read for recurring phrases are still never stored. Slice CM12 brings this.

## Context

The shelves (CM10, `src/shelves.js`) are settings in `writeon_settings_v1`: `proofShelf` ([{ kind, text, source }]), `customerWords` ([string]) and `swipeFile` ([{ text, note }]), each normalised to at most 100 entries kept once by their text, whatever its case. They belong to the author, not to a draft. The hosted app's sync (ADR 0006, W4b; `src/sync.js`) sends only drafts and their meta; settings never leave the device, and some must not (the AI switches, a key typed for the session, the glossary). CM11's `aiSendShelves` (off by default) sends the proof shelf and customer words to the author's AI provider; that is a different destination and a different decision.

## Decisions

1. **Only the three shelves travel, as their own record.** Not the settings object, and not a field in some draft's meta. The page picks the three lists from the settings (`WriteOnShelfSync.pick`, `src/shelf-sync.js`); `aiSendShelves`, keys, the glossary and pasted notes stay on the device. Syncing never changes `aiSendShelves`.
2. **The server keeps one record per person** (`server/lib/shelves.js`, table `shelves`, migration 4): the three lists sealed with AES-256-GCM under the drafts keys (`WRITE_ON_DRAFT_KEYS`, as the author's writing is), bound to the owner and the record's version, with its version (`head`) and time. `GET /api/shelves` reads it (all `null` before the first save); `PUT /api/shelves { base, shelves }` saves it on the version it was read at (`null` for the first), or answers 409 with the current version and changes nothing. Only the current record is kept, no history: the shelves are small reference lists, and the page's own copy stays the first copy. The server accepts only the three lists, each at most 100 entries of a line of text or a flat record of `kind`, `text`, `source` and `note` (1,000 characters each), 1 MiB in all. The record is in the account export (`shelves`), deleted with the account (`ON DELETE CASCADE`) and resealed by `rekey.js`.
3. **The page merges three ways.** The sync book (`writeon_sync_v1`, per person) gains `shelves: { head, last }`, the version and lists last synced. Each pass, after the drafts, reads the account's record and merges it with this device's lists against `last`, entry by entry, an entry known by its text whatever its case (as `src/shelves.js` keeps it once): an entry added on either side is kept (the other side's additions first, then this side's list in its order); an entry changed on one side takes that change (changed on both, this side's stays); an entry goes only when one side deleted it and the other left it as it was. When the account holds no record (a new or restored account), nothing is deleted here: this device's lists are sent whole. The result is saved on the version read; a 409 reads, merges and saves once more, then waits for the next pass. A change made here while the pass was out is merged with what came back, not overwritten.
4. **The same pass, the same moments.** The shelves sync inside the drafts' pass (at sign-in, after a save, every minute while visible, on focus and coming back online), and a change to a shelf asks for a pass three seconds later, as a draft's save does. An offline, failed or signed-out answer is reported as the drafts' are. Opened as a file, as the desktop app or the iPad's build, or signed out, nothing is fetched or sent, as before.

## Considered options

- *The whole settings object synced*: simplest, but sends what must stay on the device (the AI switches, a session key, the glossary the owner kept on the device). Rejected.
- *The shelves in a hidden draft's meta*: no server change, but a draft no one wrote would show in lists and exports, and the drafts' "kept twice" rule would duplicate the shelves on every conflict.
- *The server merges*: it would need the page's rules for an entry's identity and normalisation; keeping the merge in a page module keeps the server a store of sealed records, like the drafts.
- *Last writer wins*: loses an entry kept on one device while another saved. The three-way merge never loses an entry kept on either side.

## Consequences

- What the hosted app stores and sends grows by the three lists (ADR 0006, decision 5's "drafts' text" now covers them). Undoing it: drop the table and the pass; the page's copy is unaffected.
- A pass makes one more request (`GET /api/shelves`), and a `PUT` only when the lists differ from the account's.
- An entry edited so that its text changes counts as one deleted and one added; edited on two devices before either syncs, both texts are kept.
- An older copy of the page on another device doesn't sync the shelves; its lists stay on that device, as before.
- Tested by `tests/shelf-sync.test.js` (pick, merge, the pass), `server/test/shelves.test.js` and `server/test/shelves-routes.test.js` (the record, its limits, sealing, conflicts, export, deletion and the `security:` rules), `server/test/rekey.test.js`, `tests/shelf-sync.e2e.test.js` (the page: only the shelves go, another device's entries come in, a deletion goes out, pasted notes never sent, a change sent a few seconds later, signed out nothing) and `tests/sync.journey.test.js` (Chromium and the real server, two devices).
