# A damaged stored value is set aside before it is written over

**Status: decided by Claude, 26 December 2026 (stream #188, `keep-damaged`), on the owner's yes of the same day to a new key on the writer's own device; amends ADR 0002, ADR 0080 and ADR 0081.** One new key, `writeon_damaged_v1`, in `localStorage` and in the page's database. No other value changes shape.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the Scriptable build is gone; what is said of it below no longer applies.

## Context

A `localStorage` value that was there but couldn't be parsed read as empty, and the next save wrote over it: the drafts, the settings with the shelves in them, the writing log, the starters kept for later, and where each draft was left off. What each reader did with a value that parses but has the wrong shape, tried on `main`:

- **Drafts without a `docs` list**, or a list where the object should be: as if nothing were stored.
- **One bad draft among good ones** (null, words, no paragraphs, a paragraph with no takes, a title or an Overflow of another kind): the launch stopped with an error and the page never opened.
- **A part of a draft's `meta` of another kind** (scratch notes that aren't text, a snapshot list that isn't a list): replaced by its default.
- **Settings:** a shelf, a word list or a folder list that isn't a list read as empty, and an entry of another kind in one was dropped. The **log**, the **starters** and the **places** dropped what wasn't sound, silently.

## Decisions

1. **Damaged means that something would be lost**: a value is damaged when it holds something that wouldn't be there once the app had read it and stored it again (`src/damaged.js`, pure). An empty value isn't. A choice of the wrong kind (a theme that is a number) isn't looked at, nor is a field the app doesn't know, which may be a later version's.
2. **Every read and write of the five values goes through one place** (`src/damaged-ui.js`), which looks at a value before it is first written over: at launch, and when another window has changed it. A damaged one is set aside as it was found, with which value it was and when. Then the app carries on as it did: for the drafts, the recovery copy, else a first launch's.
3. **Bad drafts are left out and the rest open.** Of two copies as new as each other the whole one is taken; a draft that the newer copy has only damaged comes back from the older. A recovery copy damaged in part is set aside too; one damaged whole still waits for the writer (ADR 0080).
4. **Where it is kept.** First in `localStorage`, in the same turn, so that nothing waits; then moved to the database, which has far more room, `localStorage` keeping only its name and its moment.
   - No room in `localStorage`: the database alone. Until it has the copy nothing is written over the value; the page is open meanwhile, and what was to be stored is stored once it has.
   - No database: the copy stays in `localStorage`, and moves at the first launch that has one.
   - Neither: **the value is held as it is until the writer chooses**, in the message or in Settings. They can write; drafts are saved in the recovery copy if the database takes them, and if nothing does the save status says that the save failed.
   - `localStorage` refused altogether (Scriptable's web view): nothing is there to find, and the app opens and saves to its own store as before.
5. **Ten copies at most, and an earlier one is never replaced.** The same value found again has the same id and is kept once. The eleventh is held, as in decision 4, until a copy is deleted; it then takes the place. Ten, because all five values can be damaged at once, twice over. A list of copies that is damaged itself is never written over.
6. **The writer is told once**, in one message for all that was found, with "Show in Settings". The copies are listed in **Settings › Library & backup**, under the backup buttons, only while there are any: each with "Save as a file" and "Delete", which has an Undo. Not in the Library: on a phone its head is one line and the backup block a menu, and a thing this rare shouldn't take a place there.
7. **It stays on the device**: in no backup, never synced, sent or logged; the list says so.
8. **A key or password is taken out before a copy of the settings is kept.** Settings are stored without them, but this is raw text and might be from a version, or an edit, that wasn't so careful. They are found by name, however the text is cut off or escaped, and by the look of a key where the name is damaged. The copy then says that something was taken out. Everything else is kept character for character. A short secret whose name is damaged too can't be known from other words.
9. **Several windows.** Two that find the same value keep it once and tell of it once. A window that couldn't read a draft stores without it, which ADR 0081 took in another window for a deletion: now, when drafts have been found damaged since a window last knew what was stored, a draft missing from what is stored isn't taken as deleted. A damaged value that turns up while a window holds the drafts is set aside and answered with those.

A write half finished isn't mistaken for damage: `localStorage` replaces a value whole, so a window sees the old one or the new one, never a part.

## Consequences

- A file saved from a copy is UTF-8: half of a character (a lone surrogate), which UTF-8 can't write, becomes "�" in the file. The copy itself keeps it.
- At launch, and when another window has stored, the drafts are parsed once more: under 10 ms for 3.8 million characters (Node). A window's own saves parse nothing more.
- Not settled: the settings also have a second copy in the database, which nothing reads and which the next save replaces. Reading it when the first is damaged would bring the shelves back. The sync's books, if damaged, still read as empty.
- Tested by `tests/damaged.test.js`, `tests/storage-policy.test.js`, `tests/damaged.e2e.test.js` (an IndexedDB and a `localStorage` that can be full, two windows) and `tests/damaged.journey.test.js` (Chromium's own storage, and the owner's phone at 384 px).
