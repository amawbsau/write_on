# Figures drawn in a piece, in a place of their own

**Status: decided by the owner, 23 December 2026 (DR-02 A on the decisions page of the full review; stream #259, slice G2). What the owner's choice did not settle was decided by Claude in that slice, each marked "(G2)". Builds on ADR 0044 (the engine, the bundle, what is stored). Amended by ADR 0071 (G5): on the page a drawing is shown on the theme's paper, and the canvas opens on it; what is stored and exported is unchanged. Amended by [ADR 0077](0077-a-drawing-on-a-published-page-follows-the-readers-dark-mode.md) (Q6): a published Write_On page is sent the drawing's SVG beside its PNG, the picture without its scene, so the page can turn it for a dark page.**

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the app no longer posts to Ghost or LinkedIn. What this says of a post sent there no longer applies.

ADR 0044 gave the app a canvas (`drawing/write-on-drawing.js`, `window.WriteOnDrawing`) and said a drawing is one SVG that carries its scene, stored as an image. This ADR records how a writer reaches it and what happens to the draft.

## Decisions

### 1. A place of its own, like Source

Tools › Insert › Drawing… opens the drawing place: the draft steps aside and the canvas has the whole window, on a phone too. Done puts the figure in the text where an image would go, with a caption; Cancel leaves the draft as it was.

- **Ways in (G2):** Tools › Insert › Drawing…, the command palette ("Insert drawing…"), the right-click menu ("Draw", beside Img and ∑) and the phone's More menu. The mock-up's Ctrl+Shift+W is not bound: it closes the window in every browser. "/draw" at the start of a line is not built.
- **The place is `#drawingView`, outside `#appRoot` (G2).** While it is open `#appRoot` is `visibility: hidden` (so the draft keeps its scroll position and nothing behind can be reached by Tab), and the page's own keyboard shortcuts are off: Ctrl+Z, Ctrl+K and the rest belong to the canvas.
- **Done and Cancel are the bundle's own bar**, worded and styled by the page; the place's title ("Drawing · a new figure in “…”") sits at the left of that bar.
- **Esc** on the canvas is the canvas's own key (it lets go of a shape, ends a line of text). On the title or the bar it is Cancel.
- **Cancel asks first only when the drawing has changed** (G2): the bridge takes `confirmCancel` and calls it when the scene differs from what it was when first touched. Done on an empty canvas stores nothing and says so.
- **Back in the draft the figure is selected** as a click selects an image: its popover open. A new figure has the keyboard in its caption, which starts as "Figure N" and is selected, so typing names it. An edited or cancelled one has the keyboard on "Edit drawing".

### 2. Nothing new is stored (G2)

The figure is an image of the draft like any other: `doc.meta.images[id]` with `dataUri: data:image/svg+xml;base64,…`, `filename: drawing-N.svg`, its caption as `alt`, and `![caption](wo-img://id)` in the Markdown. There is no flag: the page tells a drawing by the mark Excalidraw leaves in the SVG (`src/drawings.js`, `isDrawing`), so a figure made on one build is known on every build, and an SVG from elsewhere stays a picture. "Edit drawing" shows in the image's popover only for a drawing; Done replaces that image's `dataUri` in place.

**A drawing over 2 MiB is not kept.** The canvas stays open on it with the reason ("This drawing is 2.4 MB, and a drawing can be up to 2 MB…"), so nothing drawn is lost to the refusal.

### 3. A copy of the app without the bundle

The page asks for the bundle the first time a drawing is opened, as one script element made in code, relative to the page. Where it is not shipped (the bare `write_on.html`, the Scriptable build, the Browser edition) the script fails, and the page says "Drawings are made and changed in the desktop app, the hosted app and the iPad home-screen app. This copy of Write_On shows them as they are." in a toast, and under the figure's controls when "Edit drawing" was chosen. The figure is shown as the image it is. A failed script is taken away, so a later try asks again.

### 4. Exports (G2)

| Where | The figure goes as | Made by |
|---|---|---|
| Word, LaTeX (all three), a published Write_On page | PNG at twice its size, made at export and never stored | `WriteOnDrawing.toPng` from the scene where the bundle is; else the SVG drawn to a canvas (no side over 4096 px) |
| HTML, Markdown, the working file | the SVG, as stored | nothing to make |
| Ghost, LinkedIn | the SVG, as stored: **not handled in this slice** | — |

`drawingUi.exportDoc(exportId, doc)` hands the export a copy of the draft with each drawing's image replaced by its PNG (`Drawings.withPngs`); the draft itself is untouched. A draft with no drawing is exported exactly as before, with nothing to wait for. If neither way makes a PNG, Word and LaTeX say "[Image: caption]" as they do for any image they cannot take.

### 5. Nothing in the canvas leads off the page (G2)

The bridge gives Excalidraw a main menu of our own (Find on canvas, Help, Reset the canvas, canvas background) in place of its own with links to its sites and socials; hides the Library button, whose "Browse libraries" is a link to libraries.excalidraw.com; and hides the Help dialog's row of links. Hiding that row left Excalidraw trying to focus a hidden link, so Esc did not close Help: the bridge now puts the keyboard in an open dialog that lacks it.

### 6. Where the code is

`src/drawings.js` (gated logic: what is a drawing, the size rule, names, the bundle's address, the copy for export), `src/drawing-ui.js` (a UI part, ADR 0037, gated: the loader, the place, keeping the figure, the PNG), `src/styles/drawing.css`. `src/app.js` only wires it: three members of the app context, the install, one call in the image popover, two lines in `exportDraft`, one in `publishPage`, the shortcuts' guard, `bind`, and the phone menu's button.

## Consequences

- A draft with figures is still one Markdown file with its images; the hosted app syncs and caps it as before (24 MiB of meta).
- The first drawing on the hosted app costs one request of 1.9 MiB (808 KB compressed); so does the first export to Word of a draft that has a drawing.
- Undo after Done puts back the draft's text as it was; the image's data stays in the draft's images, as with any inserted image.

## Not verified

Touch and Apple Pencil on an iPad; Safari drawing an SVG with fonts inside it to a canvas (the bare page's PNG); a screen reader's reading of Excalidraw's own controls.
