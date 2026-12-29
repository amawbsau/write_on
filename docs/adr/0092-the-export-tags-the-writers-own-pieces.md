# The CriticMarkup export tags the writer's own pieces

**Status: decided by the owner, 28 December 2026 (stream #259, slice K8: "Honest wording now, export marking as a follow-up slice"). The form of the tag was decided by Claude; that every kind of piece is tagged, in every draft that has one, was decided by the orchestrating session on the owner's behalf. Both are easy to undo.**

## Context

The CriticMarkup export writes a take as a reviewer writes a replacement, a ghost as a deletion and a note as a comment. Read back ([ADR 0079](0079-a-reviewers-criticmarkup-read-as-takes-ghosts-and-notes.md)), nothing told the writer's own from the reviewer's: the notice counted them as changes, Take all and Refuse all settled them, the order of a take's wordings was lost, its third came back as a margin note, and a ghosted paragraph was one with struck words.

## Decisions

1. **A tag straight after each of the writer's own pieces:** a comment, so it is valid CriticMarkup, and any tool shows it as a short comment on the piece. What the marks before it say is as it was.

   | In the draft | In the file |
   |---|---|
   | `{quick \|\| >fast}` | `{~~quick~>fast~~}{>>wo:take 2/2 fqtu3n<<}` |
   | `{#g:a \|\| b \|\| >c}` | `{~~a~>c~~}{>>Another take: b<<}{>>wo:take 3/3 #g …<<}` |
   | `{~~very~~}` | `{--very--}{>>wo:ghost …<<}` |
   | `^[why]`, `[why]{.marginnote}` | `{>>why<<}{>>wo:side …<<}`, `{>>why<<}{>>wo:margin …<<}` |
   | `[Once]{.newthought}` | `{==Once==}{>>wo:thought …<<}` |
   | a ghosted paragraph | `{--Its clean text.--}{>>wo:ghosted …<<}` |
   | a paragraph's own takes | `{~~One.~>Two.~~}{>>wo:takes 2/2 …<<}` |
   | a paragraph's note in the outline | ` {>>note<<}{>>wo:outline …<<}` |

   "2/3" is which wording shows and of how many. The six letters are a check of the piece, of what the file shows and what the draft has: no one types one by accident, and an edit to either shows.
2. **What the marks can't show is in the tag, as an edit.** `6:%7b~~very~~%7d ` puts `{~~very~~}` in at the 6th letter; `2-6:…` takes the 2nd to the 6th out for it. This is needed where a ghosted paragraph, or one with takes, has pieces inside it (CriticMarkup can't nest), where a wording holds something that would end a mark, and where a take is spaced in the writer's own way. Letters that could end a mark, or a table's cell, are written `%7b`.
3. **What can't be shown at all has a tag of its own:** `wo:bare`, a ghost of nothing but a space, say, or an empty note; `wo:hidden`, a ghosted code block, table or rule, which the export used to leave out; `wo:block`, after a table or code block with takes of its own, which has the whole block in it, the wording that shows too; `wo:text`, round words of the writer's that only look like a mark (`{++`), and a code block with those has a `wo:block`.
   The file ends with one tag for all of them, `{>>wo:all ghost 2, take 3 … …<<}`: how many of each kind it was written with, a check over them in any order, and one of the tag itself, so that one the writer typed is only words.
4. **The export reads itself back before it is handed over**, each piece as it is written and then the whole file, with the same reader, and compares the stored blocks with the draft's. Where they differ, the blocks that don't come back alone are written with no tags, and the last tag says how many; where that doesn't hold either, the draft is written as 1.0.1 wrote it (`src/critic-plain.js`, that release's code). So a file is at worst what it was before there were tags, never a tagged one that reads back wrong. In some 13,000 made-up drafts full of odd spaces, marks, braces, backslashes and code, neither was needed; one is, for a draft with a letter in it that the reader keeps for itself.
5. **Reading, the tagged pieces go back first, then ADR 0079's reader does its work.** Each piece whose tag agrees with it is put back in the app's own notation (`src/critic-own.js`), so that the text then is what the reviewer would have marked up in the draft itself. The rules of ADR 0079, and how they were proved, hold as they were: the pieces are the writer's, are not counted, and neither button touches them.
6. **A tag that doesn't agree is never guessed at.** Changed, moved from its piece, or with the piece's words typed over, it is left as typed and counted among the marks that couldn't be read, the notice says what it is, and the marks beside it are changes like any other. With the tag deleted, so is the piece. A tag in the writer's code block is code; but where every tag of the file is there, one that is in code is there because a fence was broken by hand, and is read. **The tags are also counted against the last one:** where one is missing or there twice, or the last is gone, the file is read as a reviewer's, the notice says that some of the writer's own may be missing, twice or counted as changes, names a ghosted code block or a table's other takes that are gone, and says again that the two buttons may settle the writer's own. Part of a file, pasted, has no last tag, and the notice says that: its pieces are the writer's again, and never in silence.
   **A table or code block with a tag of its own is always the writer's again**, since the tag has it whole. It is put where the reviewer left it; where it was changed so that it no longer fits, the writer's is put there, and what stood there goes to the end of the text in a code block, and the notice says so. No tag's text is left where its block could be had from it.
   **What the tags can't tell:** the order of ghosted code blocks, tables and rules isn't protected, nor that of any paragraphs: each is put where its tag stands. A cut that takes only words with no tag, or a file with no tag left in it, can't be known from any other.
