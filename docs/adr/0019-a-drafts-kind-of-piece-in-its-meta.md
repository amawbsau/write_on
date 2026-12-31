# A draft's kind of piece is a field in its meta, beside the brief; the brief, the scaffolds and the Lab's lenses follow it

**Status: accepted, 15 December 2026.** The owner marked option X1, "Kinds of piece", as "do now" on 15 December 2026 and approved storing the kind in the draft's own data beside its brief (issue #147, "Owner decisions"). Built in slice TS1 with the strategy kernel and bad-strategy lens (S1) and the pre-mortem and red-team cards (H2).

**The cut, 31 December 2026** ([CUT.md](../CUT.md)): kinds of piece are gone, with the picker, `src/piece-kinds.js`, `src/strategy.js`, the strategy kernel and the pre-mortem cards, so decisions 3 and 4 and the Consequences' tests no longer apply. Every draft behaves as one with no kind. `meta.pieceKind` stays where it is (decisions 1 and 2 as to storage): the app reads it nowhere, never writes or removes it, carries it with the rest of a draft's meta through Source view and sync, and still merges it across windows (`src/windows.js`). The red-team and Rumelt cards stay, in the Plans group. (Later the same day the brief and the sceptic went as well.)

## Context

A draft's brief (`meta.brief`) and its switch for the clear writing and marketing checks (`meta.clearWriting`) live in its meta (issue #42, CM1), travel with it through rename, duplicate, Source edits, backups and the hosted app's sync, and are deleted only with it. Every check of that stream assumed a marketing piece: it asked a strategy for a call to action and a "so what?" for the reader. The thinking and strategy stream (#147) needs the draft to say what it is, and its later slices (experiments, readers, positioning, channels) key off the same answer.

## Decisions

1. **The kind is `meta.pieceKind`**, one of `marketing`, `proposal`, `problem`, `strategy` or `decision` (`src/piece-kinds.js`). Absent means none, which is the default and keeps every field, lens and scaffold exactly as before; choosing "Not set" removes the field. A value this version doesn't know reads as none and is not written back by the brief (an older or newer copy keeps what it has until the author picks again).
2. **It travels as meta**, like the brief: not in `LOCAL_ONLY` (`src/sync.js`), so the sync sends it and the server keeps it unread; a Source round trip keeps it (`PieceKinds.metaFields`, beside `Brief.metaFields`). It is not in the `.md` export, as the brief isn't (#42, 13 December 2026).
3. **It is picked in the brief**, at the top of the form, with a line saying what the kind's checks are. Choosing a kind never turns the checks on, and with the checks off nothing of it shows.
4. **What follows the kind** is a table in `src/piece-kinds.js`, one row a kind:
   - the brief's fields shown and what they are called (a strategy has no call to action or awareness, and its one thing is "The guiding policy, in a sentence"). A hidden field keeps its text, shows again if the kind changes back, and is left out of the Lab's summary, the checks and what the AI options send;
   - the Lab's lenses left out (a problem statement, strategy or decision memo has no "so what?") and added (a strategy gets the bad-strategy lens, `src/strategy.js`, after Rumelt);
   - the scaffolds offered (a strategy, decision memo or proposal the strategy kernel; a marketing piece PAS, AIDA and BAB) and the group the prompt cards open at (Plans for strategies, decisions and proposals). Every group stays reachable;
   - whether the sceptic (CM11) reads the draft as a plan: objections aimed at the diagnosis, the choice, whether the actions follow, the assumptions and how it fails, not the copy.

## Consequences

- Easy to undo: dropping `meta.pieceKind` leaves drafts as they were; nothing else reads it.
- A new kind, or a change to what one shows, is a row in the table and its tests; later slices of #147 add their checks by kind the same way.
- An older copy of the app ignores the field and keeps it when it saves (it sends `meta` as it has it).
- Tested by `tests/piece-kinds.test.js` (the table), `tests/strategy.test.js` (the lens), `tests/prompt-cards.test.js` and `tests/ai-options.test.js` (the Plans cards, the kernel, the plan-reading sceptic) and `tests/thinking-strategy.e2e.test.js` (the picker, storage, reload of the meta through Source, the Lab, the idea tools and the sceptic, with the checks on and off).
