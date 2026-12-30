# The problem log and positioning card sync with the shelves: two more lists of the same record

**Status: accepted, 15 December 2026.** Amends [ADR 0014](0014-the-shelves-sync-with-an-account.md). The owner's decision "15 December 2026, storage: yes" is recorded in issue #147: the problem log (P1) and the positioning card (M1) are account-wide records that sync with an account like the shelves; without an account they stay on the device. Slice TS3 brings them.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the problem log and the positioning card are gone from the page, with their tabs, the brief's start from the card and the card's lens (`src/problem-log.js`, `positioning.js`), so decision 1's screen rules and the lens no longer hold. The two lists stay: in the settings, in the shelves' record and on the server as decisions 2 to 4 describe, carried as they are by `src/synced-lists.js` ([ADR 0094](0094-synced-lists-are-carried-apart-from-their-screens.md)) and read by no screen (`tests/cut-positioning.e2e.test.js`, `tests/shelf-sync.test.js`, `server/test/shelves.test.js`).

## Context

The problem log is one list, across every draft, of the problems people tell the author about: each in the client's words, who has it, how often it's heard, how painful it is, what they do now, and how well it fits the author's work (`src/problem-log.js`). The positioning card is one card for the business: who you serve, the problem, what you do differently, three proof points, and words to use and avoid (`src/positioning.js`). Like the shelves, they belong to the author, not to a draft, and are small. ADR 0014 gave the shelves one sealed record per person (`server/lib/shelves.js`, table `shelves`), merged three ways on the page (`src/shelf-sync.js`) inside the drafts' pass.

## Decisions

1. **Settings on the device, like the shelves.** The page keeps `problemLog` ([{ text, who, heard, pain, now, fit }], a hundred at most, each problem once by its words whatever their case) and `positioning` ([{ kind, text }], `kind` one of who, problem, different, proof, use, avoid; one each of the first three, three proofs, twenty words each to use and avoid) in `writeon_settings_v1`. The card is stored as a list, not an object, so it merges as a shelf does. Without an account, opened as a file, as the desktop app or the iPad's build, they stay on the device, as the shelves do.
2. **Two more lists in the shelves' record, not a new table.** `WriteOnShelfSync.NAMES` and the server's accepted names gain `problemLog` and `positioning`; so the record stays sealed under the drafts keys, in the account export (`shelves`), deleted with the account and resealed by `rekey.js` with no change to any of them, and no migration. The server checks each list's own fields: a problem's six (`heard` a whole number to 100,000, the rest a line of text) and the card's `kind` and `text`; a customer word or proof can't carry a problem's fields.
3. **A save that leaves them out keeps them.** A copy of the page from before TS3, still open on another device, sends only the three shelves. The server stores a missing shelf empty, as before, but keeps a missing `problemLog` or `positioning` as the current record has it, so an older page never empties them (and so never makes the next device's merge read them as deleted there).
4. **Merged as the shelves are, the card's entries known by kind and text.** A problem is known by its words, whatever their case (a count heard again on one device is a change there, and wins over no change here). A card entry is known by its kind and its text, so a word both used and avoided is two entries. Changing who you serve on two devices before either syncs keeps both texts; the card shows the first, and the author keeps one.
5. **Sent nowhere else.** Nothing in this slice sends the log or the card to an AI provider; a later slice that does will do so only under the existing separate setting for the shelves (`aiSendShelves`, off by default), as the owner's standing rule says. Pasted notes read for recurring phrases are never stored, here as on the Customer words tab.

## Considered options

- *A sibling record and table* (`problem_log`, `positioning`, migration 8): the same sealing, export, deletion and rekey written again, and two more requests in every sync pass. The shelves' record already does all of it, and the lists are as small.
- *The card as one object, last writer wins*: simpler to read, but a different merge from the shelves'; as a list it merges entry by entry and nothing typed on one device is lost.
- *Older pages' saves empty the new lists* (ADR 0014's rule for a missing shelf): an older page still open would wipe the log on the server, and the next pass on a new page would read that as a deletion there and delete it here too.

## Consequences

- What the hosted app stores grows by two small lists in an existing sealed record (ADR 0006, decision 5's "drafts' text" covers them as it covers the shelves). Undoing it: drop the two names from the page and server; the record's other lists are unaffected, and the device's copies stay.
- No extra request: the shelves' `GET`/`PUT` carries them.
- The export's `shelves` holds them when kept; its fields are otherwise unchanged.
- Tested by `tests/problem-log.test.js`, `tests/positioning.test.js`, `tests/shelf-sync.test.js` (the merge by kind and text; a record from an older page deletes nothing), `server/test/shelves.test.js` (fields, kept when left out, sealing), `tests/problems-positioning.e2e.test.js` (the tabs, the brief from the card, the lens, the sync, signed out nothing sent) and `tests/sync.journey.test.js` (Chromium and the real server, two devices).
