# A drawing on a published page follows the reader's dark mode

**Status: decided by the owner, 25 December 2026 (OQ-15 B on the decisions page "Write_On open questions, 25 December": "follow the reader's dark mode (the SVG is sent: a change to what is sent, agreed)"; OQ-16 A: a chosen canvas colour is kept and, on dark, inverted with the ink; stream #259, slice Q6). What the owner's answer left open was decided by Claude in that slice, each marked "(Q6)". Amends [ADR 0024](0024-published-pages-images-addresses-and-search.md) (what a page's images may be), [ADR 0054](0054-pages-for-readers-and-writers.md) (the preview, the link preview's image), [ADR 0071](0071-a-drawing-on-the-themes-paper.md) (decision 5: "a published page keeps its PNG on white") and [ADR 0048](0048-figures-drawn-in-a-piece-in-a-place-of-their-own.md) (decision 4's table).**

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the app no longer publishes pages: the Publish dialog, its preview, the list of pages and their settings, and `src/pages.js`, `pages-ui.js` and `publish-ui.js` are gone. The app sends no drawing to a page (`Drawings.forPage` is gone). The server's page routes are cut too (removal 6): nothing published is served. Tables and migrations stay.

A drawing reached a published page as a PNG on white (ADR 0048), so a reader whose page was dark saw a white block with dark ink in it. In the app a drawing sits on the theme's paper and, on a dark theme, is turned as Excalidraw's dark canvas turns it (ADR 0071). The owner asked for the same on the page.

![A reader on dark](0077-a-reader-on-dark.png)

## Context

A published page runs no script, loads nothing but its own images and faces, and holds only markup the server wrote from its allowlist (ADR 0023). Its images are read by their bytes and are PNG, JPEG, GIF or WebP, nothing else, because "an SVG labelled PNG could carry script" (ADR 0024). A drawing is one SVG that carries its scene, the Excalidraw document it can be opened again from (ADR 0044, 0048). An SVG from a writer is markup from outside, and the scene is the writer's working data.

## Decisions

### 1. The SVG is kept as an image, beside the PNG, and shown through `<picture>`

A drawing still goes as its PNG, in `images`, exactly as before. Beside it, in a new field of the publish, goes the SVG the page shows:

```
POST /api/pages  { …, images: { id: <PNG data URI> }, drawings: { id: { svg: <SVG data URI>, dark?: <SVG data URI> } } }
```

The server keeps each as one more file of the page (`page_images`, type `image/svg+xml`, named by its hash at `/@/images/<sha256>.svg`) and writes the figure itself:

```html
<picture class="wo-drawing"><source type="image/svg+xml" srcset="/@/images/….svg"/><img src="/@/images/….png" alt="Figure 1" loading="lazy"/></picture>
```

- **As an image, never inline (Q6).** An SVG shown through `<img>` or `<picture>` runs no script and fetches nothing, whatever it holds; inlined in the page it would need every element and attribute of SVG on the page's own allowlist. The page's allowlist is unchanged: an article still cannot write `<picture>`, `<source>` or `<svg>`. The server writes the picture around an `<img>` it kept, only where it also kept an SVG for that image (`sanitise(html, srcs, pictures)` in `page-html.js`; the markup is `drawing()` in `page-shell.js`).
- **The PNG is inside it**, so where an SVG cannot go the PNG still does: the link preview (`og:image` is the page's first `<img>`, ADR 0054), a reader that takes `<img>` alone, anything that shows no SVG. Ghost, LinkedIn, Word and LaTeX are untouched. A browser that shows the SVG does not fetch the PNG.
- **The SVG is as large as the PNG (Q6)**: the app writes the PNG's size (twice the drawing's, no side over 4096) as the SVG's `width` and `height`, so the page is laid out as it was whichever is shown.
- **The page's policy does not change**: `img-src 'self' data:` already allows the file.

### 2. The page turns it, as the app does

`page-shell.js` adds to the four rules that set the page's colours (the reader's setting, and the page's own switch): `--draw` is `none` on light and `invert(93%) hue-rotate(180deg)` on dark, the app's own filter (ADR 0071), and `.wo-drawing img{filter:var(--draw)}`. So:

- A drawing on the canvas as it comes is sent **without the canvas's rectangle** and sits on the page's paper in both modes.
- **A colour the writer gave the canvas is in the picture**: on light exactly that colour; on dark turned with the ink, as the canvas shows it (OQ-16 A).
- Nothing here needs script: the switch at the head of the page works as it did.

### 3. A drawing that holds a picture has a second SVG, for a dark page (Q6)

The app turns a picture back inside the SVG it shows on a dark theme (ADR 0071), which an `<img>` cannot do from outside. So for a drawing that holds a picture (and only for one: `Drawings.forPage`) the app sends `dark`, the same SVG with its pictures turned back, and the server writes two pictures, `wo-drawing-light` and `wo-drawing-dark`; the page's stylesheet shows the one that suits (`--draw-light`, `--draw-dark`). A drawing with no picture is sent once.

- Not one SVG with a media query inside: whether an SVG image sees the page's `color-scheme` differs between browsers, and it could not follow the page's own switch.
- Chromium fetches both files of such a drawing, the hidden one too. A picture inside a drawing is therefore sent and kept twice; drawings are 2 MiB at most.

### 4. What the server keeps of an SVG, and how it serves it

Three things stand between a writer's SVG and a reader, each enough for a browser by itself:

1. **It is only ever an image.** The page shows it through `<picture>`; nothing inlines it.
2. **Kept only if it is wholly what Write_On's own export writes** (`server/lib/page-drawings.js`, `safe()`). Every tag, attribute and value is read against lists: the thirteen elements Excalidraw's export writes (`svg g defs symbol path rect text image use mask clipPath a style`), their attributes by name, and values that call nothing but a transform, a colour or the three filter functions. An address is read only where one belongs: an `<image>` holds a PNG, JPEG, GIF or WebP as `data:`; a `<use>` points into the drawing (`#id`); a paint, mask or clip may be `url(#id)`; a link is `http`, `https` or `mailto`; the one stylesheet is `@font-face` rules whose files are `data:font/woff2`. Anything else is not kept: `<script>`, any `on…` attribute, `<foreignObject>`, animation, an address elsewhere, a backslash or an at-rule in a value, a doctype, an entity that is not XML's own, a processing instruction, CDATA, **a comment or `<metadata>`**, a tag that is not closed, text outside the root.
3. **Served under a policy of its own**: `Content-Type: image/svg+xml`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox`. Opened by itself in a tab it runs no script and fetches nothing; it can show only what it holds.

- **A drawing that is not kept does not stop the publish (Q6).** The page is published with its PNG alone, as before this slice. The server refuses what is malformed (400 `bad_image`: the field is not `{ id: { svg, dark? } }` of `data:image/svg+xml;base64,…` under plain ids) or too large (413: an SVG over 2 MiB, more than 40, or the page's files over 15 MiB together, SVGs counted), but an SVG it merely does not recognise is left out. The reason: the list is written against one version of Excalidraw, and a writer must not lose the ability to publish because a later canvas writes an attribute the list has not met. The cost: such a drawing is the white block it was, and nothing tells the writer. See "Left".
- **Refuse, not repair.** The server changes nothing in an SVG it keeps: the bytes served are the bytes sent, so their hash names them and there is no rewriting to get wrong.
- **An SVG sent as an image is still refused** (`images` takes the four kinds by their bytes, ADR 0024): the only way in is `drawings`, and only beside a PNG the article shows.
- **A drawing that holds an SVG picture, or an embedded web page, is not kept** (an `<image>` may not hold `image/svg+xml`; `<foreignObject>` is not on the list): its page carries the PNG.

### 5. The scene is not published

`Drawings.pageSvg` (the app) removes `<metadata>` and every comment before sending: the scene, and the mark that there was one. The server would not keep an SVG that still had either (decision 4). Tested at each step: what the app makes, what is sent, the page's HTML, and the file served.

### 6. The preview shows the same

The preview before publishing (ADR 0054, in the browser from the shell the build carries) writes each drawing with the shell's own `drawing()`, at the draft's own data: the PNG the export made and the SVGs `Drawings.pagePictures` makes. The stylesheet is the page's, so the frame follows the reader's light or dark and its switch. The preview still does not run the allowlist (ADR 0054, decision 4): it shows a drawing the server would leave out as if it were kept.

### 7. Pages already published

Nothing is migrated. A page published before this keeps its PNG on white until it is published again; "Publish again" from a Write_On of this slice or later then sends the SVG too and the page follows the reader. A tab of the app left open from before the upgrade publishes as it did (no `drawings`), and the server answers as it did.

## Consequences

- What is sent changes: one field more, holding the drawing's picture and nothing of its scene. What is stored on the server changes: more rows in `page_images`, of a type the table already allows; they are deleted with the page's content and go with the account's export, as its images do. **No migration: an upgrade needs nothing beyond `deploy.sh upgrade`.**
- A drawing counts up to three times in a page's 15 MiB: its PNG, its SVG and, with a picture inside, the second SVG.
- The pages' stylesheet changed, so its hash in the policy changed with it (by itself: `page-html.js` hashes what `page-shell.js` makes).
- The list in `page-drawings.js` is tied to what Excalidraw 0.18 writes. After an upgrade of the canvas, publish a drawing with each kind of shape and check the page has a `<picture>`.

## Left

- Telling the writer when the server left a drawing's SVG out (the publish's answer could count them; the tab could say "One drawing is shown as a picture and won't follow a reader's dark mode").
- Print from a dark page prints the drawing as the page is then shown.

## Not verified

Safari and Firefox. The page's filter on the image and `<picture>` choosing by `type` are plain; whether WebKit applies a filter written on a picture inside an SVG shown as an image was not tested (as in ADR 0071): if it does not, a picture inside a drawing is a negative on a dark page there, and ink, paper and colour are right regardless.

## Amended, 27 December 2026 (stream #259, slice K3; the owner's yes of 27 December 2026): the writer is told

When the server leaves a drawing's SVG out, the page goes out with the PNG alone, as decided above, and until now nobody was told. `POST /api/pages` now answers `plainDrawings`, how many of the drawings the page shows went so, beside `page` and only when there are any; the tab adds it to the line that says the page was published: "One drawing went as a plain picture, so it won’t follow a reader’s dark mode." It is not an error, nothing is stored of it, and which drawing or why is not said. Today it happens to a drawing that holds an SVG picture or an embedded web page.
