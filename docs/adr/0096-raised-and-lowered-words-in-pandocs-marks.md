# Raised and lowered words, in Pandoc's marks

**Status: accepted, 31 December 2026 (stream #420, brief S1). The owner bet on the marks and what they leave out on 29 December (`docs/pitches/superscript-subscript/pitch.md`). Amends [ADR 0008](0008-notes-in-pandoc-markdown.md); follows struck text ([ADR 0010](0010-markdown-formats-m2.md)) through the code.**

The owner writes kWh/m²a, CO₂ and H₂O often, and the app could not raise or lower a character. It changes how the working `.md` is read, which is hard to change once files hold it.

## Decisions

1. **`m^2^` is raised and `H~2~O` lowered**, written in the `.md` exactly so. Nothing else is stored. A draft with neither mark is saved byte for byte as before.
2. **What is read** (`src/inline-runs.js`, the one inline reader):
   - no space inside, as in Pandoc, and `\^` and `\~` are typed signs;
   - bold, italic, code and links may stand round a mark or inside it; a side note, a take or a ghost beside one reads as it did;
   - stars or underscores alone are not raised (`^_^`, `^*^`), as in Pandoc;
   - one of the two inside the other is not read (`10^~5^`, `x^a~2~^`). Pandoc reads it.
3. **Struck words can hold a raised word, not a lowered one.** `~~H~2~O~~` shows as typed, marks and all. Strikethrough over H₂O strikes the H and the O and leaves the 2: `~~H~~~2~~~O~~`, which Pandoc reads the same way.
4. **`x^2^[note]` is still a side note, "note", after `x^2`,** as before. Pandoc raises the 2. The note for m² is `m^2^^[source]`. But brackets that are a citation, a link, a margin note or a new thought stay what they are after a raised word (`m^2^[@smith]`): the app's own commands put them there, and they would have come back as side notes.
5. **Drawn when the caret leaves the paragraph,** as a typed citation is, never while the word is typed.
6. **Letters typed at the edge of a raised or lowered word stand beside it.** A browser puts them in it, so a comma after m² would be raised. Letters typed inside one join it, and so do as many as were just deleted at its end (10⁻³⁴ put right to 10⁻³⁵). It ends at the first space typed in it.
7. **Find sees the letters without these marks,** so "H2O" finds H₂O. Replace leaves no half of a mark. H₂O is one word in every count and check.

## What changes for old drafts

A draft that holds a pair of either sign with no space between now shows it as a mark: `~5-~6` lowers "5-", `^o^` raises the o, `a^2+b^2` raises "2+b", and `~user/a~` is lowered. A web address with two `~` in it, linked under its own words, shows the part between lowered; the link still goes where it did. The text in the `.md` is not changed by this, no sign is lost, and a backslash before the first sign shows it as typed. A pair with a space in it (`~/a and ~/b`, `2^10 and 3^10`), a lone sign, code, equations and link addresses are as before.

An older copy of the app, or a tab opened before this, shows the marks as typed (`m^2^`). It keeps them, so nothing is lost by opening or editing the draft there.

## Consequences

- Clean Markdown carries the marks. Tables, and the HTML ways out that share the page's writer, have `<sup>` and `<sub>`. Print follows the page. Until brief S2, Word, LaTeX, the PDF and Copy for LinkedIn give the letters flat (m2, CO2), with no marks.
- A picture's caption is plain words, so marks in one show as typed.
- Pandoc's `\ `, a space kept inside a mark, is not read: such text shows as typed.
- The line is no taller for a raised or lowered word: its box has no height of its own (`src/styles/editor.css`).

![The marks in the four themes, on a desktop and a phone](../reviews/2026-12-31-raised-lowered/themes.png)
