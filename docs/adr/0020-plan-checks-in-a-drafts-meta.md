# Plan checks: a draft's experiment cards and its other readers are lists in its meta; an estimate pad is a fenced block in its text

**Status: accepted, 15 December 2026.** The owner marked H3 (experiment cards), N6 (estimate pad) and N7 (who else reads this) "do now" on 15 December 2026, and said yes the same day to storing what those cards said they would store: the experiment cards and the readers list in each draft's own data, sealed, synced, in backups and deleted with the draft, like the brief (stream #147, "Owner decisions"). Slice TS2 builds them.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the Lab's Plan section is gone, with experiment cards, the list of readers the draft says nothing to and estimate pads (`src/experiments.js`, `estimates.js`, `lab-plan-ui.js`; `planParts` in `piece-kinds.js`), so decision 5 and the parts of decisions 1 and 4 that read them no longer hold. `meta.experiments` is carried, on the device, in sync and through Source view, read by nothing; a pad is a code block. The brief still names the other readers (`meta.readers`, `src/readers.js`, `brief-readers-ui.js`), and the persona reader still reads as one of them, asked from under Marketing in the Lab (`tests/cut-plan-checks.e2e.test.js`, `tests/sync.test.js`, `server/test/account-routes.test.js`).

**The cut, 31 December 2026** ([CUT.md](../CUT.md)): the brief and the persona reader are gone too, with `src/brief.js`, `readers.js` and `brief-readers-ui.js`, so nothing of decisions 2, 5 and 6 is left but the storing: `meta.brief` and `meta.readers` are carried as they are, read by nothing and sent to no AI provider (`tests/cut-brief.e2e.test.js`).

## Context

A draft is stored whole in `writeon_docs_v1` (with the IndexedDB recovery copy, ADR 0002); the hosted app's sync sends its title, working Markdown and `meta`, less `LOCAL_ONLY` (`src/sync.js`), and the server keeps `meta` sealed as given (ADR 0006). The brief and the switch for the clear writing and marketing checks are `meta.brief` and `meta.clearWriting` (#42, CM1); backed claims are `meta.backedClaims` (CM2). Nothing of the #42 and #147 streams shows on a draft with the checks off.

## Decisions

1. **Experiment cards are `meta.experiments`**, a list of `{ id, belief, test, measure, decide, result }`, each a trimmed string of at most 400 characters, at most 30 cards (`src/experiments.js`). A card with every field empty isn't stored; with no cards the field is absent. A card without a result counts as untested.
2. **The other readers are `meta.readers`**, a list of `{ role, who, cares }` with `role` one of `signs`, `pays`, `uses`, `blocks`, one row per role, `who` at most 80 characters and `cares` at most 160 (`src/readers.js`). Only rows that name someone or something are stored; with none the field is absent.
3. **Both travel as meta.** Neither is in `LOCAL_ONLY`, so the sync sends them sealed, the server's backups hold them, and they go when the draft is deleted. A Source round trip keeps them (`Experiments.metaFields`, `Readers.metaFields`). The server needs no change.
4. **An estimate pad stores nothing new.** It is a fenced code block with the info string `estimate` in the draft's text (one part a line, `label: low to high · source`), so it is saved, synced and exported as Markdown like any code block; the Lab reads it each time.
5. **Shown only while the draft has the checks on**, in a Plan section of the Lab; the readers are named in the brief card, beside the brief's reader, as the field `readers` of TS1's kinds (ADR 0019), and the Lab's Plan lists who the draft says nothing to. Which Plan parts show follows the kind of piece, a column of `KINDS` in `src/piece-kinds.js` (`planParts`): a marketing piece shows only its readers, a problem statement its readers and estimate pads, a proposal, strategy, decision memo or no kind all three. Turning the checks off hides the section and keeps what is stored, as it does the brief.
6. **Sent only when asked.** The readers go to an AI provider only when the author asks the persona reader to read as one of them, with a provider set up, as the brief goes now (CM11); nothing else here leaves the device except by sync.

## Consequences

- Undoing this is easy: dropping `meta.experiments` and `meta.readers` leaves drafts as they were; nothing else reads them. A pad left in a draft stays a code block.
- An older copy of the app keeps both fields when it saves (it sends `meta` as it has it) and shows a pad as a code block.
- Tested by `tests/experiments.test.js`, `tests/estimates.test.js`, `tests/readers.test.js`, `tests/piece-kinds.test.js` (the parts by kind), `tests/sync.test.js` (they travel) and `tests/plan-checks.e2e.test.js` (the Plan section in jsdom: off with the checks, cards and readers stored and read back, a pad inserted and read, the persona reader as one of them, Source).
