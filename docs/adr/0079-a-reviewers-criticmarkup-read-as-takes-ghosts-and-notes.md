# A reviewer's CriticMarkup read as takes, ghosts and notes

**Status: decided by the owner, 27 December 2026 (stream #259, slices K5 and K7: fq-29, EN-05 A); the mapping below decided by Claude and easy to undo.**

## Context

Write_On exports a draft as CriticMarkup for a reviewer (`src/critic-markup.js`), and nothing read the file that came back. The app already has a thing for each kind of mark, and a new kind of thing stored would touch the working `.md`, sync and every export.

## Decisions

1. **The mapping.** Nothing new is stored: once read in, a mark is an ordinary piece of the draft.

   | In the file | In the draft |
   |---|---|
   | `{~~old~>new~~}` | a take, `{old \|\| >new}`, the reviewer's words showing |
   | `{++added++}` | a take whose other wording is nothing, `{ \|\| >added}` |
   | `{--struck--}` | ghosted words, `{~~struck~~}` |
   | `{>>comment<<}` | a margin note, `[comment]{.marginnote}` |
   | `{==words==}` | the words; with no comment straight after, a margin note says they were highlighted |

   It is the export's own mapping backwards, so an export read back is the draft it was made from, but for two things: a take's third wording and any after it, which the export writes as a comment (`{>>Another take: …<<}`), come back as a margin note, since a reviewer's comment is always one, whatever its words; and a side note comes back as a margin note.
2. **The reviewer's words show, and nothing is decided for the writer.** The other wording is in the take, the struck words are on the page, and the check before an export lists both as open.
3. **One by one** a change is taken or refused as any take or ghost is. **All at once** is in the notice shown when the marks come in: Take all, Refuse all. Each is one undo step, touches only what the reading made and is still open, and leaves notes alone, and the takes and ghosts that were in the draft before a paste. **Every mark in a file is a change**, the writer's own takes and ghosts among them when the file is the app's export: the export writes them as a reviewer writes a change, so nothing in the file tells them apart. The notice says so beside the two buttons, says "marks in this file" and never whose they are (the owner's answer of 28 December; the export is to mark the writer's own in a slice of its own). In a draft the reviewer's pieces are known by where they are, never by what they say (`src/review-marks.js`): noted as they are read in, and followed at every save while the notice stands, in memory only. A role is carried across an edit only where the edit leaves no doubt: the piece stands in what is the same before and after it, and the paragraph held none of the writer's own alike. Otherwise it stays open, neither button touches it, and the notice counts it ("1 can't be told from your own marks now"). Following is done after the draft is stored, and a fault in it is caught: it never stands in the way of a save. The notice lasts until it is closed or answered: a word about a file stands in front of it and then gives way.
4. **A mark over several paragraphs is one in each**, inside its heading, list or quote mark, because a take or a ghost is in one paragraph.
5. **Refuse all gives back exactly the writer's text, Take all exactly the reviewer's: character for character, and in the same kinds of paragraph.** A mark is judged by its result, not its form. It is read, settled both ways, and the blocks compared, as they are stored, with those the marks themselves come to: kind, level, number, start and text. Only the notes made for the reviewer are taken out of the comparison, each known for one, and nothing else is set aside. This is asked of each stretch between blank lines, then of the whole text; the marks that stop it are found by halves and left as typed. After 12 in a stretch, or 8 stretches in a text, all from there on are left.
   - No gap is closed: `Il dit {++bien++}: oui` refused is `Il dit : oui`, and `A {++very++} plan` refused has the two spaces the marks leave.
   - Takes trim their wordings, so where a space belongs to one side only, the word it touches goes into both: `ropes{~~,~> and~~}` is `{ropes, || >ropes and}`, `A{++ very++}` is `{A || >A very}`. Marks that touch are made one take when they don't come out right apart.
   - A heading or item left with no words goes when its own mark is in the reviewer's (`{++- new++}`), and stays, empty, when it is the writer's (`- {++new++}`), as the text itself would leave it. A paragraph or quote goes. A comment on an item that went stays as a paragraph.
   - An addition no take can hold (`}`, `||`: fq-11) is ghosted, with a margin note that says it was added; Take all brings it out.
   - **What can't come out so is left as typed, and the notice counts it:** a comment or highlight at a block's own mark (`{>>why<<}# Title`, `{==# ==}Title`) or between two lines of a paragraph; the words of a heading of level 2 or lower marked without its `##`, which the app doesn't keep empty; a mark that changes a paragraph's kind or level, or is round a code block, a table or a rule; one across a paragraph's end in the middle of a line; one that holds other marks (a highlight may), or is in one of the app's own pieces; the first item of a numbered list struck, since the next can't keep its number. Fewer kinds read exactly is better than more read nearly.
   - **A mark in code, or that cuts it, is never read, and is counted:** the writer applies it by hand. So is one in maths, and one in the Overflow. Code whole inside a mark (``{++`npm`++}``) is read with it.
   - **A mark left as typed never costs the writer another block, before it or after, and is there to the letter once the draft is saved** (`src/critic-place.js`). A comment on the line above a table would make the table words; a mark straight after a closing fence would make the rest of the draft code; one on a fence's opening line would be lost as its language; one on a `:::alt` line would undo the take; one round a `---` would make a heading of the paragraph above. There the writer's words stay as they were and the mark's own text goes on lines of its own beside them, every letter of it, in a code block of its own when it would itself leave code open; where marks cut one fence in several places, to the end of the draft (or its start, when the writer's own fence never closes). The notice counts it and says it was moved. The block a mark is in may change with it: `{>>why<<}# Title` is a paragraph, as typed.
6. **A mark is what opens and closes; anything else is text, exactly as typed.** An opener straight before `}` is text (`1990{--}1995` is a dash in TeX), as are a template's `{{-- so --}}`, an empty mark, one after a backslash, and one that never closes. A comment is one paragraph's and holds no other: one not closed by then is left, counted, and what follows it is read as usual. One that closes over another left open is a mark, left and counted. The app's own `{~~ghost~~}`, which has no `~>`, is no mark of the reviewer's, nor counted as one. Code is found as the reviewer meant it, whole where a mark stands straight after its fence.
7. **A reviewed file opens as a new draft kept in no file.** Save would otherwise write Write_On's marks over the reviewer's copy. This holds for Load too, when the file of a draft comes back reviewed: it opens beside the draft, whose own Save then asks before it writes over the marked copy (ADR 0078).
8. **Pasted or dropped text** is read the same way, into the paragraph it is put in. In a code block or a table's cell it is the text as given.

## Consequences

- `src/critic-marks.js` finds the marks, `src/critic-read.js` reads and judges them, `src/critic-place.js` says where one is left, `src/review-marks.js` holds which pieces are the reviewer's and settles them; `src/review-ui.js` is the notice. `tests/critic-exact.test.js` holds the standard over thousands of made-up drafts with marks at every place (`CRITIC_SEED`, `CRITIC_DRAFTS` for others).
- A document that is about CriticMarkup and shows marks outside code has them read as changes; its file is untouched, and Undo takes back a paste.
- Margin notes are published, and the notice says so; it doesn't say to delete them, since one may hold a wording of the writer's. They stay after Take all and Refuse all, and a highlight with no comment brings a sentence of the app's own as one.
- The notice counts pieces: an insertion of two paragraphs is 2 changes.
- After a reload the changes are still takes and ghosts, but Take all and Refuse all are gone. Keeping them would mean storing which takes were the reviewer's.
- CriticMarkup names no reviewer, so neither does the draft.
