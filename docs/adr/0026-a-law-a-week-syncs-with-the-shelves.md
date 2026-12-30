# A law a week's start date and notes sync as another list of the shelves' record

**Status: accepted, 15 December 2026.** Amends [ADR 0014](0014-the-shelves-sync-with-an-account.md) and follows [ADR 0021](0021-the-problem-log-and-positioning-card-sync-with-the-shelves.md). The owner's decision "15 December 2026, storage: yes" is recorded in issue #166: L5's start date and one-line note per law are kept with the account and synced like the shelves; without an account they stay on the device. Slice ML1 brings them.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the course is gone from the page (`src/law-week.js`), so decision 1 describes entries no screen writes or reads. They stay in the `lawWeek` list, carried as they are ([ADR 0094](0094-synced-lists-are-carried-apart-from-their-screens.md)); decisions 2 to 4 still hold. The 22 laws (`src/marketing-laws.js`) stay.

## Context

A law a week (option L5, `src/law-week.js`) is an opt-in 22-week course in Al Ries and Jack Trout's 22 laws of marketing (`src/marketing-laws.js`, the app's own words, credited). It needs to remember two things: the day the author started, so every device shows the same week, and the one-line note the author leaves on each law, so that after 22 weeks the notes come out as a draft. Like the shelves, the problem log and the positioning card, they belong to the author, not to a draft, and are small: one date and at most 22 lines.

## Decisions

1. **A setting on the device, as a list.** The page keeps `lawWeek` in `writeon_settings_v1`: `{ kind: 'start', text: 'YYYY-MM-DD' }` (the local date the course began; at most one) and `{ kind: 'note', law, text }` (one line, 280 characters at most, one per law, `law` a law's id). An empty list is no course: the course is off until the author turns it on (Settings, Writing habits), and turning it off removes the start and keeps the notes. Starting again after 22 weeks sets a new start and keeps the notes.
2. **One more list in the shelves' record, not a new table.** `WriteOnShelfSync.NAMES` and the server's accepted names gain `lawWeek`, so it is sealed under the drafts keys, in the account export (`shelves`), deleted with the account and resealed by `rekey.js` with no change to any of them, and no migration. The server checks its fields: `kind`, `law` and `text`, each a line of text.
3. **A save that leaves it out keeps it**, as ADR 0021 decided for the problem log and the card: a page from before ML1, still open on another device, never empties it.
4. **Merged as the shelves are, an entry known by its kind and law.** One start and one note a law: a restart on one device and nothing there on the other takes the restart; a note edited on both sides before either syncs keeps this device's.
5. **Sent nowhere else.** Nothing in ML1 sends the course to an AI provider; a later slice that does will do so only under `aiSendShelves` (off by default), as the owner's decision says.

## Considered options

- *An object `{ start, notes: { law: text } }`*: simpler to read, but a merge of its own; as a list it merges entry by entry with the code the shelves already use.
- *A sibling record and table*: the same sealing, export, deletion and rekey written again, and another request in every sync pass, for one date and 22 lines (ADR 0021's reasoning).
- *The start date on the device only*: each device would count its own weeks, and two devices would show different laws.

## Consequences

- What the hosted app stores grows by one small list in an existing sealed record. Undoing it: drop the name from the page and the server; the record's other lists are unaffected, and the device's copy stays.
- No extra request: the shelves' `GET`/`PUT` carries it.
- Tested by `tests/law-week.test.js`, `tests/shelf-sync.test.js` (the merge by kind and law; a record from an older page deletes nothing), `server/test/shelves.test.js` (fields, kept when left out, sealing) and `tests/law-week.e2e.test.js` (the switch, the Library's line, the Lab's question, the exercise and notes as drafts, the sync; signed out nothing sent).
