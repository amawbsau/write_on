# Hard line breaks and headings 4 to 6 in the working .md (M4)

**Status: accepted, 17 December 2026.** Builds on [ADR 0010](0010-markdown-formats-m2.md) and [ADR 0031](0031-markdown-from-elsewhere-escapes-and-standard-nesting.md). The owner's choice of 17 December 2026 (M3's ticked list): hard line breaks and headings 4 to 6, which M3 left to this slice.

**Amended by the cut ([CUT.md](../CUT.md), removal 24):** Skim view is gone, so of the two that show heading levels below, only the Outline is left.

## Context

A paragraph's wrapped lines were joined with a space. Shift+Enter in the editor let the browser insert a line break that the editor then dropped on save. Headings stopped at three levels, so `####` lines from other editors were read as words.

## Decisions

1. **A hard line break is CommonMark's: a backslash at the end of a line.** In a block's text it is `\` and a newline. It is read from a trailing backslash or from two trailing spaces, and always written as the backslash, which shows in the file where the invisible spaces don't. An escaped backslash at a line's end (`\\`) is not a break.
2. **Breaks belong to paragraphs and quotes.** Each line of a quote is written with its `>`. Shift+Enter inserts a break there; in a heading, list item or code block it does nothing. In a code block it keeps its M2 meaning. Lists are left out because an item is one line in the working `.md`, and a continuation line would need list continuation reading. A break with nothing after it isn't stored, as CommonMark shows none.
3. **On the page** a break is `<br class="wo-br">`, which the editor writes back. A browser's own `<br>`, such as the one that gives an empty last line its height, is never written. For emphasis a break is like a space, so bold or italic marks close before it and open after it.
4. **In the exports:** HTML (the page, Ghost and published pages) uses `<br />`; Word `<w:br/>`; LaTeX `\\` and a newline; LinkedIn a newline; the clean `.md` keeps the backslash.
5. **Headings 4 to 6** are block types `h4`–`h6`, written with four to six `#`s. Seven or more `#`s are words, as in CommonMark.
   - They're typed as `#### ` and so on, and are on the paragraph menu and the right-click menu. The touch selection toolbar keeps H1–H3, as the owner set it.
   - On the page they're at text size, each quieter than the one above, in embedded faces: H4 bold, H5 italic, H6 regular in the softer ink. In Midnight blue they're in the heading ink, H5 italic. *(Midnight blue was removed by the cut, removal 16: [CUT.md](../CUT.md).)*
   - In the exports: Word's Heading 4–6 styles; LaTeX `\paragraph*` and `\subparagraph*` (Tufte: one level down each); HTML `<h4>`–`<h6>`. Published pages' sanitiser allows them.
   - The Outline and Skim show their levels. They count as headings for structure, prompts and the echo check.
6. **Spaced rules.** `- - -`, `* * *` and `_ _ _` (three or more, spaces between) are rules, not bullet items.

## Consequences

- A file with breaks or deeper headings, opened in an older version, shows a backslash at the end of a line and `####` before a heading's words.
- Breaks in list items remain unsupported. Adding them would need list continuation lines read and written.
