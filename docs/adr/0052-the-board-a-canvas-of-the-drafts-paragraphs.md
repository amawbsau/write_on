# The Board: a canvas of the draft's paragraphs, stored in the draft's meta

**Status: decided by the owner, 23 December 2026 (DR-03 B, "the Board as drawn", on the decisions page of the full review; stream #259, slice G3). What the owner's choice did not settle was decided by Claude in that slice, each marked "(G3)". Builds on ADR 0044 (the engine and its bundle) and ADR 0048 (the drawing place). Amended the same day by slice G4 (decisions 8 to 12): the cards as a list for the keyboard and a screen reader, cards not written yet, the moved and ghosted looks, "Board" in the view switch, the panel on a phone.**

**The cut, 31 December 2026** ([CUT.md](../CUT.md)): the Board is gone, with its place, its button in the view switch, `src/board.js`, `src/board-ui.js` and `src/styles/board.css`, so none of the decisions below is built any more, but for one half of decision 3: `meta.board` stays where it is. The app reads it nowhere, never writes or removes it, and carries it with the rest of a draft's meta on the device, through Source view, Undo, other windows and sync. An empty paragraph with a note, which Apply made from a card “not written yet” (decision 9), is still a row in Paragraph notes. The bundle's half (decisions 6 and 13) is left in place, with no caller. Outline & reorder moves paragraphs.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the browser launcher ("Browser edition" below) is gone. So are the iPad home-screen and Scriptable builds ("iPad PWA" and "Scriptable" below): the canvas ships with the desktop app and the hosted app. The desktop app is gone: the canvas ships with the hosted app.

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
- **The page's undo is for the words.** A snapshot restored by undo or redo keeps the board the draft has now (`Drafts.keptThroughUndo`, [ADR 0035](0035-a-drafts-meta-fields-kept-by-one-list.md)): otherwise undoing a sentence typed an hour ago would also throw away every sketch made on the board since. The cards then follow the draft the next time the Board is opened.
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

Tools › Board…, the palette ("Board: plan the piece on cards") and the phone's More menu open it. `#boardView` is a layer outside `#appRoot`, which is hidden meanwhile (`body.wo-drawing-open`, the drawing place's rule). The bar (the title, "Back to the draft") and the panel are the page's own; the canvas is the bundle's, with no Done bar. Esc on the bar or the panel leaves; on the canvas it is the canvas's own key. Leaving puts the keyboard back in the paragraph it was in. Below 760 px the panel is a strip under the canvas, shown only while a change waits. "Board" is also the fourth entry in the view switch (decision 11).

### 5. A copy of the app without the bundle

The bare `write_on.html`, the Scriptable build and the Browser edition do not ship the canvas (ADR 0044). There, Tools › Board… says "The Board opens in the desktop app, the hosted app and the iPad home-screen app. In this copy of Write_On, Tools › Outline & reorder moves paragraphs; a board made elsewhere stays with the draft as it is." The stored board is not read, changed or dropped: it stays in the draft's meta, through Source too, and opens again where the canvas is. A home-screen app still holding a bundle from before the Board says the same.

### 6. The bridge has one new call (G3)

`WriteOnDrawing.openBoard({ host, scene, renames, theme, labels, onChange })` resolves with the Board's canvas: `setCards(items)`, `move(moves)`, `scene()`, `fit()`, `close()`. The first two answer the cards' places (`{ id, kind, x, y, width, height, fresh }`). `onChange(places)` is called when the writer changes the board, not when the page does. `move` takes a card's bound words and the tied ends of its arrows with it (Excalidraw has no public call that moves an element and its bindings). The cards' face is Nunito, which the bundle already ships; the canvas waits for it before measuring a card. All the rules (columns, order, what moves, the words) are in `src/board.js`; the bridge only makes, moves and reports.

### 7. Where the code is

`src/board.js` (gated logic), `src/board-ui.js` (a UI part, ADR 0037, gated), `src/styles/board.css`, `drawing-src/entry.js` (the bridge; `drawing/` rebuilt). `src/app.js` only wires it: `performUndo` in the app context, the loader handed on (`appContext.loadCanvas = drawingUi.loadBundle`), the install, `bind`, the shortcuts' guard, the phone menu's button, and the one line in `restoreSnapshot`.

### 8. The cards are also a list, in the panel (G4)

The canvas is one `<canvas>`: a keyboard can't reach a card on it and a screen reader is told nothing of it. The review this stream comes from found the app weak for both, so the panel holds the same cards as a list ("Cards (7)", a `<details>`, open on a desktop): each column a heading with its cards in the order they sit, each card with **Move up**, **Move down** and **To column…** (a `<select>` of the other columns; the card goes to the foot of the one chosen).

