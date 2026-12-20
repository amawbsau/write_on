# Folders: a draft's folder is a path in its meta, synced as meta; the list of folders is a setting

**Status: accepted, 14 December 2026.** The owner's brief "Tags and folders" (#91 item 1, confirmed 13 December 2026, scheduled 14 December as slices WH18 and WH19 in #22) approves storing a draft's folder in `doc.meta` and the list of folders in settings. Slice WH18 brings folders; tags follow in WH19.

## Context

Drafts sit in one list in the Drafts sidebar, with Finished and Recently deleted beside it (ADR 0012). Each draft is stored whole in `writeon_docs_v1` (with the IndexedDB recovery copy, ADR 0002), and the hosted app's sync sends a draft's title, working Markdown and `meta`, less `LOCAL_ONLY` (`src/sync.js`); the server keeps `meta` as given (ADR 0006). Settings (`writeon_settings_v1`) stay on the device: nothing syncs them today.

## Decisions

1. **A draft is in one folder or none: `meta.folder`, a string** (`src/folders.js`). Absent means unfiled. It is a path so nesting can come later without changing what is stored (`Clients/Acme`), but this slice makes one level only: a name typed is trimmed, made one line, at most 60 characters, and a `/` or `\` in it becomes `-`. A stored value is read as it is (trimmed), so a newer copy that nests still shows its folder here, by its whole path.
2. **The folder travels as meta.** It is not in `LOCAL_ONLY`, so the sync sends it and another device takes it with the draft. The server needs no change. A Source round trip keeps it (`Folders.metaFields`, beside `Shelf.metaFields`).
3. **The list of folders and their order is a setting, `draftFolders`,** so a folder can be empty; `draftFoldersClosed` holds the folders closed in the list. The list shown is the stored folders in order, then any folder a draft is in that the setting doesn't hold (a draft filed on another device), sorted. So on another device a folder appears once a draft in it arrives; an **empty** folder stays on the device where it was made, as settings do. Syncing settings, if wanted, is a later decision for every setting, not this one.
4. **Folders are separate from the lists of ADR 0012.** Finishing, deleting, restoring or moving back leaves `meta.folder` alone. Drafts and Finished show folders as groups (unfiled drafts at the top); Drafts also shows empty folders; Recently deleted stays flat.
5. **Deleting a folder never deletes a draft.** It removes the folder from the setting and takes `meta.folder` off every draft in it, on any list, with Undo for a few seconds.
6. **"Back up all drafts" files each draft in its folder** inside the zip (`Poems/harbour.md`), the folder name made safe as a directory (no `: * ? " < > |`, no leading dots). The `.md` files themselves carry no folder: the working-file format is unchanged.

## Consequences

- Undoing this is easy: dropping `meta.folder` and the two settings puts every draft back in one list; nothing else reads them.
- An older copy of the app on another device shows a filed draft as unfiled and keeps the field when it saves (it sends `meta` as it has it).
- Renaming a folder isn't offered yet: it would be the same change as delete-and-refile, and can come later as one step.
- Tested by `tests/folders.test.js` (the rules, the zip's paths), `tests/sync.test.js` (the folder travels), `tests/folders.e2e.test.js` (the sidebar, Undo, Finished, the backup, Source) and `tests/folders.journey.test.js` (Chromium: across a reload, 44 px targets on a phone).
