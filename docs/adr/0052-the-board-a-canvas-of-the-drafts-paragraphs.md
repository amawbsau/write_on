# The Board: a canvas of the draft's paragraphs, stored in the draft's meta

**Status: decided by the owner, 23 December 2026 (DR-03 B, "the Board as drawn", on the decisions page of the full review; stream #259, slice G3). What the owner's choice did not settle was decided by Claude in that slice, each marked "(G3)". Builds on ADR 0044 (the engine and its bundle) and ADR 0048 (the drawing place).**

The review's mock-up (`docs/reviews/2026-12-23-full-review/dr-03-planning-board-1280.png`) shows a free canvas for planning a piece: a column for each heading, a card for each paragraph, the writer's arrows, sketches and pinned notes around them, and a panel that says what moving the cards would change in the draft, with "Apply to the draft" and "Undo". This ADR records how the cards are kept in step with the draft, how a move is applied, what is stored, and what a copy of the app without the canvas does. It covers the first part built; what is left is at the end.

## Decisions

### 1. The draft says which cards there are and what they say; the board says where they sit (G3)

A card is an Excalidraw rectangle with its words bound inside it, marked `customData.woBoard = { kind: 'card' | 'heading', block: <the draft's block id>, faded }`. A heading of any level is a column's heading (locked, so it is not dragged by accident); a paragraph with words is a card; paragraphs before the first heading get a column called "Opening". A card shows "¶ N" and the paragraph's first sentence (the Outline's "job", `src/outline.js`); a ghosted paragraph's card says so and is faded.

Every time the Board opens, and after Apply and Undo, the page tells the canvas the cards the draft has now (`setCards`), and each is made again where it was:

| The draft, since the board was stored | The board |
|---|---|
| A paragraph's words changed | Its card says the new words. The draft wins: words typed into a card on the canvas are replaced. |
| A paragraph or heading was added | A new card at the foot of its column's stack (the column is stacked again); a new column to the right of the others. |
| A paragraph or heading was deleted | Its card is taken away. An arrow tied to it stays, tied to nothing at that end. |
| Paragraphs were reordered (Outline & reorder, cut and paste, undo) | Each column whose cards no longer agree with the draft is stacked again under its heading, in the draft's order. Columns that agree are not touched. |
| Nothing about its order | The board is exactly as the writer left it, a move not yet applied included. |
| A card was deleted on the canvas | It comes back, at the foot of its column. A copy of a card (Ctrl+D) is a shape of the writer's, not a second card. |

**Identity is the block's id**, and when a block's id is new (after a trip through Source, or sync) the card is found by the paragraph's opening words, as the Outline's notes are (`leads` in what is stored; `Board.plan` gives the canvas the renames). A card whose paragraph is found neither way is a deleted paragraph's.

"Nothing about its order" is known from `order`, the draft's order when the board was stored: while the draft's headings and paragraphs are in that order, the page moves nothing.

### 2. The cards are read column by column; Apply reorders the draft's blocks and is undone by the page's own undo (G3)

A card belongs to the column whose heading is nearest across, and a column's cards are read top to bottom (`Board.readOrder`). Headings keep their place in the draft: only paragraphs move. When that order differs from the draft's, the panel says how many paragraphs moved (for one, where it now comes: "¶ 4 now comes first under “The wall”.") with **Apply to the draft** and **Undo**.

- **Apply** takes a snapshot for the page's undo (`pushUndoSnapshot`, as the Outline's move does), then puts the draft's blocks in the cards' order (`Board.reorder`). A block that is not a card (a list, a quotation, a figure, an empty line) travels with the paragraph or heading before it, so a list stays under the paragraph that introduces it. Nothing is rewritten: blocks are moved whole, with their takes and ghosts.
- **Undo** before Apply puts the cards back in the draft's order. After Apply it is the page's own undo (and the cards follow the draft back). Ctrl+Z in the draft after leaving the Board does the same.
- **The page's undo is for the words.** A snapshot restored by undo or redo keeps the board the draft has now (`Board.keepThroughUndo`, one line in `restoreSnapshot`): otherwise undoing a sentence typed an hour ago would also throw away every sketch made on the board since. The cards then follow the draft the next time the Board is opened.
- While the Board is open the page's shortcuts are off, as in the drawing place: Ctrl+Z belongs to the canvas, whose own undo does not hold the page's changes to the cards (`CaptureUpdateAction.NEVER`).

### 3. What is stored: one field of the draft's meta (G3)

```
meta.board: { v: 1, scene: { elements, files, background }, order: [block ids], leads: { block id: opening words } }
```

`scene` is the canvas's scene as Excalidraw gives it (the cards included, so their places and the arrows tied to them are kept by the engine's own ids); `order` and `leads` are described above. Owned by `src/board.js` (gated), listed in `META_FIELDS` (ADR 0035).

