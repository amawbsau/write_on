# A reviewer's CriticMarkup read as takes, ghosts and notes

**Status: decided by the owner, 27 December 2026 (stream #259, slice K5: fq-29, EN-05 A); the mapping below decided by Claude and easy to undo.**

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

   It is the export's own mapping backwards, so an export read back is the draft it was made from; `{>>Another take: …<<}` straight after a take is a take again. A side note comes back as a margin note.
2. **The reviewer's words show, and nothing is decided for the writer.** The other wording is in the take, the struck words are on the page, and the check before an export lists both as open.
3. **One by one** a change is taken or refused as any take or ghost is. **All at once** is in the notice shown when the marks come in: Take all, Refuse all. Each is one undo step, touches only what the reading made and is still open, and leaves notes and the writer's own takes alone. The reviewer's pieces are known by where they are, never by what they say (`src/review-marks.js`): noted as they are read in, and followed at every save while the notice stands, in memory only. A role is carried across an edit only where the edit leaves no doubt: the piece stands in what is the same before and after it, and the paragraph held none of the writer's own alike. Otherwise it stays open, neither button touches it, and the notice counts it ("1 can't be told from your own marks now"). Following is done after the draft is stored, and a fault in it is caught: it never stands in the way of a save. The notice lasts until it is closed or answered: a word about a file stands in front of it and then gives way.
4. **A mark over several paragraphs is one in each**, inside its heading, list or quote mark, because a take or a ghost is in one paragraph.
5. **Refuse all gives back exactly the writer's text, Take all exactly the reviewer's: character for character, and in the same kinds of paragraph.** Each mark is tried where it stands, settled both ways, and compared with the blocks the marks themselves come to (kind, level, number and text; the notes made of comments aside); then the whole text is. Nothing is set aside in the comparison, and no gap is closed: `Il dit {++bien++}: oui` refused is `Il dit : oui`, and `A {++very++} plan` refused has the two spaces the marks leave.
   - Takes trim their wordings, so where a space belongs to one side only, the word it touches goes into both: `ropes{~~,~> and~~}` is `{ropes, || >ropes and}`, `A{++ very++}` is `{A || >A very}`. Marks that touch are made one take when they don't come out right apart.
   - A heading, item or quote left with no words goes, as a paragraph does.
   - An addition no take can hold (`}`, `||`: fq-11) is ghosted, with a margin note that says it was added; Take all brings it out.
   - A mark that can't come out right (one that changes a paragraph's kind or level, `{++# ++}Title`; one round code, a table or a rule; one across a paragraph's end in the middle of a line), or that holds other marks or is inside one of the app's own pieces, is left as typed, and the notice counts it. Where one left as typed changes how the text after it reads (code its closing mark leaves open), the marks from there on are left and counted too. Marks in a highlight are read.
6. **Only marks that open and close in balance are marks; anything else is text, exactly as typed.** An opener straight before `}` is text (`1990{--}1995` is a dash in TeX), as is one after `{` (a template's `{{--`), an empty mark, one that never closes and one closed inside another. Code, maths and escapes are passed over, when looking for a closer too. Not read either: the Overflow, references and image sections, and the app's own `{~~ghost~~}`, which has no `~>`.
7. **A reviewed file opens as a new draft kept in no file.** Save would otherwise write Write_On's marks over the reviewer's copy. This holds for Load too, when the file of a draft comes back reviewed: it opens beside the draft, whose own Save then asks before it writes over the marked copy (ADR 0078).
8. **Pasted or dropped text** is read the same way, into the paragraph it is put in. In a code block or a table's cell it is the text as given.

## Consequences

- A document that is about CriticMarkup and shows marks outside code has them read as changes; its file is untouched, and Undo takes back a paste.
- Margin notes are published, so the notice says to delete the reviewer's comments first.
- After a reload the changes are still takes and ghosts, but Take all and Refuse all are gone. Keeping them would mean storing which takes were the reviewer's.
- CriticMarkup names no reviewer, so neither does the draft.
