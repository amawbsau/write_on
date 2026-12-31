# Notes to develop and terms, typed in the flow

**Status: accepted, 31 December 2026 (stream #420, brief T1). The owner bet on the two marks and what they leave out on 29 December (`docs/pitches/terms-and-notes/pitch.md`). Amends [ADR 0008](0008-notes-in-pandoc-markdown.md); follows [ADR 0096](0096-raised-and-lowered-words-in-pandocs-marks.md) through the code.**

Mid-sentence in a report, the owner meets a claim that needs a reference or a term the reader will need defined. Both must be quick to type, stay in the draft, and never reach a reader. It changes how the working `.md` is read, which is hard to change once files hold it.

## Decisions

1. **`[? find a reference]` is a note to develop later, and `[= thermal bridge]` marks a term.** The `.md` holds them exactly as typed. Nothing else is stored or synced.
2. **What is read** (`src/flow-marks.js`, `src/inline-runs.js`):
   - the sign, a space, then words. `[?]`, `[? ]`, `[?1820]`, `[=x]` and `[ ]` are typed text, and so is a mark that never closes, or one after a backslash (`\[? x]`);
   - a mark ends at its own closing bracket, so it can hold a citation or brackets, up to six one in another;
   - `[= x](address)` is a link, `^[? x]` a side note, and `[? x]{.marginnote}` a margin note, as before. Straight after a raised word (`m^2^[? which?]`) it is a mark;
   - none is read in code, an equation, a picture or a link.
3. **A note holds only its own words.** Braces, a `^[` or another mark in it are letters. The commands that make a take or ghost words refuse part of a note. A term can hold anything a line can, a take included.
4. **On every way out a note is gone and a term is its words.** `Core.withoutMarks` does it, in one place, before a take is settled or a ghost dropped. A note leaves no double space and none before a full stop, a closing quote or bracket, or a side note's number. A side note, or a paragraph, that was only a note goes whole. A citation in a note puts nothing in the reference list.
5. **Inside the app the marks stay:** the working `.md`, Source, sync, backups, Overflow, and words moved, cut or copied and pasted back.
6. **On the page both stay letters in the paragraph,** never pieces the caret steps over, so typing in one or losing its bracket can't lose anything. They are drawn when the caret leaves the paragraph. While it is there they show as typed.
7. **How they look.** A note is in quieter ink with its brackets on, which ghosted words don't have. **A term stands on a double line, not the pitch's dotted one:** in gwilym.blog's look a dotted line is a take.
8. **In Write, until the note has its dot in the margin (T2), it shows as in Edits.** Hidden with nothing in its place, it could be forgotten or deleted unseen. A term is plain words there.

## What each way out does

| Way out | A note | A term |
|---|---|---|
| Clean Markdown, CriticMarkup, Word, the three `.tex`, the PDF, the HTML page, Copy as HTML, Copy for LinkedIn | left out | its words |
| The word count, the Lab's checks, read aloud, a title taken from a heading | left out | its words |
| Print | left out, one still being typed too | its words |
| What is sent to an AI provider | left out | its words |
| Words or paragraphs copied, cut or dragged to another app, an Overflow card copied | left out; a note chosen by itself, or words in it, are given as they are | its words |
| A table's cell while the caret is in it | copied as typed, as the cell shows its Markdown | as typed |

## What changes for old drafts

A draft that holds either shape as typed text now shows it as a mark, and **an old `[? …]` no longer leaves in an export**: "[? 1820]" for an uncertain date is the likely one, and so is a citation written `[? see @smith]`. `\[? 1820]` and `[?1820]` still leave as typed. The text in the `.md` isn't changed. A heading with such a note gives a title without it, so the file may gain a title line. A line `[? source]: word` is kept as words, where it was read as a link's address and dropped. Other drafts are saved and exported byte for byte as before.

An older copy of the app, or a tab opened before this, shows and exports the brackets as typed. It keeps them, so nothing is lost there; the owner accepted this, as it fails where it can be seen.

## Consequences

- Another Markdown tool shows the brackets as typed: they are the app's own, not Pandoc's.
- On paper a numbered list keeps the page's numbers, so an item that is only a note leaves a gap in them. Exports number the list again.
- A ghosted list item used to print, because the lists' rule came after the one that hides it. The same rule now hides both.

![Both marks in Edits in the four themes, on a desktop and a phone, and with the caret in the paragraph](../reviews/2026-12-31-terms-notes/themes.png)
