# Drawings: Excalidraw as a bundle beside the page, and a drawing as one SVG that carries its scene

**Status: decided by the owner, 23 December 2026 (DR-01 A and DR-05 A on the decisions page of the full review; stream #259, slice G1). The details below that the owner's choices did not settle were decided by Claude in that slice, each marked "(G1)".**

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the browser launcher ("Browser edition" below) is gone. So are the iPad home-screen and Scriptable builds ("iPad PWA" and "Scriptable" below): the canvas ships with the desktop app and the hosted app. The desktop app is gone: the bundle ships beside the page in the hosted app.

**The cut, 31 December 2026**: the Board (ADR 0052) is gone. The bundle is left as built: its `openBoard` call has no caller, and figures are its only use.

The full review of 23 December 2026 (`docs/reviews/2026-12-23-full-review.md`, "A drawing canvas") proposed figures in a piece (DR-02) and a planning board (DR-03). Both need a canvas. Write_On is one file, plain JavaScript, with nothing fetched, and ships no runtime dependency. This ADR records the engine, how it reaches the page without breaking those rules more than the owner allowed, and what a drawing is when stored. It builds no drawing place in the editor: that is slice G2.

## Decisions

### 1. The engine is Excalidraw

`@excalidraw/excalidraw` 0.18.1, MIT, with React 19.3.1 (MIT), built by esbuild 0.28.2. All four packages (`react-dom` too) are pinned to exact versions as devDependencies; `package.json` still has no `dependencies`.

- **Not tldraw.** Its licence forbids production use without a key; from `file://` without one the canvas disappears after about five seconds, and it tries to send the page's address to tldraw (measured in the review). The offline page and the desktop app cannot meet that.
- **Not a canvas of our own** (rough.js and perfect-freehand, 11 KB). It would fit the one file, but it is several slices of gated code that would never have arrows that stay attached, alignment or grouping. The owner chose depth over the one-file rule for this feature.
- **Not Excalidraw inside `write_on.html`.** The page is 4.2 MB; the canvas would add half as much again for every writer, drawing or not.

### 2. One file is relaxed for this bundle, and only for it

The bundle is `drawing/write-on-drawing.js`, beside the page, with `drawing/THIRD-PARTY-LICENSES.txt` and `drawing/manifest.json`. "Nothing from the network" is unchanged. Which shapes of the app ship it:

| Shape | Ships `drawing/` | How it gets there |
|---|---|---|
| Desktop app (Windows package) | Yes | in `app.asar`, beside `write_on.html` (`scripts/build-win.js`) |
| Hosted app | Yes | the server serves the three files at `/drawing/…` (`server/lib/drawing-files.js`); the image copies the folder (`deploy/Dockerfile`) |
| iPad PWA | Yes | copied beside `index.html` and cached by the worker at install, so a drawing opens offline (`scripts/build-ipad-pwa.js`) |
| The bare `write_on.html` | No | shows drawings, says where they can be edited (G2) |
| Scriptable build | No | as the bare page |
| Browser edition (`Start_Write_On_Browser.bat`) | No | as the bare page (G1: it is the bare page with a local relay, and the owner named three shapes) |

The page must boot and work without the bundle, and never names it in its markup: it asks for the one script when a drawing is opened, and if that fails it says where drawings can be edited.

### 3. The bundle is one classic script that can reach nothing (G1)

- **One IIFE, not chunks.** The desktop app loads the page with `loadFile`, and Chromium refuses ES module chunks from `file://`. One classic script loads the same way from `file://`, the hosted origin and the PWA, so there is one build and one set of journeys. It is 1.91 MiB (808 KB gzip; Caddy compresses it), fetched once when a drawing is first opened.
- **The fonts are inside it**, as data. Excalidraw's code and stylesheet name each font by address and fall back to a CDN (`esm.sh`); the build replaces every address with the font's own bytes, and the CDN's address with one that does not exist.
- **Its only `fetch` refuses everything but data.** esbuild puts `drawing-src/fetch-shim.js` in place of every `fetch` and `XMLHttpRequest` in Excalidraw and its dependencies. So the bundle cannot reach the network whatever a later version of Excalidraw tries, in the desktop app too, where no Content-Security-Policy stands behind it.
- **Left out:** the Mermaid converter, every locale but English, and font subsetting (below). Embedded web pages are refused (`validateEmbeddable: false`), the AI features are off, and a link on a shape does not open.
- **No font subsetting.** Excalidraw subsets fonts with WebAssembly and functions built from strings. The hosted app's policy refuses both (measured in G1: the review's "no violation" missed it, because the subsetter only runs at export). Rather than loosen the policy, the bundle has no subsetter: a drawing's SVG carries each face it uses whole (about 80 KB for Virgil), the same in every shape of the app. That also took 1.7 MiB off the bundle.
- **`unload` becomes `pagehide`.** Excalidraw listens for `unload`, which browsers are retiring and the hosted app's headers refuse (an error in the console on every open). The build changes the one listener to `pagehide`.
- Each change the build makes to Excalidraw's code must be found, or the build stops, so a new version cannot quietly undo one.

