# A draft's meta fields: one name, one list, kept through Source by one call

**Status: accepted, 20 December 2026.** From the design review of 19 December, which the owner accepted whole (stream #188, slice 4, `meta-roundtrip`). Nothing stored or sent changes.

## Context

ADRs 0012, 0013, 0015, 0019, 0020 and 0022 each put a field in a draft's `meta`, owned by a module (`draft-shelf.js`, `folders.js`, `tags.js`, `brief.js` with `piece-kinds.js`, `experiments.js` with `readers.js`, `channels.js`). Turning Source off rebuilds a draft from its Markdown, which doesn't say these fields, so the old meta has to be carried across. Each module exported what survives under one of two names, `stored(meta)` or `metaFields(meta)`, and `stored` also meant "tidy a settings list" (`Folders.stored`, `WatchList.stored`, `Settings.stored`). `toggleSourceMode` in `app.js` listed the modules by hand and patched five plain fields (images, Ghost post, feature image, word budget, paragraph notes) inline; `makeSibling` kept a second hand list. A new field not added to that list silently vanished after a trip through Source.

## Decisions

1. **One name.** A module that owns a field in a draft's meta exports `metaFields(meta)`: what of it the draft keeps, only when it says something. `stored(value)` stays the name for tidying a stored settings value.
2. **One list.** `META_FIELDS` in `src/drafts.js` names every owner in the order a round trip has always written them; the paragraph notes, which no module owns, are an entry of their own. `Drafts.keptThroughSource(old, fresh)` builds the rebuilt draft's meta: `fresh` (what the Markdown said), the old images under its own, the Ghost post, feature image and word budget when the Markdown gave none, and every owner's `metaFields`. `app.js` calls it once.
3. **A linked version copies less.** `Drafts.copiedToSibling(meta)` takes the brief, the checks' switch, kind, folder and tags from the same list, as ADR 0022 says, and not the round trip's whole set: a version must not share its draft's Ghost post, shelf state, plan checks or link.
4. **Adding a field** to a draft's meta is: a module with `metaFields`, its entry in `META_FIELDS`, and a line in the `tests/drafts.test.js` table of every field. Nothing in `app.js`.

## Consequences

- Undoing this is easy: the call sites can list the modules again; nothing stored differs, key for key and in the same order.
- `drafts.js` loads before the meta modules in the page, so it finds each when first called (`root.WriteOn…`, else `require`), as `todays-ink.js` finds `snapshots.js`.
- The question left open here, whether the round trip should keep all the old meta and let the Markdown override, is answered by the amendment below: yes.

## Amended 25 December 2026: kept unless the text says otherwise (stream #188, `source-keeps`)

The list lost data. `historySnapshots`, `targetWords`, `botOptions`, `sessionStats` and `backedClaims` had no owner on it, and neither had the draft's own `createdAt`, so opening Source and closing it dropped them, as did loading a file changed outside into its draft (ADR 0058). Decisions 2 and 4 are replaced:

1. **Source closed with its text unchanged does nothing.** The text area's own value, read back as Source opens, is what it is compared with. No save, no edit, no sync.
2. **Kept is the default.** The draft is changed in place (`SourceText.replace`, `src/source-text.js`), and only its title, paragraphs, Overflow cards, `overflowNotes`, `references` and pictures, which the working `.md` says, and only those that read otherwise than they did. `Drafts.keptThroughSource(old, fresh, was)` keeps every other meta field, listed nowhere. **Adding a field needs nothing here**; a module still exports `metaFields` when a channel copy takes its field, or it tidies it.
3. **A paragraph or card whose text is the same is the same one**, its id and all that hangs on it kept, moved or not. Between two such, as many old as new are the same ones, edited. An empty paragraph, which the text doesn't show, stays. Otherwise the text's paragraphs are new.
4. **One undo step, and Time-Lapse has the draft from before**, for Source and for a file loaded.
5. **Words typed in Source go to the draft it shows, whichever way it is left**: opening a file and closing or reloading the page dropped them before.

`tests/source-text.test.js` reads the fields' names from `src/` itself and holds each to decision 2. Nothing stored changes shape.

## Amended 25 December 2026: Undo and Redo keep what isn't the words (stream #188, `undo-saved`)

An undo step holds the whole draft, and Undo put all of it back but the Board and the source cards. So the save status said the file held words it didn't (`meta.fileMark`), Save after Save as… and Undo wrote the old file (`filePath`), and a Ghost post's id, Time-Lapse snapshots, tags, folder and target set since the step were lost. `Drafts.keptThroughUndo(restored, current)` now has the same default as Source: **kept unless it is the words**. The title, paragraphs and Overflow come back, with six meta fields that go with them (`overflowNotes`, `references`, `images`, `botOptions`, `paragraphNotes`, `deletedCards`) and `deletedAt`, since the draft put back is shown. All else is the draft's as it is now, the Board and the source cards included, so `Board.keepThroughUndo` and `Cards.keepThroughUndo` (ADRs 0052, 0069) are gone. **A new meta field needs nothing here** unless an undo step changes it: then add it to `UNDONE_META`. Nothing stored changes shape.

A file loaded into its draft adds the file's tags; undoing the load leaves them, as it leaves any tag.

## Amended 25 December 2026: Undo takes back a step, not what was typed since (stream #188, `notes-undo`)

Scratch notes, paragraph notes and Overflow cards are typed, edited and deleted without an undo step, but an undo step holds them. So Undo in the page took away those typed since the step.

1. **What the writer did to notes and cards outside a step stays through its Undo and Redo**: written, changed, removed, deleted or restored. A card deleted since stays in Recently deleted, as [ADR 0045](0045-deleted-overflow-cards-in-the-drafts-meta.md) says of Ctrl+Z.
2. **A step that changes them itself (Source, a file loaded, the Board's Apply, a sweep) is undone and redone whole** while nothing was typed since.
3. **Where both changed the same thing, nothing typed is lost.** The scratch notes from before the step come back, and the lines typed since go below them. A note or card whose words were changed since keeps them; one only deleted since goes back to what it was before the step. A note typed on a paragraph the step had made is listed with the notes whose paragraph has gone.
4. **How it is told:** a step remembers how it left the draft (`left`, in memory only). `noteStepsLeft` in `app.js` sets it just before the first change outside a step, and when the next step begins; `Drafts.keptThroughUndo(older, current, left)` compares the three. A step without `left` had nothing typed after it, and is undone whole. **Code that changes notes or cards without an undo step calls `noteStepsLeft(doc)` first.**
5. **References and a picture's caption already make a step of their own, and a picture's width now does too**, so no other step's Undo takes it. The plan and brief fields are not undone at all (the amendment above).
6. **Redo gets the draft that was undone**, not the one on show: undoing a step of another draft had left nothing to redo there.

Nothing stored changes shape.

## Amended 25 December 2026: a draft from the server keeps what only this device holds (stream #188, `sync-keeps`)

A draft changed on another device was rebuilt here from its text, so its creation date, its paragraphs' and cards' ids and its file's mark were lost. Restoring a server version did the same.

1. **The draft is brought up to date in place** (`SourceText.takeIn`). Its title, words and meta are the server's, whole; a paragraph or card whose text is the same is the same one, as through Source. All the server doesn't say stays, listed nowhere, but for the three meta fields that are never sent (`LOCAL_ONLY` in `src/sync.js`, put back by `Sync.metaHere`).
2. **Undo after a sync.** Where the title, a paragraph, a picture, a reference or the draft's deletion came changed (`Drafts.sameToUndo`), the draft's Undo and Redo steps go: each holds the whole draft from before, and would put this device's older words over those that came. What is typed next is undone as ever. The words from before are in the server's versions, since a draft is only brought up to date once its own words are there. Where only other things came (tags, a folder, notes, Overflow cards), the steps stay, and what came stays through them, as notes typed here do. Other drafts' steps are left alone. Considered: making what came an undo step, which one Ctrl+Z would send back over the other device's words; and undoing paragraph by paragraph, which is more than a rare case is worth.
3. **A finished draft** (ADR 0065, points 18 and 19) takes what came whole, and once moved back its Undo reaches no further than any other's.
4. **What comes while Source is open waits.** A pass that ends with Source open applies nothing it fetched; the next pass fetches it again, and if Source changed the draft, both are kept.
5. **Restoring a server version is one undo step**, and Source is closed, its words taken, as the server's versions open.

What is sent and stored doesn't change.

## Amended 26 December 2026: `metaFields` only where the app calls it (stream #188, `meta-fields`)

`board`, `channels`, `draft-lists`, `file-status`, `finish`, `overflow-bin` and `source-cards` no longer export it: since `source-keeps` only tests called it. Their fields are kept by the default above and read by each module's own readers. Where ADRs 0022, 0045, 0065 and 0069 say one of them exports `metaFields`, or is in `META_FIELDS`, this replaces it.

## The cut, 30 December 2026

Channel copies are gone ([CUT.md](../CUT.md)), and with them decision 3 and `Drafts.copiedToSibling`. `folders.js` and `tags.js` exported `metaFields` only for a copy, so they no longer do.

Plan checks are gone too: `experiments.js` went with its `metaFields`, and `meta.experiments` is kept by the default above. `readers.js` still exports its own, which the brief calls.

**31 December 2026:** the brief is gone, with `brief.js` and `readers.js`, so no module exports `metaFields` now. `meta.brief` and `meta.readers` are kept by the default above, as they were stored; the clear writing switch changes its own key and nothing else (`src/clear-writing.js`).
