# One copy of the desktop app, files a launch hands over, and the window's place

**Status: decided by the owner, 23 December 2026 (stream #259, slice D1: EL-01 A, EL-06 A, EL-15 B on the decisions page of the full review); the detail below decided by Claude and easy to undo.** Amends [ADR 0003](0003-electron-window-shows-only-the-app.md): main reads a file no dialog chose, and `window-prefs.json` stores two more things.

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
