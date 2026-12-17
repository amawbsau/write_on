# Nested bold and italic read as CommonMark, with no Markdown library

**Status: accepted, 16 December 2026.** Builds on [ADR 0010](0010-markdown-formats-m2.md) ("CommonMark's own syntax, nothing of Write_On's").

## Context

Bold and italic were read by one flat pattern, one run of marks at a time, none inside another. Standard nested Markdown therefore broke on the page, in every export and on published pages: `**bold and *italic* inside**` showed as `*bold and italic inside*` with the wrong words in italics, and `**bold _italic_ bold**` showed its underscores. Meanwhile the editor itself has written files that only the flat reading reads as intended: a selection bolded with its space inside the marks (`**very **phrase`), words formatted side by side (`*a**b*`), and a word un-bolded or italicised inside a bold phrase (`**very **bold** phrase**`, `**truly *****bold***** phrase**`).

A Markdown library (markdown-it, marked, micromark) was considered and not taken. Write_On reads a line into runs (words with bold, italic, strike, link, code, maths and image flags) that the page, the Word, LaTeX, HTML and LinkedIn exports, Find and the editor's caret mapping all use, and its own syntax (alternatives `{a || >b}`, ghosts `{~~…~~}`, Pandoc notes, maths) sits around and inside that Markdown. A library would produce HTML or its own tree, so every one of those would still need its own reader, and the page would ship its first runtime dependency (`docs/WORKFLOW.md`, "Asking the owner").

## Decisions

1. **Emphasis is paired by CommonMark's own rules**, in a small pure module, `src/emphasis.js`: runs of `*` or `_`, whether each can open or close (flanking; `_` never inside a word), and the rule of three. Code, maths, images, links and struck words are read whole, as before, and take the bold or italic around them; code, maths and images keep their own look.
2. **The editor's own writing reads as it did.** A line takes the old flat reading where that leaves fewer `*` and `_` showing than CommonMark's, or no more of them where CommonMark's would put bold inside bold or italic inside italic (which looks no different, so only marks written side by side make it). Otherwise CommonMark's reading. The clean text's tidy (moving a space out of the marks) applies only to lines the flat reading takes.
3. **Nothing stored changes.** No file is rewritten. What the editor writes is unchanged here; [ADR 0031](0031-markdown-from-elsewhere-escapes-and-standard-nesting.md) has it write nested emphasis the standard way (`**a *b* c**`).

## Consequences

- Standard nested Markdown that is opened, pasted, typed or imported shows as written, on the page, in every export and on published pages.
- Code inside bold (`**run `npm test` now**`) now shows as code, not as bold words with backticks.
- Find and the Lab's trims located marks with the flat pattern (`createInlineRunRegex`, kept the same in `src/find.js`); [ADR 0031](0031-markdown-from-elsewhere-escapes-and-standard-nesting.md) brings them onto `src/emphasis.js`, keeping the flat pattern for lines that take the old reading.
