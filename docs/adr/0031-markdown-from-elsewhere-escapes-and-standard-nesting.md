# Markdown from elsewhere, escapes, and nesting written the standard way (M3)

**Status: accepted, 17 December 2026.** Builds on [ADR 0010](0010-markdown-formats-m2.md) and [ADR 0030](0030-nested-emphasis-read-as-commonmark.md). The owner's choice of 17 December 2026, in slice M3's session (a ticked list): backslash escapes, `<address>` links, code with backticks in it, hard line breaks, headings 4 to 6, underlined headings, `1)` lists, quotes of several paragraphs, `[^1]` footnotes, reference links, the editor writing nesting the standard way, and Find and the trims seeing nesting. Hard line breaks and headings 4 to 6 are the next slice (below).

## Context

ADR 0010 settled that the working `.md` uses CommonMark's own syntax. Files written elsewhere use parts of it the app didn't read: they opened with stray marks, merged paragraphs or lost their notes and links. Some of these forms, kept as they are, would add new syntax to the file people keep. Others have a form the app already writes.

## Decisions

1. **Read on opening or pasting, then written the app's way.** These forms are read and then written in the form the app already uses:
   - an underlined heading (`===` under it is heading 1, `---` heading 2) is written with `#` or `##`;
   - a `1)` item is written as `1.`, keeping its number;
   - a footnote (`[^1]` with a `[^1]: text` line, indented lines continuing it) becomes a side note, `^[text]` (ADR 0008);
   - a reference link (`[words][ref]`, `[ref][]` or `[ref]`, with a `[ref]: address` line) becomes `[words](address)`, spaces and parentheses in the address escaped.

   A definition shows nothing, used or not, as in CommonMark. Code, fenced or inline, is left alone (`src/md-import.js`).
2. **A quote of several paragraphs** (a blank `>` line between them) is one quote block per paragraph. Written back, the blocks are separate quotes with a blank line between them, which read back the same way.
3. **Kept as written:** a backslash before ASCII punctuation (`\*`) shows the mark itself and is never formatting. On the page it is a `wo-esc` span, so the editor writes it back with its backslash. A mark typed without a backslash is still read as Markdown, as before. `<https://…>` and `<mailto:…>` are links. Edited, they are written `[address](address)`, as a typed address is (ADR 0010). A code span may use any number of backticks; the editor writes the fewest that its text doesn't contain.
4. **The editor writes nesting the standard way.** A paragraph is written as pieces (words with their bold and italic; links, code, escapes, notes and takes whole) by `Emphasis.write`. It nests the marks, keeps spaces outside them, and re-reads what it wrote, so `**a *b* c**` is stored, not `**a *****b***** c**`. Where CommonMark can't say it (`**"q"**word`), or where the words hold typed marks, it writes nothing and the editor writes as before. Pieces of a paragraph (a selection, the words before or after it) keep the old writer, so joined back they look as they did. A toggle stores its paragraph as the editor writes it. Old lines are rewritten only when their paragraph is edited.
5. **Find and the trims see nesting.** Find hides the marks that `Emphasis.marks` says became formatting, and an escape's backslash, an `<address>`'s brackets and a code span's fences. A line that takes the old flat reading (ADR 0030) is placed as before. A trim inside bold or italic words in a line read the CommonMark way ghosts the phrase in its own style and writes the rest whole.

## Consequences

- Markdown from other editors opens with its headings, lists, quotes, notes and links, and nothing stored needs a new reader except escapes, `<address>` links and longer code fences, which are CommonMark's own.
- A file written by this version may hold `\*`; an older version shows the backslash.
- **Next slice (M4):** hard line breaks (two trailing spaces or `\` at a line's end, Shift+Enter in the editor, a `<br>` or its equivalent in each export) and headings 4 to 6 (new block types on the page, the toolbar, the outline and every export). Spaced rules (`- - -`, `* * *`) read as a bullet item today, on `main` too; they could join M4.
