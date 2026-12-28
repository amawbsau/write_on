# Paper: a style element of its own for the page number, and the reference list drawn when the page is printed

**Status: decided by Claude, 25 December 2026 (stream #259, slice Q3), on the owner's answers OQ-17 A ("a printed piece ends with its reference list") and OQ-18 A ("page numbers on paper, at the foot in the middle").** Both are easy to undo: one element and one listener.

## Context

Print is the page as Write shows it, set for paper by `src/styles/print.css` alone ([F5, #288](https://github.com/amawbsau/write_on/pull/288)). Two things were left out there because CSS in that file could not do them.

- **The page number.** It is a margin box, `@page { @bottom-center { content: counter(page) } }`. jsdom's CSS parser refuses a margin box and then drops the **whole** sheet the rule is in, and the page has one sheet ([ADR 0033](0033-one-stylesheet-per-place.md)), so every jsdom journey would lose every rule.
- **The reference list.** The page shows citations as (Author, year) and no list; only the exports build one ([ADR 0055](0055-citations-pandoc-syntax-and-bibtex-kept-with-the-draft.md), decision 8). CSS cannot make a list from a draft's BibTeX.

## Decisions

1. **The page has a second style element, `<style id="pageNumberStyle" media="print">`, after its stylesheet, that holds the margin box and nothing else.** It is written in `src/template.html`, not under `src/styles/`: it is one rule that must stay apart from the joined sheet, and `CSS_FILES`, the build and `scripts/import-build.js` (which keeps what follows the stylesheet as part of the template) are unchanged. A parser that drops it drops nothing else. Nothing else may be added to it; a rule any parser reads belongs in `src/styles/`.
2. **No script puts the number there.** Weighed against adding the rule from script at load or on `beforeprint`: that needs a test for "is this a real browser", and a number that depends on a script running at the moment of printing. The hosted app's policy already allows inline styles (`style-src 'self' 'unsafe-inline'`, `server/lib/headers.js`) and hashes none, so the server is unchanged; the desktop app has no policy on its page.
3. **Every page is numbered, a one-page piece too** (until 27 December 2026: see the amendment), in 9 pt Georgia (Times New Roman, then any serif: a margin box cannot take the writer's typeface from the page), black. CSS cannot know that a page is the only one.
4. **jsdom says once per page that it could not read that element.** `tests/helpers/app-dom.js` leaves out that one message, matched by the element's own text, and passes on every other; `tests/print-styles.test.js` holds that the built page keeps its whole stylesheet in jsdom and that this element is the only one refused, and still says when jsdom learns margin boxes (then the rule can move to `print.css` and this element go).
5. **The reference list is in the page for paper only**: `<section id="printReferences">` after the piece, outside what is typed, `display: none` on the screen (so in no screen reader's reading either) and shown by `print.css` in the piece's column and typeface.
6. **It is drawn when the page turns to paper, not kept as the draft changes**: on `beforeprint` (Chromium's dialog and `printToPDF`, the desktop app's Print…, Firefox, Safari), and when the `print` media query starts to match, for a browser that sends no such event. So it is the draft as it is at each printing, with no hook in typing, saving or switching drafts, and nothing for another change to forget. `src/citation-ui.js` draws it.
7. **It is the exports' list, from the exports' function**: `References.listBlocks` over `Core.citedKeys` (the works the shown words cite, notes included, each once, by author then year; not every entry of the draft's references), a heading "References" and a line a work, set by the renderer the HTML export and a table's cells use. A citation whose key has no reference reads `(key?)` in the text and has no line, as in the exports. Nothing cited: nothing drawn, no heading.

## Consequences

- With Chromium's own "Headers and footers" on there is still **one** number, not two: it draws its date and title at the top, and at the foot its address and page count give way to the page's margin box, leaving ours (printed and read, 25 December 2026, Chromium 159). A browser that does not draw margin boxes prints no number of ours, and its own footer can still number the pages.
- The number is in the middle of the sheet, not of the text's column, which sits to the left when the piece has side notes.
- Under emulated print media (a test, DevTools) the list is drawn a frame after the media changes, which is when the query says so. A real printing waits for `beforeprint`.
- Print from Source printed the page as it was when Source was opened (F5) until 27 December 2026: see the amendment.
- Tested by `tests/print-styles.test.js` (the element, the build, jsdom), `tests/citations.e2e.test.js` and `tests/source-cards.e2e.test.js` (the list, in jsdom), `tests/print.journey.test.js` (Chromium: the list on paper and off the screen, and a number on every page of the PDF, counted as one piece of text more a page than without the element) and `tests/electron.journey.test.js` (`printToPDF`).

## Amended, 27 December 2026 (stream #259, slice K3; the owner's fq-02 B and fq-35 A)

1. **A one-page piece has no number, and no script counts the pages.** The first page's margin box is `counter(pages, wo-first-page)`: the count of pages, written in a counter style (`@counter-style`) whose range starts at 2 and which has the one symbol "1"; out of its range it falls back to a style whose symbol is empty. So the first page of a longer piece reads 1, and an only page reads nothing. The other pages are `counter(page)` as before. The card expected a count by script at print time; no script is told how many pages the browser made, and decision 2 stands. Two `@counter-style` rules and an `@page :first` join the element, which still holds the page number and nothing else.
2. **Print from Source prints what was just typed there.** On `beforeprint`, `src/draft-actions-ui.js` takes Source's words into the draft, as leaving Source does (one step to undo, saved), and draws the page; Source stays open with its text and caret. Its listener is added before the ones that draw the reference list and the drawings, so they are of the same words. Nothing typed, nothing taken.

Tested in Chromium 159 (`tests/print.journey.test.js`) and in the desktop app's Chromium 156 (`tests/electron.journey.test.js`). A browser that draws margin boxes but doesn't know `@counter-style` would write the count of pages on the first page; none is known to (Chromium has had it since 91, Safari since 17, Firefox since 33).