7. **A reviewer's mark in one of the writer's pieces** stays in the wording where it was typed, and is counted, as ADR 0079 has it for a mark in a take. Where the piece can't hold it there (a replacement in ghosted words would end them), the piece is as it was and the mark goes to the end of the text in a code block, in the piece as the reviewer had it and after the few words before that, so that the writer can find the place; the notice counts it and says so. One in a ghosted paragraph, or in a paragraph's takes, is a change there. One on the same line as such a paragraph is a paragraph of its own. Such a paragraph run on to another's words agrees with nothing; a tag that has a whole block in it leaves the line it was joined to as it is. One on a line's own mark, its `#`, `-`, `>` or `2.`, before such a paragraph leaves the line as the writer had it, and goes to the end with it, counted. One round a piece inside a line takes the piece with it when it is taken, since that is what the reviewer struck. A deletion or highlight round the whole of a ghosted paragraph, or of one with takes, is left as typed on lines of its own, before and after it, and counted: a ghost in a ghosted paragraph can't be held. So is one round a ghost that has `{~~`, `}`, `++}`, `--}` or `{++` in its words. A mark that is moved, its words being the writer's, is always in a code block, so that they are never in the draft twice.
8. **A file with no reviewer's marks in it, and every tag, has no notice, and the draft keeps its file.** One in which anything was found, read or not, is a new draft kept in no file (ADR 0079).
9. **An outline's note comes back to the outline**, on its paragraph. Pasted into another draft, it is a margin note, counted, as ADR 0079 has it for a comment.

## What the export writes now

- **A draft with none of these pieces** (no take, ghost, note, new thought or outline note) is written byte for byte as 1.0.1 wrote it. Compared on 16,051 made-up drafts.
- **Any other draft differs so:**
  - a tag after each piece, and one at the end;
  - a new thought is a highlight (it was its words alone);
  - two wordings that are the same are a replacement (they were the word once), and an empty ghost or note leaves a tag (it left nothing, and its double space was closed up: that now stays);
  - a ghosted code block, table or rule is in the file, all in its tag (it was left out);
  - a table or code block with takes of its own is followed by a tag with the others (they were left out), and such a table's cells show as they settle;
  - a table is laid out as the draft has it (its spacing was made even);
  - a heading or list item with no words is there (it was left out), and a paragraph that says only `#` is `\#`;
  - words that look like a mark's edge, or `~>`, are shown apart in a highlight, with a tag, and a code block with such letters is followed by one.
- **No other export changed**, nor the working `.md`. Nothing new is stored.

## Consequences

- The file says more than it did: ghosted blocks that were left out, and pieces inside a ghosted paragraph or a paragraph's takes, are in its tags, in letters anyone can read. A writer who wants none of that seen sends the Markdown export.
- A paragraph with takes that have pieces inside them has a long tag. Any other tag is some 25 letters, and the one at the end some 45. A table with takes, or a code block with mark-like letters, is in the file twice: as it shows, and in its tag.
- A tool that rewrites a file (escapes, straight quotes to curly) may change a piece, which then no longer agrees with its tag and is a change like any other. Wrapped lines and Windows line ends don't matter.
- Exports from before this, and other tools' files, have no tags: they are read as ADR 0079 says, and the notice still says the writer's own are among the changes.
- Images, the Overflow, the title and the tags of a draft are in no CriticMarkup export, as before.
- `src/critic-tags.js` writes and checks a tag; `src/critic-own.js` puts the pieces back; `src/critic-markup.js` is the export, and `src/critic-plain.js` the one with no tags. `tests/critic-tags.test.js` holds the rule over made-up drafts (`CRITIC_SEED`, `CRITIC_DRAFTS` for others). Adding a kind of piece to the app means adding a kind of tag, or it won't come back.
