# A drawing on the theme's paper

**Status: asked for by the owner, 25 December 2026 ("Can you make the excalidraw background match the theme background when it's embedded?"; stream #259, slice G5). The orchestrator's recommendation was taken as easy to undo; what it left open, and the one place this differs from it, was decided by Claude in that slice and is marked "(G5)". Amends ADR 0048 (figures drawn in a piece); builds on ADR 0044 (the bundle, what is stored).**

A drawing in a piece was a white rectangle on the page in every theme: on cream paper, on near-black, on navy. The SVG Excalidraw writes carries the canvas's background as a rectangle of its own, and the page showed the SVG as stored.

![Before and after, in three themes](0071-before-and-after.png)

## Decisions

### 1. On the page a drawing has no background of its own

The page shows a drawing without the canvas's rectangle, and the figure's card has no colour behind it, so the sheet shows through in all five themes. This is done **where the image is shown**: `Drawings.shownSvg` (`src/drawings.js`) makes the SVG to show from the stored one, and `drawingUi.show` (`src/drawing-ui.js`) puts it in the figure. **What is stored does not change**: no migration, drawings made before this slice change without being opened, and a draft synced to a device on an older Write_On shows its drawings as it always did (on white).

### 2. In the dark themes it is shown as Excalidraw's dark mode shows it

Dark ink on dark paper cannot be read. On a dark page (`data-scheme="dark"`: Dark, Midnight blue, Charcoal) the figure's image has the filter Excalidraw's dark canvas has, `invert(93%) hue-rotate(180deg)` (its `--theme-filter`, and what `exportWithDarkMode` writes), from `src/styles/figures.css`. Ink goes light, hues are kept. A picture inside a drawing is turned back as Excalidraw does it (`invert(100%) hue-rotate(180deg) saturate(1.25)` on the picture, written into the SVG that is shown), so it is not a negative; a picture that is itself an SVG is left to invert with the ink, as Excalidraw leaves it. *(Midnight blue was removed by the cut, removal 16: [CUT.md](../CUT.md).)*

- **The inversion is the page's stylesheet, not the SVG (G5)**, so it works wherever CSS filters on an image do, and print can drop it. Only the pictures' turning back is inside the shown SVG.
- **A change of theme is followed at once (G5)**: `drawing-ui.js` watches the root's `data-scheme` and shows the figures on the page again. Print (`beforeprint`, and `filter: none` in `print.css`) shows them as on a light page: dark ink on white.

### 3. A colour the writer gave the canvas is kept

"Chosen" is told from "default" by the colour itself: **white, transparent or none is the canvas as it comes; any other colour was chosen** (`Drawings.ground`: `'paper'` or `'own'`). Drawings made before this slice all carry `#ffffff` or nothing, so they are all on the paper. A writer cannot choose plain white on purpose and have it kept; the nearest picks (`#f8f9fa` and the others Excalidraw offers) are kept.

**On a dark page a drawing with a colour of its own is shown as the dark canvas shows it, colour included (G5; the recommendation was "kept in every theme and not inverted").** Excalidraw's dark canvas inverts the background the writer picks along with the ink, and its picker shows the swatches that way. Showing the uninverted colour on the page would give a figure that looks one way where it is drawn and another where it is read, and a pale block on a dark page, which is what the owner asked to be rid of. On a light page, in print and in every export it is exactly the colour chosen. To have the recommendation instead: `html[data-scheme="dark"] .wo-inline-image[data-drawing="paper"] img` in `figures.css`, and `picturesTurnedBack` only for `'paper'`.

### 4. The canvas is on the sheet too

The bridge opens a drawing with no colour of its own on a transparent canvas (`viewBackgroundColor: 'transparent'`), and `src/styles/drawing.css` puts the sheet's colour behind it, so the canvas is the paper the figure will sit on: cream, ivory, near-black, navy. On Done such a drawing is exported on white, as before (`groundOf` in `drawing-src/entry.js`). Outside the drawing place (the bridge opened with no page stylesheet) the canvas is white, or Excalidraw's `#121212` in dark.

### 5. Where a drawing leaves the app it is on white with dark ink, as before

Nothing changed, because the stored SVG did not: Word, LaTeX, Ghost and LinkedIn get the PNG from the stored scene, HTML and Markdown the stored SVG, print the figure as on a light page.

**Amended 25 December 2026 (slice Q6, [ADR 0077](0077-a-drawing-on-a-published-page-follows-the-readers-dark-mode.md)): a published page now follows its reader's light or dark; the SVG is sent beside the PNG, without its scene.** As decided in G5: **A published Write_On page keeps its PNG on white (G5).** Following the reader's light or dark there means sending the SVG (or a second image) and a rule in `server/lib/page-html.js` and its allowlist: a change to what is sent, and not small. Left for a slice of its own.

## Consequences

- Each drawing on the page is read once per theme to make the image shown (kept in memory against its stored image; a drawing is 2 MiB at most).
- An older Write_On opening the same draft shows white rectangles, as before; nothing it stores is affected.

## Not verified

Safari and the iPad: the page's filter on the image is plain CSS, but whether WebKit applies the filter written on a picture inside an SVG shown as an image was not tested (no WebKit here). If it does not, a picture inside a drawing is a negative on a dark page there; ink and paper are right regardless.
