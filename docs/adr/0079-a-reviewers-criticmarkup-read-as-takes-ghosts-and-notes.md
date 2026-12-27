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
3. **One by one** a change is taken or refused as any take or ghost is. **All at once** is in the notice shown when the marks come in: Take all, Refuse all. Each is one undo step, touches only what the reading made and is still open, and leaves notes and the writer's own takes alone. The notice lasts until it is closed or the page is; what it knows is not stored.
4. **A mark over several paragraphs is one in each**, inside its heading, list or quote mark, because a take or a ghost is in one paragraph.
5. **No words are lost.** What a take can't hold (`}`, `||`: fq-11) goes in as plain words, struck words beside it ghosted, with a margin note where the added words are. Marks round code, a table or a rule leave them as they are. The notice counts both. A mark of a space alone keeps the space. Takes trim their wordings, so a space only one wording starts with takes the word before it into both.
6. **Not read:** marks in code, maths or after a backslash, and in the Overflow, references and image sections. The app's own `{~~ghost~~}` has no `~>` and is left. A mark that never closes is text.
7. **A reviewed file opens as a new draft kept in no file.** Save would otherwise write Write_On's marks over the reviewer's copy. This holds for Load too, when the file of a draft comes back reviewed: it opens beside the draft.
8. **Pasted or dropped text** is read the same way, into the paragraph it is put in. In a code block or a table's cell it is the text as given.

## Consequences

- A document that is about CriticMarkup and shows marks outside code has them read as changes; its file is untouched, and Undo takes back a paste.
- Margin notes are published, so the notice says to delete the reviewer's comments first.
- After a reload the changes are still takes and ghosts, but Take all and Refuse all are gone. Keeping them would mean storing which takes were the reviewer's.
- CriticMarkup names no reviewer, so neither does the draft.