- A move in the list moves the card on the canvas: `Board.shift` gives the items in the order asked for and `Board.arrange` (the same rule that puts a board back in step with its draft) stacks the columns that no longer agree, through `canvas.move`. The list reads the canvas (`Board.columns`), so a card dragged with a mouse moves in the list too.
- What a move did is said in a live region of the list's own (`#boardSaid`, `role="status"`): "¶ 3 is 1 of 2 under “The wall”.", with "The cards are in the draft’s order." when nothing waits, or "It cannot go further that way." at a column's end. What it would change in the draft is said by the panel's box, which is a live region already. The keyboard stays on the control used.
- A control that can do nothing (Move up on a column's first card) is `aria-disabled`, not `disabled`: it keeps its place in the tab order and says why when pressed.
- **The panel comes before the canvas in the page's order**, so Tab goes from the bar to New card, the list, then the canvas; Shift+Tab from the canvas is in the list. Excalidraw's own controls are several dozen tab stops and would otherwise stand between the bar and the list.
- The list is visible, not hidden text: a sighted keyboard user needs it as much.

### 9. A card "not written yet" is the writer's until Apply; then it is an empty paragraph with a note (G4)

**New card** (a button of the page's own, in the panel) puts a dashed card at the foot of the last column: "new · not written yet" and a line saying what the paragraph will do, typed in the list beside the card (or on the canvas, as any card's words are). The panel counts them ("1 card not written yet").

- **Before Apply it is in the scene only**: a rectangle marked `customData.woBoard = { kind: 'new' }`, known to the page as `wo-board-new-` and its element's id (so a copy of one, Ctrl+D, is a second new card). Its words are the writer's: `setCards` leaves it as it is. It is read like any card, by the column it is nearest and its height in it (`Board.pending` gives the order with new cards among the draft's).
- **Apply** makes each an empty paragraph at the card's place in the order and stores the card's line as that paragraph's note (`Outline.setNote`, `meta.paragraphNotes`: the field the Outline's notes already use, ADR 0035). The card becomes that block's card: `{ kind: 'card', block, line }`, "¶ 4 · not written yet", still dashed. One snapshot for the page's undo covers the move and the new paragraphs.
- **An empty paragraph that has a note is a row of the Outline** ("Not written yet", numbered with the others) and a card of the Board. Before this an empty paragraph was neither, and its note would have been listed under "Notes whose paragraph has gone". An empty paragraph without a note is still neither. Once it has words it is an ordinary paragraph that happens to have a note.
- **Undo after Apply** is the page's undo, as for a move: the paragraph and its note go, and the card, whose paragraph is no longer in the draft, is a card not written yet again with its line (`line` in its `customData` is what brings it back). The same happens if the writer deletes the empty paragraph in the draft.
- **Nothing new is stored outside what was already there**: `meta.board.scene` gains elements with `kind: 'new'` and `line` in their `customData`; `meta.paragraphNotes` gains ordinary entries. The working `.md` gains an empty paragraph, which it could always hold. A trip through Source drops empty paragraphs, as it always has: the note is then listed as one whose paragraph has gone, and the card is a new card again.
- Not done: when the draft's order changes some other way while a new card waits, its column is stacked again without it, so it can end up under another card until moved.

### 10. The looks (G4)

A card's look is the page's: every card is made again by `setCards`, so a colour the writer gives a card does not last (their own shapes keep theirs).

- **A ghosted paragraph's card** is faint (the rectangle at 45, as before) with its words in grey at 70, as the mock-up has it.
- **The one card whose move waits** has the accent outline (`#b4571a`, twice the line) and says the number it will have and the one it has: "¶ 2 · moved from 4" (`Board.dressed`). The other cards keep the draft's numbers until Apply, so for a moment two cards can show the same number; the panel and the list speak in the draft's numbers. When several paragraphs moved no card is singled out: which of them "moved" is not a fact, only a count. The card is dressed a quarter of a second after the writer lets go (`canvas.busy()`), never under their hand, and at once after a move from the list.
- **A card not written yet** is dashed, its words grey.
- **While only cards are selected the canvas's panel of strokes and fills is not shown** (`.wo-drawing--cards`): it covered the first column at 1280 px and its choices would not last on a card anyway. A selection with any shape of the writer's in it shows the panel as before.

### 11. "Board" is the fourth entry in the view switch, and is not a view (G4)

The mock-up has Write · Edits · Review · Board in one switch. The first three are views of the page (`state.settings.viewMode`, a radio group); the Board is a place the draft steps aside for. So the entry is in the switch's pill, set off by a hairline, and is **a button that opens a dialog** (`aria-haspopup="dialog"`, no `role="radio"`, no `aria-checked`): a radio that can never stay checked would tell a screen reader something untrue. It never becomes the view mode, so leaving the Board finds the switch as it was, with nothing to restore. `src/view-mode.js` and `setViewMode` are unchanged. In the More sheet (below 1280 px) the switch's entry replaces the "Board…" button lower down, under the same id.

### 12. The panel on a phone (G4)

Below 760 px the panel is a strip under the canvas that is always there: what waits (with Apply and Undo), **New card**, and the list, closed until asked for; it takes at most 42 % of the window's height and scrolls inside that. The list's controls are 40 px there.

### 13. The bridge's calls for G4

`addCard({ text, x, y })`, `setWords(id, text)`, `remove(id)` (cards not written yet), `adopt([{ from, block, line }])` (they are paragraphs now), `busy()`. `setCards` takes `moved` and `planned` on an item, and a place of kind `new` carries its `text`. `labels.newCard` is the first line of a card not written yet.

## Consequences

- A draft's meta grows by its board. Undoing this is easy: dropping the field loses the boards made; nothing else reads it.
- Two devices that change the same draft's board follow the draft's own rule: the later save wins, and a draft changed in both places is kept twice.
- A writer who arranges cards and leaves without applying finds them as left, until the draft's order changes some other way; then the draft wins and the columns that disagree are stacked again.
- The first Board on the hosted app costs the bundle's one request (1.9 MiB, 808 KB compressed), as the first drawing does.

## Left for later slices

A baseline per card so an unapplied move survives an unrelated change to the draft; keeping the keyboard inside the place (Shift+Tab from its title leaves it, as in the drawing place); a new card kept clear of a column that is stacked again; "To column…" that waits for a choice to be confirmed (in Chromium on Windows and Linux the arrow keys on a closed list choose at once, so a card passes through the columns between).

## Not verified

Touch and Apple Pencil on an iPad; boards of several hundred paragraphs. The list was driven by keyboard in Chromium and its names, roles and live regions checked in the page; it was not heard through a screen reader (NVDA, VoiceOver, TalkBack).
