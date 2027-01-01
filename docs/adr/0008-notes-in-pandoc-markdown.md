# Side notes live in the working .md as Pandoc Markdown

**Status: accepted, 13 December 2026.** The owner's decision of 12 December 2026 is recorded in issue #22 ("Owner decisions", item 14); slice WH14 brings it.

## Context

Item 14 of the writing help adds Tufte side notes: numbered side notes, unnumbered margin notes, a paragraph's opening words in small capitals, and full-width blocks. They are part of the draft, so they must be written into the working `.md`, the file people keep. That format is hard to change once files exist in it (`docs/WORKFLOW.md`, "Asking the owner").

## Decisions

1. **The syntax is Pandoc Markdown's**, so a working file stays portable: `^[note]` is a numbered side note (Pandoc's inline footnote), `[text]{.marginnote}` a margin note, `[words]{.newthought}` a new thought, and `::: {.fullwidth}` … `:::` a full-width block (Pandoc's fenced div). Nothing else is added to the format.
2. **Notes stay inside the paragraph's text** in the draft's data, as that syntax, the way inline alternatives and ghosts do; the inline parser reads them before alternatives, so braces in a note are never an alternative. A full-width block is a `fullwidth: true` flag on the block, written only when set.
3. **Older files read and write exactly as before.** A file with none of this syntax parses to the same blocks and serializes to the same text (`tests/notes.test.js`, and the jsdom journey that reads a file onto the page, types, and writes it back).
4. **Notes are not prose.** The clean text the Lab, the checks, the counts and the publishing to Ghost and LinkedIn read leaves side and margin notes out and keeps a new thought's words; the exports that know notes ask for them (`resolveCleanBlocks(doc, { keepNotes: true })`): Markdown keeps the syntax, Word makes footnotes, HTML and the two Tufte LaTeX classes put them in the margin, and the article's LaTeX makes them footnotes and `\marginpar`.

## Consequences

- A working file with notes opens in Pandoc and in any Markdown tool that knows Pandoc's extensions; in plain Markdown tools the syntax shows as written.
- A file written before this change that happened to hold `^[…]`, `[…]{.marginnote}`, `[…]{.newthought}` or a `::: {.fullwidth}` line now shows those as notes. The forms are Pandoc's own, so such text was already meant that way.
- Ghost and LinkedIn posts leave notes out until a later slice gives them a form there.

## Amendment, 31 December 2026: a pair with `~>` is text

A ghost is written `{~~words~~}`. A `{~~…~~}` pair that holds `~>` between its marks is **not a ghost**: it is CriticMarkup's substitution, and reads as plain typed text on the page, in Find and the word count, in the working `.md` and in every export. Read as a ghost, both its words would drop out of every export unseen, now that nothing reads CriticMarkup as takes ([CUT.md](../CUT.md)). The pair ends at the first `~~}`, as a ghost's does. The rule is in one place, `src/inline-runs.js`.

- Every other ghost reads and writes as before, one that begins with `>` among them (`{~~>5%~~}`).
- Words that hold `~>` can't be ghosted: the app says so, and a suggestion to ghost them is passed over.
- A ghost made of such words before this amendment is the same bytes as a substitution, so it now shows as typed, marks and all. No word is lost or changed.

## Amendment, 31 December 2026: raised and lowered words

`m^2^` and `H~2~O` are read as Pandoc's superscript and subscript ([ADR 0096](0096-raised-and-lowered-words-in-pandocs-marks.md), which says what changes for old drafts). So "nothing else is added to the format" (decision 1) has these two exceptions. `^[` still begins a side note, and `x^2^[note]` is one. After a raised word, brackets that are a citation, a link, a margin note or a new thought are not a side note.

## Amendment, 31 December 2026: notes to develop and terms

`[? find a reference]` and `[= thermal bridge]` are read as a note to develop and a term ([ADR 0097](0097-notes-to-develop-and-terms-typed-in-the-flow.md)): the app's own marks, not Pandoc's. `^[? really]` is still a side note, and `[? x]{.marginnote}` a margin note.