- **The working `.md` does not change.** The mock-up put the board "after the Overflow, as one block the Source view shows". The working `.md` is a format people keep and is hard to reverse, and a block of scene JSON in it would be in every saved file, every backup and the Source view, for something no export uses. In the meta it follows ADR 0045 (deleted Overflow cards): in no saved file, no backup zip, no Source view, no export, no count, and nothing had to be taught to leave it out. A `.md` file opened has no board; a draft saved to a file keeps its board in the app's stored copy.
- **It travels as meta**: not in `LOCAL_ONLY`, so a signed-in sync sends it with the draft, and the server needs no change. A trip through Source keeps it. A channel copy starts without one. An older copy of the app keeps the field when it saves, except through Source there.
- **Size.** Seven cards are about 9 KB; a board of forty paragraphs with notes and arrows is tens of KB. The Board has no picture tool, so its `files` stay empty unless a picture is pasted. A board over **2 MiB** is not stored: the place says so (as an alert) and the last board stored stays (the hosted app caps a draft's meta at 24 MiB, `META_MAX`). The page's undo keeps up to 40 snapshots of the draft, each with the board in it, in memory only.
- **When.** A moment (1.5 s) after the writer changes the board, on Apply and Undo, and on leaving. A board nobody touched is not stored.

### 4. A place of its own, on the drawing place's pattern (G3)

Tools › Board…, the palette ("Board: plan the piece on cards") and the phone's More menu open it. `#boardView` is a layer outside `#appRoot`, which is hidden meanwhile (`body.wo-drawing-open`, the drawing place's rule). The bar (the title, "Back to the draft") and the panel are the page's own; the canvas is the bundle's, with no Done bar. Esc on the bar or the panel leaves; on the canvas it is the canvas's own key. Leaving puts the keyboard back in the paragraph it was in. Below 760 px the panel is a strip under the canvas, shown only while a change waits. The mock-up's fourth entry in the view switch is not built in this slice: the Board is reached from Tools.

### 5. A copy of the app without the bundle

The bare `write_on.html`, the Scriptable build and the Browser edition do not ship the canvas (ADR 0044). There, Tools › Board… says "The Board opens in the desktop app, the hosted app and the iPad home-screen app. In this copy of Write_On, Tools › Outline & reorder moves paragraphs; a board made elsewhere stays with the draft as it is." The stored board is not read, changed or dropped: it stays in the draft's meta, through Source too, and opens again where the canvas is. A home-screen app still holding a bundle from before the Board says the same.

### 6. The bridge has one new call (G3)

`WriteOnDrawing.openBoard({ host, scene, renames, theme, labels, onChange })` resolves with the Board's canvas: `setCards(items)`, `move(moves)`, `scene()`, `fit()`, `close()`. The first two answer the cards' places (`{ id, kind, x, y, width, height, fresh }`). `onChange(places)` is called when the writer changes the board, not when the page does. `move` takes a card's bound words and the tied ends of its arrows with it (Excalidraw has no public call that moves an element and its bindings). The cards' face is Nunito, which the bundle already ships; the canvas waits for it before measuring a card. All the rules (columns, order, what moves, the words) are in `src/board.js`; the bridge only makes, moves and reports.

### 7. Where the code is

`src/board.js` (gated logic), `src/board-ui.js` (a UI part, ADR 0037, gated), `src/styles/board.css`, `drawing-src/entry.js` (the bridge; `drawing/` rebuilt). `src/app.js` only wires it: `performUndo` in the app context, the loader handed on (`appContext.loadCanvas = drawingUi.loadBundle`), the install, `bind`, the shortcuts' guard, the phone menu's button, and the one line in `restoreSnapshot`.

## Consequences

- A draft's meta grows by its board. Undoing this is easy: dropping the field loses the boards made; nothing else reads it.
- Two devices that change the same draft's board follow the draft's own rule: the later save wins, and a draft changed in both places is kept twice.
- A writer who arranges cards and leaves without applying finds them as left, until the draft's order changes some other way; then the draft wins and the columns that disagree are stacked again.
- The first Board on the hosted app costs the bundle's one request (1.9 MiB, 808 KB compressed), as the first drawing does.

## Left for later slices

"Not written yet" cards that become an empty paragraph with that note; a ghosted card's look beyond fading; "Board" as a fourth entry in the view switch; a baseline per card so an unapplied move survives an unrelated change to the draft; the panel's polish on a phone; a list of the cards for a screen reader (the canvas is opaque to one).

## Not verified

Touch and Apple Pencil on an iPad; a screen reader on the canvas; boards of several hundred paragraphs.
