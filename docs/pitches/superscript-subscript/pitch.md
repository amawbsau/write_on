# Write m² and CO₂ as you type, and have them come out right everywhere

Status: shaped

## Problem
The owner writes reports and bids full of units and formulae (kWh/m²a, CO₂, H₂O), and now and then an ordinal or a mark. The app cannot raise or lower a character. Today the choice is to leave them flat and fix them in Word afterwards, or to use maths (`$m^2$`), which sets italic maths letters in a chip that cannot be edited in place and reaches Word as raw TeX. Wanted "both, often" (the owner, 29 December).

## Appetite
Medium: 2 briefs, about an hour of the owner's, mostly trying it on a real report. (Taken by default; the owner's to confirm.) Not worth more: it is two marks on an existing pattern.

## Solution
Pandoc's own marks, as the owner guessed: `H~2~O` and `m^2^`. They follow struck text (`~~x~~`) through the code, part for part.

- **Reading**: two new pieces in the one inline reader (`src/inline-runs.js`), after strike. No spaces inside, as in Pandoc; `\~` and `\^` already escape.
- **The page**: drawn as raised or lowered text when you leave the paragraph (the way a typed citation is drawn today), and read back to the marks, so nothing is lost on the next keystroke.
- **Ways out**: clean Markdown needs nothing. Word gets raised and lowered runs. The HTML page, Ghost and published pages share one writer and the server already allows both tags. LaTeX and the PDF get `\textsuperscript` and `\textsubscript`. Print follows the page.
- **Plain-text ways out** (LinkedIn, Copy text): digits and signs become Unicode (m², CO₂); anything else goes flat.
- ~ Two buttons on the selection bar and in the right-click menu.
- ~ A shortcut.

## Rabbit holes
- **Find holds its own copy of the reader's pattern and would throw on a lone `~`.** Change both together; two tests already hold them equal.
- **A note straight after a superscript.** `m^2^^[source]` already reads correctly; `x^2^[note]` stays a side note, as today. No change.
- **Old drafts with `~5-~6`, a `~user` path or `^_^`** would change look. Accepted, as ADR 0010 accepted it for strike; the escape exists. Say so in the ADR.
- **A subscript inside struck text** (`~~H~2~O~~`) stays literal. Not worth the reader's complexity.
- **Other strippers of marks** (word count, takes, source-card excerpts) learn the two marks in the same brief, so H₂O counts as one word and a pasted excerpt with `^` is escaped.
- **An older copy of the app** shows the raw marks. Accepted.
- **The server's TeX**: if `\textsubscript` is missing there, fall back to maths mode for that one command. Check in the build, do not design for it.
- It changes how the working `.md` is read, so it carries a short ADR amending 0008.

## No-gos
- No conversion while you are still typing the word.
- No auto-correct of `m2` to m².
- No Unicode characters written into the `.md`.
- No change to maths, and no chemistry mode.

## Answers
- **The owner:** "I think this is supported by Pandoc, I can't see how to do it at the moment." Wanted: "Both, often".
- **Taken by default:** the appetite; Unicode in plain-text ways out; struck subscripts left out.

## The bet
Done is: type `15 kWh/m^2^a` and `CO~2~` in a report, move on, see them set properly, and find them the same in Word, the PDF and a published page. If it runs out, drop the buttons, then the shortcut, then the Unicode in plain text. Bet, reshape or leave.
