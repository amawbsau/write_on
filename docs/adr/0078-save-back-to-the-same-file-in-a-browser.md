# Save back to the same file in a browser

**Status: decided by the owner, 27 December 2026 (stream #259, slice K5: fq-27, EN-02 A); the detail below decided by Claude and easy to undo.** Does in a browser what [ADR 0043](0043-one-copy-handed-files-and-the-windows-place.md)'s amendment, [ADR 0057](0057-open-recent-show-in-folder-and-a-file-changed-on-disk.md) and [ADR 0058](0058-a-file-opened-twice-the-save-on-the-way-out-and-esc-in-full-screen.md) do in the desktop app.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone: this is now the only way the app writes back to a file.

## Context

In a browser, Save downloaded a new copy each time (report.md, report (1).md…). Chromium browsers have the File System Access API: a page may keep a handle to a file the writer chose, and write to it with the writer's leave. Safari and Firefox have no pickers for it.

## Decisions

1. **Where the browser has both pickers** (`showOpenFilePicker`, `showSaveFilePicker`), File › Open uses the browser's own picker, and the draft keeps the file's handle. Save (Ctrl+S) then writes the working `.md` back to that file. Save as… asks where, and the draft is kept in the file chosen.
2. **The handle lasts as long as the page is open, in memory only.** Nothing new is stored: not the handle (IndexedDB could hold one), nor the fingerprint of what the file last had, which the desktop app keeps as `meta.fileMark`. After a reload the draft has no file to write, and Save downloads, as before.
3. **Everywhere else nothing changes.** Without the API, and for a draft with no handle, Save downloads. Where the browser refuses to show its picker (a page framed in another), Open falls back to the file field, and Save as… to a download, which says why.
4. **The status tells the truth as the desktop's does**, only for a draft whose handle is held: "Saved to report.md", "report.md not updated", "report.md not written", and the ● on the title.
5. **A file is read before every write.** If its words aren't the ones Write_On last read or wrote there, nothing is written: the notice of ADR 0057 asks, Load or Keep mine. **Until the writer answers, Save writes nothing and asks again**, however often it is pressed and whatever became of the notice. Keep mine lets the next Save write over the words the writer was asked about; if the file has changed again since, Save asks again. Load into the draft makes the file's words the ones Write_On last read. Load beside it (the draft had changes, or the file came back reviewed, ADR 0079: cut, 31 December 2026) leaves the question open for the first draft: its Save asks before it replaces them. On coming back to the window the shown draft's file is looked at too, its words read only when its time or size moved. A change is said once there.
6. **A refusal is said in `#fileAlert`** (role=alert) with Save as…: leave not given, the file gone, the disk full, the file in use. The browser writes to a copy and puts it in the file's place only when all of it is there, so a failed write leaves the file as it was. What a file holds after a write is the text written, not what is read back: by then that may be another program's.
7. **A file is known by its handle (`isSameEntry`), not its name:** a page never learns a path, and two files can share a name. The same file opened again goes to its draft (EL-05).
8. **Logic apart from the browser.** `src/browser-files.js` is pure, with the pickers passed in; it answers in the shape of the desktop bridge, so `src/file-ui.js` runs both. The page still loads and sends nothing.

## Consequences

- Between the read and the write there is a moment when another program could write; the API has no lock against it.
- A handle is one window's. A draft open in two windows has a file only in the one that opened it; if both hold one, each notices the other's write as a change.
- A file dropped on the page or handed over by the system keeps no handle.
- Remembering files across a reload would store handles and have the browser ask for leave again: a change to what is stored, for the owner.
