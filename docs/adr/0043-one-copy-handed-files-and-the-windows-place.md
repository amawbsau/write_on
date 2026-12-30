# One copy of the desktop app, files a launch hands over, and the window's place

**Status: decided by the owner, 23 December 2026 (stream #259, slice D1: EL-01 A, EL-06 A, EL-15 B on the decisions page of the full review); the detail below decided by Claude and easy to undo.** Amends [ADR 0003](0003-electron-window-shows-only-the-app.md): main reads a file no dialog chose, and `window-prefs.json` stores two more things.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone, and this decision with it.

## Context

The full review of 23 December 2026 found three faults at the desktop app's edges:

- **EL-01.** Starting Write_On while it was open started a second process on the same profile. It could not read or keep the profile's storage, so it showed a library without the drafts and lost what was written in it.
- **EL-06.** A file handed to the app ("Open with", a file dropped on its icon, a shortcut, the command line) was ignored. `electron/main.js` never read its arguments.
- **EL-15.** The window always opened at 1280 by 860 in the middle of the screen, which is taller than the work area of a 1366 by 768 laptop.

ADR 0003 and its amendment hold what main does for the page: it reads a file only when the open dialog returned it, and writes without a dialog only to a `.md` path a dialog returned this session.

## Decisions

1. **One copy.** Main takes Electron's single-instance lock after the profile's path is set. A second launch hands its arguments to the first and quits; the first restores its window if minimised, shows and focuses it. `tests/architecture.test.js` keeps the lock in place.
2. **Main opens the first `.md`, `.markdown` or `.txt` path among a launch's arguments**, its own at the start and a second launch's when they arrive. `electron/launch.js` (pure, gated) picks it: the program's own path and every switch are passed over, the extension is matched in any case, and a relative path is read against the folder the launch came from. These are the extensions File › Open's "Markdown Files" filter lists; any other file is passed over without a word.
3. **The page's bridge gains nothing.** Main reads the file, keeps it, and sends the page the File › Open menu action; the page's `openFile` call is then answered with the handed file in place of the dialog, once. So `preload.js` and the page are unchanged, the file opens exactly as File › Open opens one (a new draft at the top of the library, "Opened chapter.md"), and the page still cannot name a path for main to read: a path comes only from a dialog or from a launch's arguments.
4. **A handed `.md` path is approved for Save, as a dialog's is.** The reasoning: the rule in ADR 0003 exists so that a compromised page cannot have main write a path nobody chose. A launch's arguments are not the page's to set: the page cannot start a process, and `openExternal` passes only `http`, `https` and `mailto`. Whoever can start Write_On with a path (the writer, the file manager, another program running as the writer) could already write that file without it. And the writer who opens `chapter.md` with Write_On and presses Ctrl+S expects `chapter.md` to be saved, as after File › Open. Only `.md` is ever approved (`ipc-guard.js`, unchanged), so a handed `.txt` or `.markdown` asks where to save, as it does after File › Open.
5. **The window's place is stored in `window-prefs.json`**, beside `frameless` and `spellcheck`, as the window closes: `bounds` (`x`, `y`, `width`, `height` of the window when not maximised, whole pixels) and `maximized` (true or false). Nothing else is added, and nothing is sent anywhere. Full screen is not remembered.
6. **`electron/window-options.js` decides where a window opens** (`windowBounds`), from the stored bounds and the displays' work areas that main gives it:
   - remembered bounds are restored when at least 100 px of them, each way, fall on a connected display; a side longer than that display's work area is cut to it and starts where it does;
   - otherwise (a first run, a display that has gone, bounds that are not four numbers) the window takes its remembered size, or 1280 by 860, no larger than the main display's work area, and is centred;
   - a window that was maximised is maximised again, over those bounds.

## Consequences

- Two windows of Write_On are no longer possible; that was never a working state. A second launch with no file only brings the window forward.
- A handed file that is missing or cannot be read opens nothing and says nothing. Saying why is EL-03's (slice D2: main answers `{ ok: false, reason }`), and should cover this path too.
- If the page never takes a handed file (it was reloading at that moment), the next File › Open returns that file instead of the dialog. It is the file the writer asked for, and the one after is the dialog again.
- A file handed over twice opens as two drafts, as File › Open twice does. Open Recent and "already open" belong to EE-01 and EE-03 (slice D4).
- The Windows package registers no file type (EL-06 B was not chosen): "Open with › Choose another app" and the command line reach it; `.md` does not list Write_On by itself.
- macOS hands files by the `open-file` event, not by arguments. No macOS build is shipped; a macOS build would need that event wired to the same function.
- `electron/launch.js` is a new shipped file (`scripts/build-win.js`, `tests/package.test.js`).
- Words typed in the last 180 ms before closing are still lost (EL-07): the new `close` handler keeps the window's place only. That finding is not decided yet.

## Amendment, 23 December 2026: the truth about the file (slice D2: EL-02 A, EL-03 B, EL-04 A, the owner's choices in stream #259; the detail decided by Claude and easy to undo)

The review found that the save status named the draft's file after every save to the app's own storage (EL-02), that a file that could not be read or written failed in silence (EL-03), and that Save after a restart opened its dialog on a name made from the title (EL-04).

1. **Main answers, it does not throw.** `openFile`, `saveFile` and `exportFile` reply `{ ok: false, reason, filePath }` when the file can't be read or written. `reason` is Node's error code (`ENOENT`, `EACCES`, `ENOSPC`, `EBUSY`…) or `UNKNOWN`, made by `electron/ipc-guard.js` (`fileFailure`); nothing else of the error crosses. The page turns it into words (`src/file-status.js`, `failureWords`): the code is the contract, and the words can change without touching main. A reply that worked carries `ok: true` beside what it had; a cancelled dialog is `{ canceled: true }` as before.
2. **A handed file that can't be read is said too.** It travels as decision 3 above has it: main keeps the refusal and sends the File › Open action, and the page's `openFile` is answered with it. (The consequence above, "opens nothing and says nothing", no longer holds.)
3. **The page says a refusal in `#fileAlert`**, `role="alert"`, which stays until dismissed: "Couldn't save report.md: its folder is no longer there. Your draft is still safe in Write_On.", with Save as… beside a failed save. `src/file-ui.js`, a UI part, owns it and every call to the three bridge methods; a call that throws (an older main) is said the same way.
4. **`meta.fileMark` is stored with a draft**: a fingerprint (two 32-bit hashes, 16 hex digits at most) of the draft's working Markdown, without image payloads, as its file last had it: set when the file is opened and when it is written. It is not the words and cannot be turned back into them. It is kept through Source view (`Drafts` `META_FIELDS`) and is never sent to the hosted app (`Sync` `LOCAL_ONLY`): it is about this device's file. Only the desktop app sets it.
5. **The save status says which place the words are in.** In the desktop app, for a draft with a file: "Saved to report.md …" while the draft's fingerprint is the stored one; "Saved on this device · report.md not updated" when it is not; "Saved on this device · report.md not written" after a write failed, until one works (held for the session only). A draft stored with a path and no mark (from before this) reads "not updated": the app cannot know, and one Save settles it. The tone stays calm: the draft is safe.
6. **The window's title carries "● " before it while the draft shown has a file that is behind**, as editors mark unsaved changes. Closing or quitting still does not ask (EL-02 C was not chosen).
7. **The Save dialog opens on the draft's own file** when `saveFile` is given a full path that is not approved this session (`ipc-guard.js`, `saveDialogPath`): Enter, and the system's "Replace?", keep one file. A path that does not end in `.md` is offered beside itself as `.md`. This only fills the dialog in; ADR 0003's rule (no write without a dialog to a path no dialog or launch gave this session) is unchanged.

Consequences:

- In a browser and on the iPad nothing changes: there the app writes no file of its own, the status names the opened file as before, and no mark is stored. Whether "Saved to report.md" is right there is a question of its own.
- The fingerprint is worked out on each save of a draft that has a file (one pass over its Markdown). ED-03 (whole-draft work after a pause) may want it moved there.
- Opening a file that the app reads differently from how it writes it (another editor's Markdown) is "in step" until the first edit, though Save would rewrite it in Write_On's form: the mark says the file holds these words, not these bytes.
- `fileMark` is one more field in a draft's meta and in a backup of the browser's storage; exported files never carry it.

## Amendment, 23 December 2026: the spelling languages are kept beside the window's place (slice D3)

`window-prefs.json` gains `spellLanguages`, the spelling languages chosen in Settings › Writing ([ADR 0051](0051-shipped-spelling-dictionaries-languages-and-about.md)): an array of the codes of shipped dictionaries. A file without it starts with the system's language where that is shipped.

## Amendment, 23 December 2026: recent files are kept beside the window's place, and Open Recent approves as a launch does (slice D4)

`window-prefs.json` gains `recentFiles`, the last eight full paths main opened or saved for a draft, newest first ([ADR 0057](0057-open-recent-show-in-folder-and-a-file-changed-on-disk.md)): written only by main, never read by or sent to the page, emptied by File › Open Recent › Clear Recent. A file chosen there travels as a handed file does (decision 3) and, when it is `.md`, is approved for Save as one is (decision 4). The consequence above that Open Recent and "already open" belong to slice D4 is met in part: a file opened twice is still two drafts.

`meta.fileMark` (the amendment above) is also taken away when main notices that the file changed outside Write_On, so the status says the file does not hold the draft's words.

## Amendment, 24 December 2026: a handed file that is already a draft (owner decision in stream #259)

A file handed over by a launch, as one chosen in File › Open or Open Recent, goes to the draft that already has it rather than opening a second draft of it; when its words differ from the draft's, the writer is asked ([ADR 0058](0058-a-file-opened-twice-the-save-on-the-way-out-and-esc-in-full-screen.md), EL-05 A). What main does for a handed file is unchanged. The window whose bounds this ADR remembers is now made hidden and shown, maximised if it was, once its page has drawn (EL-19 A).

## Amendment, 25 December 2026: the mark is the file's, not the words' (stream #188, `undo-saved`)

Undo and Redo keep the draft's `filePath` and `fileMark` as they are now ([ADR 0035](0035-a-drafts-meta-fields-kept-by-one-list.md)), so the status, the title's mark and "changed outside" stay true of the file; undone back to exactly what the file holds, the draft is saved to it again. A save marks the draft with the words that were written, not with what the draft holds by the time main answers.

## Amendment, 27 December 2026 (stream #259, slice K3; the owner's fq-09 A): no file is claimed where none is written

In a browser and on the iPad a draft opened from report.md read "Saved to report.md", though Write_On can't write that file there. It now reads "Saved on this device", with the time, and names no file. `statusOf` in `src/file-ui.js` says which case it is (`fileElsewhere`), and every word is in `savedLine` in `src/toolbar.js`: a browser that can write the file has only to answer `file` instead.
