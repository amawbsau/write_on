# The CriticMarkup export tags the writer's own pieces

**The cut, 31 December 2026** ([CUT.md](../CUT.md)): the tags existed so the file could be read back, and nothing reads it back. The export always writes the plain form, with no tags (`src/critic-plain.js`, point 4's fall-back). A file exported with tags opens with its tags as text. None of the decisions below is built.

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
   The file ends with one tag, `{>>wo:all … …<<}`: a fingerprint of the draft, taken over its blocks as they are stored and its outline's notes, and a check of the tag itself, so that one the writer typed is only words.
4. **The export reads itself back before it is handed over**, with the same reader, and compares the stored blocks with the draft's. Where they differ, or anything would be said of the file, the draft is written as 1.0.1 wrote it (`src/critic-plain.js`, that release's code). So a file is at worst what it was before there were tags, never a tagged one that reads back wrong. In some 37,000 made-up drafts full of odd spaces, marks, braces, backslashes and code none needed it; one does that has a letter in it the reader keeps for itself.
5. **The tags are believed only where the result is shown to be right.** Each piece whose tag agrees with it is put back in the app's own notation (`src/critic-own.js`), and ADR 0079's reader then reads what is left as the reviewer's. With all of the reviewer's refused, that must have the fingerprint in the last tag, no tag's text may be left in it, there may be nothing under the draft's body (an export has no Overflow, references or images), and the draft must have as many tags when exported again as were read, so that none was passed over (`src/critic-tagged.js`, `src/critic-file.js`). Then, and only then, the reading is used: the pieces are the writer's, are not counted, and neither button touches them. This asks nothing of how a file was changed, so nothing depends on every way of changing one having been thought of: a piece restored wrongly, twice or not at all, words gone or typed over, a table changed by hand, all give another draft.
6. **Otherwise the file is read as one with no tags is**, by ADR 0079's reader, unchanged. That is the behaviour of 1.0.1, with its honest sentence (the two buttons settle "your own takes and ghosted words too if this came from your export") and one more: "Your own takes, ghosted words and notes couldn't be told apart in it, so any of them may be among the marks here." Each tag whose piece is beside it goes first, and the piece is put as 1.0.1 wrote it: a new thought is its words with no highlight, and a ghosted table, or a take inside a ghosted paragraph, is not there, since that export left them out. So nothing of the writer's own pieces brings a tag or a sentence of the app's into the draft. A tag that its piece doesn't fit, words typed over it, say, goes as well, with the highlight the export put before it, and the words that stand there stay. **What only a tag holds is then not in the draft**: a ghosted table, a table's other takes, the pieces inside a ghosted paragraph. 1.0.1 never exported those; they are in the draft the file was made from, and the notice says so. Only what isn't a whole tag is left as typed and counted: one a reviewer's mark or an edit has broken. A tag in a code block is code, unless the file still ends in the export's last tag, where a fence was typed or lost above it.
7. **No change is passed over in silence.** A file read by its tags is compared, letter for letter but for its line ends, with the export of the draft it gave. The same: no notice, and the draft keeps its file. Any other: a notice, and a new draft kept in no file (ADR 0079). If no mark was found in it, the notice says "This file differs from what Write_On exported, first at …", with the words there if it isn't only blank lines. A file whose line was only wrapped is told so too.
8. **Pasted, an export is read by its tags only where it is a whole one that no one has touched** and that can stand among a paragraph's words: no outline notes, and neither the first nor the last block ghosted or with takes of its own. Any other paste is read as one with no tags.
9. **A reviewer's mark in one of the writer's pieces** stays in the wording where it was typed and is counted, as ADR 0079 has it for a mark in a take; one in a ghosted paragraph, or in a paragraph's takes, is a change there. One round a piece inside a line takes the piece with it when it is taken, since that is what the reviewer struck. Where a piece can't hold the mark, point 6 applies.
10. **An outline's note comes back to the outline**, on its paragraph. One on a paragraph with nothing in it (a Board card not written yet) isn't exported, as before: no file has that paragraph.

### How often the tags can't be used

Over made-up drafts that hold every kind of piece:

| What was done to the export | Read by its tags |
|---|---|
| nothing | all |
| marks in and between the words of paragraphs, headings, lists and quotes, round and beside the writer's pieces | 98 % |
| the same anywhere outside the pieces, across lines and in the bars of tables and fences too | 94 % |
| marks inside the pieces, or between one and its tag | 82 % |
| marks, typing and cuts anywhere, in tags, notes and code too | 7 % |

Words typed or taken out with no mark round them always end the use of the tags, since the draft is then another.

**What can't be known:** a file with no tag left in it is any other tool's file. And the last tag is of the draft as this version writes it: a later change to what the export writes means that older exports, opened untouched, have a notice saying where they differ, with the draft still right; a later change to how blocks are stored means that older exports are read as in point 6. Either is to be weighed when one is made.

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
- A paragraph with takes that have pieces inside them has a long tag. Any other tag is some 25 letters, and the one at the end some 25. A table with takes, or a code block with mark-like letters, is in the file twice: as it shows, and in its tag.
- A tool that rewrites a file (escapes, straight quotes to curly) may change a piece, which then no longer agrees with its tag and is a change like any other. The whole is then read as in point 6. Windows line ends don't matter.
- Exports from before this, and other tools' files, have no tags: they are read as ADR 0079 says, and the notice still says the writer's own are among the changes.
- Images, the Overflow, the title and the tags of a draft are in no CriticMarkup export, as before.
- `src/critic-tags.js` writes and checks a tag; `src/critic-own.js` puts the pieces back and takes tags out; `src/critic-tagged.js` reads a tagged file and proves the reading; `src/critic-file.js` chooses between that and ADR 0079's reader, and compares; `src/critic-markup.js` is the export, and `src/critic-plain.js` the one with no tags. `tests/critic-tags.test.js` holds the rule over made-up drafts (`CRITIC_SEED`, `CRITIC_DRAFTS` for others). Adding a kind of piece to the app means adding a kind of tag, or it won't come back.
