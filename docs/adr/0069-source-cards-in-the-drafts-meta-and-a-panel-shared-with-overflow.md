# Source cards: one field in the draft's meta, in a panel shared with Overflow

**Status: accepted, 24 December 2026.** The owner's decisions of 24 December 2026 are recorded in stream #293: cards are stored with each draft and synced with it; they work in every build; Sources shares the right-hand panel with Overflow as two tabs; a "Sources" button sits in the bar beside Overflow; the source is shown on each card. Slice C1 brings the cards and their panel. The field's shape, what each way out does with the cards, and how the panel is shared were left to the slice; they are decided here.

## Context

A writer collects passages from their reading for one essay and wants them beside the page. Later slices add a card to the essay as a quotation with its citation (C2, on [ADR 0055](0055-citations-pandoc-syntax-and-bibtex-kept-with-the-draft.md)) and import cards from Readwise in the hosted app (C3).

A draft is stored whole in `writeon_docs_v1`; the hosted app's sync sends its title, its working Markdown and its `meta`, less `LOCAL_ONLY`, and the server keeps `meta` as it is given (ADR 0006). The working `.md` is what Save, "Back up all drafts" and Source write, and it is a format people keep. Deleted Overflow cards ([ADR 0045](0045-deleted-overflow-cards-in-the-drafts-meta.md)) and the Board already live in the meta and out of the file.

## Decisions

1. **The cards are one field of the draft's meta**, owned by `src/source-cards.js` (gated):

   ```
   meta.sourceCards: {
     sources: [{ id, title, author, year, url }],
     cards:   [{ id, sourceId, excerpt, page, note, createdAt, from? }]
   }
   ```

   absent when the draft has no cards. A source holds what a reference entry needs: `author` is written as BibTeX writes names ("Solnit, Rebecca and …"), so C2 can make the entry and its citation key from it; a key, when C2 makes one, is a further member of the source. `page` is free text ("p. 14", "loc. 80"): Readwise often has no page. `from` is absent for a card made by hand; an imported card carries `{ kind: 'readwise', id, url }`, the highlight's id and its link back, so C3 can tell a highlight that is already a card and never import it twice. Whether a card is in the essay is C2's to decide: nothing is stored for it yet. A source no card names is dropped; text is held to a length (5,000 characters an excerpt, 1,000 a note, 300 a field).
2. **Unknown members are kept.** The module reads what it knows and writes back the same objects, and its `metaFields` keeps the field whole, so a member a later slice adds survives an older copy of the app, a trip through Source included ([ADR 0035](0035-a-drafts-meta-fields-kept-by-one-list.md)). A channel copy does not copy the cards.
3. **They travel as meta.** The field is not in `LOCAL_ONLY`: a signed-in sync sends it with the draft and the server needs no change. A draft changed on two devices follows the draft's own rule, as before.
4. **The working `.md` does not change, and no way out carries the cards.** They are not written to the file, so they are in no saved `.md`, no Source view, no export (Markdown, Word, LaTeX, PDF, print), nothing published or copied, and no count. A passage reaches a reader only when the writer adds it to the essay (C2), as words of the essay.
5. **"Back up all drafts" will carry them beside the draft**: `<name>.sources.json` next to `<name>.md` in the zip, for a draft that has cards, holding the field as stored. *Not built in C1*: until it is, the backup holds no cards, as it holds no Board, and the cards are kept by the app's storage and the account's sync alone. The stream's next slice builds it.
6. **Overflow and Sources share one panel** (`aside#overflowDrawer`), as two tabs where Overflow's title was: a real tablist (one Tab stop; the arrows, Home and End move and open). `src/source-cards-ui.js` (a UI part, [ADR 0037](0037-a-ui-part-per-place.md)) owns which tab shows; app.js keeps the panel's open state (`state.overflowOpen`) and Overflow's own tab. Each of the bar's two buttons opens the panel at its tab, moves it there when the other is showing, and closes it on a second press. Every earlier way into Overflow (the sweep, the palette, focus mode's dock, the desktop menu) opens Overflow's tab.
7. **The tab last used is remembered on this device**: `panelTab` in the settings (`'sources'`, anything else reads as Overflow), not sent to the account. It is what the phone's "Overflow" button opens: the phone's bar has five places and no room for a sixth, so Sources is reached there through that button and the tab. From 641 to 740 px the bar has no room for the Sources button beside the title either, and it is left out there: Overflow's button and the tab reach it. In Midnight blue, whose face is the widest, the button is in the bar from 1,400 px: below that its title was within a few pixels of its least room wherever the bar changes (741, 1,100 and 1,280 px).
8. **The bar's count follows the bar's rule**: none in Write (ADR 0067), on the button and on the tabs.

## Consequences

- Undoing this is easy while few cards exist: dropping the field loses the cards and nothing else reads it. Once writers have collected cards, the field's shape is theirs to keep: later slices add members, they do not rename these.
- A `.md` file opened elsewhere has no cards; a draft saved to a file keeps its cards in the app's stored copy, not in the file. Until decision 5 is built, a writer who is not signed in has the cards in this browser's storage only.
- Cards take room in `localStorage` and in the synced meta: a hundred cards of 500 characters is about 60 KB.
- An older copy of the app on another device shows no Sources tab but keeps the field when it saves, except through Source there, which drops it, as with any field that copy does not know.
- The panel's `aria-label` and its close button now name both tabs; Midnight blue's measured Overflow heading is the Overflow tab, in the same place.
- Tested by `tests/source-cards.test.js` (the rules), `tests/source-cards.e2e.test.js` (the panel, the tabs, a card by hand, edit, note, remove and Undo, the stored draft, the working `.md`), `tests/sync.e2e.test.js` (the field travels, out of the text) and `tests/source-cards.journey.test.js` (Chromium at 1440 and 390: keyboard, touch, the dark theme and Midnight blue, print).