**Amended 26 December 2026 ([ADR 0084](0084-a-draft-loads-nothing.md)):** a scene is read without the elements that show another page (`iframe`, `embeddable`, `magicframe`) and without pictures that aren't data, and a fourth patch takes out the frames Excalidraw would draw for them. `THIRD-PARTY-LICENSES.txt` gives the MIT text for the packages that ship no copy of it.

**The Content-Security-Policy and the Electron navigation rules are unchanged.** `script-src 'self'` already allows a script from the app's own origin; the bundle adds its stylesheet as a `<style>` (`'unsafe-inline'`, as the page's own) and its fonts are `data:` (`font-src … data:`). Loading a script is not a navigation, so `electron/` is untouched.

### 4. Fonts: only those whose licence is established

Per "Boundaries" in `CLAUDE.md`. Each font's own licence record was read from the file (its `name` table) and checked against its upstream repository.

| Font (Excalidraw's use) | Licence | Shipped |
|---|---|---|
| Virgil (hand-drawn, the earlier face; the bundle's default until 27 December 2026) | SIL OFL 1.1 (in the file; excalidraw/virgil) | Yes |
| Nunito (normal) | SIL OFL 1.1 (google/fonts) | Yes |
| Comic Shanns (code) | MIT (in the file; shannpersand/comic-shanns) | Yes |
| Lilita One | SIL OFL 1.1 (google/fonts) | Yes |
| Cascadia Code | SIL OFL 1.1 (microsoft/cascadia-code) | Yes |
| Assistant (Excalidraw's own lettering) | SIL OFL 1.1 (in the file; google/fonts) | Yes |
| Excalifont (hand-drawn, Excalidraw's default and the bundle's) | SIL OFL 1.1 (plus.excalidraw.com/excalifont, read 27 December 2026; see below) | Yes |
| Liberation Sans | Not established: the file is version 1.05 (2007), older than the release under the OFL | **No** |
| Xiaolai (CJK) | SIL OFL 1.1, but 13 MB | **No** |

**Excalifont, added on 27 December 2026 (K6, fq-15).** G1 left it out: its file says "All rights reserved" and the page said to state a licence could not be reached. The owner pointed to https://plus.excalidraw.com/excalifont and, on the day it was read, it said "Download available under OFL-1.1 license (included in the font file)" and "Released under the OFL-1.1 license, Excalifont is freely available for both personal and commercial use." Two things there do not agree with it, and are recorded so they are known: the page's hidden search description says "Download Excalifont under MIT license" (either licence allows the face to be shipped embedded), and the files in the pinned package carry no licence record, only "Copyright (c) 2024 by Excalidraw. All rights reserved." The licence's text travels in `THIRD-PARTY-LICENSES.txt` with that copyright line. The page's own download was not read (another host).

New words are now in Excalifont, on a figure and on the Board. A drawing already made in Virgil looks as it did: each piece of text stores its own face, Virgil is still shipped, and a stored SVG is not redrawn unless it is opened and saved (`tests/drawing.journey.test.js` holds it).

A font left out is given no address, so nothing is asked for; text set in it falls back to the system's font. The build writes every bundled package's licence text into `THIRD-PARTY-LICENSES.txt` (89 packages: MIT, Apache-2.0, 0BSD, CC0-1.0, and pako's MIT and Zlib) and stops on a licence that is not on its list.

### 5. `drawing/` is committed, like `write_on.html` (G1)

`npm run build:drawing` (`scripts/build-drawing.js`) builds `drawing-src/` into `drawing/`. The output is committed because every shape that ships it takes the committed page: the Docker image copies files and builds nothing, the server reads the repository's page, and the journeys run on a checkout. Building at package time would put Node devDependencies (Electron among them) into the image build and leave the hosted app and the tests without a canvas until something built one. The cost is about 2 MiB in the repository each time the bundle changes, which is when Excalidraw, React or `drawing-src/` change.

`tests/drawing-bundle.test.js` fails a stale `drawing/` (the manifest records a hash of `drawing-src/`, the build script and the pinned versions), and `tests/package.test.js` rebuilds it and compares the bytes.

### 6. The bridge: the page never imports React

`drawing-src/entry.js` puts one object on the page, `window.WriteOnDrawing`:

| Member | Does |
|---|---|
| `open({ host, svg, theme, labels, background })` | Opens a drawing for editing inside `host` (an element the page gives it; with none, over the whole window). `svg` is a stored drawing or null for a new one; `theme` is `'light'` or `'dark'`; `labels` words Done, Cancel and the canvas's accessible name. Resolves with `{ svg, width, height }` on Done, `null` on Cancel. One drawing at a time. |
| `toPng(svg, { scale, background })` | A PNG `Blob` of a stored drawing, from the scene its SVG carries. |
| `sceneOf(svg)` | The scene a stored drawing carries (`elements`, `files`, `appState`). For the Board (G3) and tests. |
| `isDrawing(svg)` | Whether an SVG carries a scene. |
| `engine`, `engineVersion` | `'excalidraw'` and its pinned version. |

The page's modules, `electron/`, `server/` and the build of `write_on.html` may not import React, Excalidraw, esbuild or `drawing-src/` (`tests/architecture.test.js`); `drawing-src/` imports only React, Excalidraw and its own files. `drawing-src/` is not on the gated list: it runs only in a browser, inside the bundle, and the Chromium and Electron journeys cover it (as they cover `electron/main.js`). The bridge names the canvases for a screen reader, which Excalidraw does not.

### 7. What is stored: one SVG, as an image like any other

A drawing is the SVG Excalidraw exports with its scene embedded (`exportEmbedScene`), light, on its own background. It is stored where every image of a draft is: `doc.meta.images[id]` as a data URI (`data:image/svg+xml;…`), referenced from the Markdown as `![alt](wo-img://id)`. Nothing else is stored: opening it for editing needs only the SVG, and a build without the bundle shows it as the image it is.

- **Size.** A drawing of shapes and a line of text is 6 KB without lettering and about 90 KB with one face. A pasted bitmap is scaled down by Excalidraw and then appears twice (in the picture and in the scene): a 3000 × 2400 PNG became a 290 KB SVG. A draft's meta, images included, is capped at 24 MiB by the hosted app (`META_MAX`, `server/lib/drafts.js`); G2 should refuse a single drawing over 2 MiB with words that say so, as it would any image the cap could not hold.
- **Word and LaTeX take PNG and JPEG only** (`src/docx.js`, `src/latex-bundle.js`), so a PNG is made at export and never stored. Where the bundle is, `toPng` makes it from the scene. Without it, the page draws the SVG to a canvas: measured in Chromium, the SVG with its fonts inside does not taint the canvas, so the bare page exports too. Safari's behaviour with fonts inside an SVG image is not verified.
- **Published pages take PNG, JPEG, GIF and WebP by their first bytes** (ADR 0024), not SVG. A drawing on a published page is therefore sent as its PNG unless a later decision teaches the server to sanitise SVG.

## Consequences

- The app has its first shipped third-party code. It is confined to one file that is loaded on demand and can fetch nothing; the page, the desktop wiring and the server are as they were.
- Upgrading Excalidraw is: change the pinned version, `npm run build:drawing`, and read what the build and the journeys say. The build stops if a patch no longer applies or a licence is new.
- The repository grows by about 2 MiB per rebuilt bundle.
- Drawings made on a build with the canvas open as pictures everywhere, including builds that cannot edit them.

## Not verified

Apple Pencil and touch on an iPad; Safari's rendering of an SVG image with fonts inside it, to a canvas; Excalidraw's "Library" button, which links to libraries.excalidraw.com (a link, opened in the default browser by the desktop app; G2 should hide it).
