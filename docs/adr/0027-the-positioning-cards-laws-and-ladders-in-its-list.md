# The positioning card's laws and reader's ladders are entries of its list

**Status: accepted, 15 December 2026.** Amends [ADR 0021](0021-the-problem-log-and-positioning-card-sync-with-the-shelves.md). The owner's decisions "15 December 2026, storage: yes" and "copyright: own words, credited" are recorded in issue #166: L4's four new fields on the positioning card and L7's ladders (fields, rungs, rivals' names) are kept with the card and synced like it; without an account they stay on the device; nothing goes to an AI provider except under `aiSendShelves`. Slice ML2 brings them.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the card's laws and the reader's ladders are gone from the page (`src/positioning-laws.js`, `ladder.js`), so decisions 1, 2 and 4 describe entries no screen writes or reads. They stay in the `positioning` list, carried as they are ([ADR 0094](0094-synced-lists-are-carried-apart-from-their-screens.md)); the server still checks `rungs` and `you` (decision 3).

## Context

ADR 0021 keeps the positioning card as a list of `{ kind, text }` entries, one of the shelves' record's lists, merged entry by entry and known by kind and text. ML2 reads the card through Ries & Trout's laws of positioning: the word you want to own (Focus), the field you could be first in (Category), the rung you're on now (Ladder), what you've given up (Sacrifice), and a draft that claims a word the card lists as a rival's (Exclusivity). The reader's ladder draws one ladder per field you compete in, with you and your rivals on its rungs.

## Decisions

1. **More kinds of the same entry.** `word`, `firstIn`, `rung` and `givenUp` (one each) and `rivalWord` (twenty at most, like the words to use and avoid) are kinds of `{ kind, text }` (`src/positioning.js`). The rivals' words are what the L4 card's "a word you listed as a rival's" needs: they are words, like the card's words to use and avoid, not a fifth field of the business.
2. **A ladder is one entry.** `{ kind: 'ladder', text: the field, rungs: the rivals' names top first, one a line, you: your rung (0 the top) }`, five ladders at most, seven rivals each, a name once whatever its case. Known by its kind and field like any entry, so a ladder changed on one device wins over the same ladder left as it was on another, and two ladders for different fields merge side by side.
3. **The server checks the two new fields.** The card's entries may carry `rungs` (a line of text, a thousand characters at most, as every text) and `you` (a whole number, as a problem's `heard`). Nothing else changes on the server: the same sealed record, export, deletion and rekey (ADR 0021).
4. **Asked, credited, never rewritten.** The laws' titles, the app's own one-line paraphrases and every question are in `src/positioning-laws.js`, credited "Ries & Trout" (in full: Al Ries and Jack Trout, *The 22 Immutable Laws of Marketing*, 1993) and written fresh. A draft's question about a rival's word is the positioning lens's (kind `rivalWord`), shown only for a draft with the checks on whose kind speaks for the business; its margin note is tagged "Ries & Trout, Exclusivity".
5. **Sent nowhere else.** Nothing in this slice sends the card or the ladders to an AI provider.

## Considered options

- *A sibling list for the ladders* (`ladders` beside `positioning` in the record): its own server checks, its own "kept if left out" rule and a merge key of its own; the owner asked for them kept with the card, and as entries they ride its merge and checks.
- *One entry per rung* (`{ kind: 'rung', field, text, at }`): a rival's name on two ladders would be one entry by kind and text, and a move would change several entries at once, which a three-way merge could tear apart.
- *Rivals' words on each ladder's rival*: richer, but asks for a word per rival before the check can work, and stores more than the L4 card said.

## Consequences

- What the hosted app stores grows by a few small entries in an existing sealed record. Undoing it: drop the kinds from `src/positioning.js` and the two fields from the server's check; the card's other entries are unaffected.
- A page from before ML2, still open on another device, keeps only the kinds it knows when it tidies the card after a sync; its next save would then read the new entries as deleted there and remove them from the account. A reload brings the new page; the hosted app serves the new page to every new load.
- Tested by `tests/positioning.test.js`, `tests/positioning-laws.test.js`, `tests/ladder.test.js`, `server/test/shelves.test.js` (the ladder's fields), `tests/lab-view.test.js` and `tests/margin-notes.test.js` (the rival's word, credited), and `tests/positioning-ladder.e2e.test.js` (the fields, the questions, the suggestion from the problem log, the draft's question, the ladder by arrow, button and drag, the sync).
