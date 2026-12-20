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
- Open question to the owner (stream #188): should the round trip keep all the old meta and let the Markdown override, so no field could ever be lost? Today it keeps only what the list names, as before.
