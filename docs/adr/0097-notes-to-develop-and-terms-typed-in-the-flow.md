# Notes to develop and terms, typed in the flow

**Status: accepted, 31 December 2026 (stream #420, brief T1); decision 8 replaced and 9 to 12 added the same day (brief T2); 13 to 17 added on 1 January 2027 (brief T3). The owner bet on the two marks and what they leave out on 29 December (`docs/pitches/terms-and-notes/pitch.md`). Amends [ADR 0008](0008-notes-in-pandoc-markdown.md); follows [ADR 0096](0096-raised-and-lowered-words-in-pandocs-marks.md) through the code.**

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
8. **In Write a note is out of sight while you are elsewhere, with a dot in the margin beside its paragraph** (`src/tucked-notes-ui.js`). The words close up as an export's do: the space that went with the note is hidden with it (`src/note-gaps.js`). A term is plain words there. Edits and Review show both, as above.
   - **One dot for a paragraph, level with its first line,** with a number when it holds more than one note; a table has one too. Pressed, it brings all of the paragraph's notes back into sight, with the caret after the first.
   - The dot stands in a ring. Nothing else on the page does: a list's bullets are plain and in the text's own column, and a take's dots never show in Write.
   - A paragraph that is only a note keeps its line. A side note that is only one goes whole, number and all, as in an export.
   - By key, the dots are one Tab stop, the next one after the caret's paragraph: Tab, Enter, Tab, Enter goes through them. This is a second stop on the page beside the text's own ([ADR 0062](0062-the-page-for-the-keyboard-and-a-screen-reader.md)). The arrows go into the paragraph as before, which shows its notes too.
9. **A note is in sight wherever something can act on it.** This is the guard on hidden notes, and it is not the one ghosted words have. A ghost stays hidden while you type beside it, so each way of deleting has to step round it. A note is shown instead, before any of them can reach it: while the caret or any chosen words are in its paragraph, while the paragraph is one of several chosen, while a menu or dialog opened from there is open, and while the find bar is, as Replace reads notes too. The ways of deleting, cutting, moving and sweeping words are unchanged.
   - A press shows them when it ends, so the words don't move under the pointer. A key that comes before that shows them, and does nothing else if it would have reached a note.
   - It fails into sight: anything the rule doesn't expect leaves a note showing, not hidden.
10. **The Lab lists them** (`src/open-notes.js`), each list only when it has something in it, and nothing is stored. "To develop" has every note in the draft, down the page, with Show me. "Glossary" has each term once, in alphabetical order, whatever its capitals or bold, written the way that has the fewest capitals.
11. **Every note counts as open, wherever it is.** One in a take that isn't showing, in ghosted text or in a side note is listed, and its line says so. One that a copied take holds too is one note. Those in Overflow are not listed, and the list says how many there are. Code holds none.
12. **The check before an export counts the same notes,** paragraph by paragraph beside TK and TODO, with their total. A draft with an open note is therefore asked about before it goes out; "Export anyway" goes on, as before.
13. **Insert glossary writes ordinary text** (`src/glossary.js`). A button in the Lab's Glossary adds the heading "Glossary" at the end of the draft, at the level of the draft's own sections, with a line for each term in the list's order. Nothing marks the section or its lines as inserted: every press reads the draft afresh.
   - **A line before its definition is the term in bold, a colon and a space** (`**thermal bridge**: `). It reads as a glossary's in every export. The term isn't marked `[= …]` there, or the section would feed its own list. Raised and lowered words in it stay so.
   - **A term shown nowhere isn't added:** one only in ghosted text, or in a take that isn't showing. The reader doesn't meet it. The message says how many were left out. One in a side or margin note is added.
   - The page goes to the first line added, with the caret after its space. On a phone the Lab closes first.
14. **With a Glossary already there, only the missing terms are added, and no line in it is changed, moved or taken away.** The heading may have any level, capitals, bold or number, or be "Glossary of terms". A term has a line if one begins with it, or names it before a colon or dash, whatever its capitals or bold; a table's rows, a ghosted line and a line in another take count. A new line goes where its letter puts it while the writer's lines are in alphabetical order, else after them all, and is a list item if theirs are. Under a table it is a paragraph.
15. **The check before an export names each term in the section that has no definition.** It reads the lines, so there is no mark or flag for it: one that is only bold words and a colon, or only a marked term with nothing under it. Show me goes to the line.
16. **The tick on a note, "✓ Take out", takes the note out of the text,** as nothing may be stored. The gap closes as an export closes it (`Core.withoutNotesAt`), and every other note stays. What was only the note goes whole: a side note, ghosted words, a paragraph.
   - The list gives a note that a copied take holds too as one note, so **its tick takes both**, and the message says so. While another note typed the same still shows in the paragraph, the copies stay.
   - The message's Undo means that note, even after another has been ticked. If its paragraph has changed since, it says so and changes nothing.
   - The focus goes to the next note's tick.
17. **Each is one Undo step, and both are off in a finished draft.** Pressed while Source or Time-Lapse is open, that is closed first, with what was typed in Source taken in.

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
- A paragraph's words move a little as you click into it, when its notes come back.
- A ghosted list item used to print, because the lists' rule came after the one that hides it. The same rule now hides both.

![Both marks in Edits in the four themes, on a desktop and a phone, and with the caret in the paragraph](../reviews/2026-12-31-terms-notes/themes.png)

![Notes tucked away in Write in the four themes, on a desktop and a phone](../reviews/2026-12-31-terms-notes/write.png)

![The Lab's lists, a paragraph whose dot was pressed, the check before an export, and an iPad](../reviews/2026-12-31-terms-notes/lab-and-check.png)

![The Lab's tick and its message, and the glossary inserted, on a desktop](../reviews/2027-01-01-glossary/desktop.png)

![The same on a phone](../reviews/2027-01-01-glossary/phone.png)
