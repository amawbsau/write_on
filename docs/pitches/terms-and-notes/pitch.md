# Leave a note or mark a term mid-sentence, and keep writing

Status: bet 29 December 2026

## Problem
Mid-sentence in a report, the owner uses a term the reader will need defined, or writes a claim that needs a reference. Stopping to deal with it breaks the sentence; not stopping means a bracket left in the text to be found by eye later, or the thought lost. The owner wants both to be "quick to add (e.g. a [ ] format in plain typed text), and then disappear from the text in the focused writing view". Why now: reports are the owner's real work, and the cut leaves room for it.

## Appetite
Medium (the owner, 29 December): 2 or 3 briefs, about an hour of the owner's. The glossary section is the first thing to drop.

## Solution
Two marks typed in the flow: `[? find a reference]` leaves a note; `[= thermal bridge]` marks a term. Both are saved in the `.md` exactly as typed. The owner picked the "tucked away" behaviour from three mock-ups.

![Breadboard: a note and a term, from typing to the glossary](flow.png)
Where each mark goes after it is typed.

- **While you are in the paragraph** the marks show as typed.
- **When you move on, in Write**, the note is hidden and a small dot sits in the margin; the term's words stay with no mark. Edits and Review show the note dimmed in place and the term with a dotted underline. This reuses how ghosts hide, including the guard that stops hidden text being deleted unseen.
- **Leaving the app**: a note is never counted as words and never leaves in any export; a term's words leave as ordinary text. Both go through the one gate every export already uses.
- **The Lab** lists "To develop" (each with Show me) and "Glossary" (each term once).
- **Before a piece goes out**, the existing check that finds TK and TODO also says how many notes are still open.
- ~ **Insert glossary** adds a Glossary section at the end of the draft with a line per term, or adds the missing terms to one already there. You write the definitions in the draft itself, so they are ordinary text that exports. Nothing new is stored.
- ~ A tick on a note that is done.

## Rabbit holes
- **`[= x](address)` is a link.** A mark followed by `(` is read as a link, as today.
- **Brackets inside a note.** A note ends at its matching bracket and can hold a citation; it cannot hold a take, a ghost or another note.
- **The check before export reads text with notes already removed.** It gets its own count of open notes, taken from the marks.
- **The CriticMarkup export** leaves notes out, as the other exports do. Changing what it writes would make older exports look altered.
- **An older copy of the app** shows and exports the brackets as typed. Accepted: it fails visibly, not silently.
- **The glossary list already in Settings** (one for all writing, which the Lab asks about) is left alone and not merged. *(31 December: its field and the check went with the brief, removal 13; the stored list is carried, `docs/CUT.md`.)*
- It adds two marks to how the working `.md` is read, so the first brief is a design slice with a short ADR.

## No-gos
- No dates, owners or priorities on a note.
- No list across drafts.
- No definitions written by AI.
- No change to margin notes, Things to verify or source cards.
- No new stored field and nothing new synced.

## Answers
- **The owner:** picked A, tucked away like a ghost; the marks `[? note]` and `[= term]`; "A list per draft, inserted on request"; Medium.
- **Taken by default:** definitions live in the draft's Glossary section, not in a stored list; notes are left out of the CriticMarkup export.

## The bet
Done is: writing a report, the owner types `[? find a reference]` and `[= thermal bridge]` without stopping, sees a clean page in Write, finds both again in the Lab, and sends out a Word file with neither bracket in it. If it runs out: drop the tick, then Insert glossary, then fall back to the note left in place and dimmed (option B). Bet, reshape or leave.
