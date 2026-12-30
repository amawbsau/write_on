# The Electron window shows only the app's page; links open in the default browser

**Status: decided by Claude, 11 December 2026 (security hardening; easy to undo).**

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone, and this decision with it.

The preload script gives the page `window.electronAPI`, which can open and save files through dialogs, write the clipboard and make HTTP requests to any address (for BYOK AI and publishing without CORS). Before this decision nothing limited where the window could go: a link followed in a draft, or `window.open` (which `app.js` uses for publishing links), could put another page in a window with that bridge. Electron's security checklist asks for navigation and new windows to be limited.

## Decisions

1. **`electron/navigation.js` decides**: the app's own page (any hash or query) stays; `http`, `https` and `mailto` links go to the default app; everything else is refused.
2. **Both routes are held**: `will-navigate` for the window itself and `setWindowOpenHandler` for new windows, which are always refused (web links open outside).
3. **`writeon:openExternal` uses the same rule.**

## Consequences

- Links that used to open in an Electron window open in the default browser.
- `tests/architecture.test.js` keeps the handlers and the isolation settings in place; `tests/electron.journey.test.js` checks the behaviour in Electron.

## Amendment, 20 December 2026: what main fetches and writes (design review items 4 and 5; owner decision on PR #192)

A compromised page could ask the main process to fetch any URL (`writeon:aiRequest`, `writeon:httpRequest`) and to write any path (`writeon:saveFile`). `electron/ipc-guard.js` (pure, gated, `tests/ipc-guard.test.js`) now decides:

1. **A request goes only to `https:`**; `http:` only to `localhost`, `127.0.0.1` and `[::1]` (Ollama). Other schemes, URLs with a name or password, and link-local or metadata addresses (169.254.0.0/16, `fe80::`, `metadata.google.internal`) are refused with `{ ok: false, status: 0, text: <reason> }`. Hosts stay free, because Azure resources, Ghost sites and Ollama are the writer's choice.
2. **`redirect: 'manual'`**: a redirect is handed back to the page as its 3xx reply, never followed to a host nobody checked.
3. **`saveFile` writes without a dialog only to a path an open or save dialog returned this session, ending in `.md`**; any other `filePath` shows the Save dialog. A path kept in a draft from an earlier session therefore asks once.

Consequence: an Ollama server on another machine over plain `http` is refused (use https or a tunnel to localhost).

## Amendment, 23 December 2026: one copy, handed files, the window's place (owner decisions in stream #259)

[ADR 0043](0043-one-copy-handed-files-and-the-windows-place.md) widens two things here, both by the owner's choice: main also reads the first `.md`, `.markdown` or `.txt` path among a launch's arguments (never a path the page names), and such a `.md` path is approved for Save as a dialog's is; `window-prefs.json` also stores the window's bounds and whether it was maximised. The app takes the single-instance lock.

A further amendment to ADR 0043 (slice D2, the same day) changes what main answers, not what it may reach: `openFile`, `saveFile` and `exportFile` reply `{ ok: false, reason, filePath }` with the system's error code when a file can't be read or written, and the Save dialog for a path not approved this session opens on that path. Rule 3 above is unchanged: the dialog still asks.

## Amendment, 23 December 2026: shipped dictionaries, spelling languages and About (owner decisions in stream #259)

[ADR 0051](0051-shipped-spelling-dictionaries-languages-and-about.md) widens what main reads, writes and stores, by the owner's choices (EL-18 B, EE-04 A, EL-12 A): main copies the app's own shipped spelling dictionaries (`dictionaries/*.bdic`) into the profile's `Dictionaries` folder before the app is ready, so that Chromium's spellchecker fetches none, and tells the session to check only shipped languages; `window-prefs.json` also stores `spellLanguages`; and main reads two of the app's own licence files (`drawing/THIRD-PARTY-LICENSES.txt`, `dictionaries/LICENSES.txt`) for About. The bridge gains `spelling()`, `setSpellLanguages(codes)` and `about()`; the page names no path in any of them, and main keeps only language codes whose dictionary is shipped. The app menu gains Help › About Write_On. With this the desktop app's shell, like its page, asks nothing of the network unless the writer does.

## Amendment, 23 December 2026: Open Recent, Show in folder and a file changed on disk (owner decisions in stream #259)

[ADR 0057](0057-open-recent-show-in-folder-and-a-file-changed-on-disk.md) widens what main reads, shows and stores, by the owner's choices (EE-01 A, EE-02 A, EE-03 A). Main keeps the last eight paths it opened or saved as `recentFiles` in `window-prefs.json` and reads one when the writer chooses it in main's own File › Open Recent menu; such a `.md` path is approved for Save as a dialog's is. The page can neither add to that list nor read it. Main also keeps, for the session, the files it read or wrote; the page says which of them the draft shown is kept in (`activeFile`), and only that file is shown in its folder (`showInFolder()`, which takes no path) and looked at again when the window regains focus. The page is told only that it changed; its words cross once, when the writer chooses Load (`loadChangedFile()`, which takes no path). Rule 3 of the amendment of 20 December is unchanged for every other path: the Save dialog still asks.

## Amendment, 24 December 2026: Esc in full screen, and the window shown when ready (owner decisions in stream #259)

[ADR 0058](0058-a-file-opened-twice-the-save-on-the-way-out-and-esc-in-full-screen.md) changes two things main does, by the owner's choices (EL-09 A, EL-19 A), and widens nothing. Main no longer leaves full screen on Esc itself: the page asks, with a new `windowAction`, `leaveFullScreen`, which leaves full screen if the window is in it and does nothing otherwise (the page could already toggle it). And the window is made hidden and shown on `ready-to-show`, with a remembered maximised state applied there. No new channel, nothing read, written or stored.

## Amendment, 24 December 2026: the menu bar from the page, as data (owner decisions in stream #259)

[ADR 0060](0060-one-menu-bar-from-the-command-registry.md) adds one channel and changes what three window actions answer, by the owner's choices (EL-10 A, EL-11 A, EL-13 A, EL-16 B, EE-05 A). The page sends main its menu bar through `writeon:setMenu`: labels, shortcuts, command ids and ticks, which `electron/app-menu.js` keeps only as far as they are that (no role, no handler, nothing run); a command chosen goes back to the page by its id on `writeon:menu-action`, so the bar can do only what the page already could. Open Recent, Quit, the clipboard's roles and the developer's items are main's own and cannot be named or changed by the page. `windowAction`'s zoom actions answer the level reached; a new `goalProgress` sets the window's progress bar from one number, or clears it; `reload` and `inspect` are refused in the packaged app, whose menus have neither. Nothing new is read, written or stored.

## Amendment, 25 December 2026: a path in Open Recent is trusted for reading after a restart (owner decision OQ-30 B in stream #259)

[ADR 0057's amendment of the same day](0057-open-recent-show-in-folder-and-a-file-changed-on-disk.md) widens what two channels mean, and adds none. `activeFile(filePath)` now also selects a file that is in main's stored Open Recent list (compared exactly, after the list's own normalising; main keeps its own entry), and main reads that file once to hold its state. `showInFolder()` and `loadChangedFile()` still take no path, and act on that file while it stays in the list. This trust is for reading only: such a path is never approved for Save, so rule 3 of the amendment of 20 December holds unchanged: the Save dialog asks. A path removed from the list (Clear Recent, or pushed out by the eight-entry limit) is no longer shown or read.

## Amendment, 26 December 2026: the window, the bridge and the requests hardened (issue #129)

[ADR 0087](0087-the-desktop-app-hardened-fuses-calls-requests-and-permissions.md) narrows what is here and widens nothing. A frame in the page goes nowhere; the session gives only the permissions the app uses and downloads only files the page made; every bridge call is answered only to the app's own page and only with the arguments its rule names; main sends the page's requests itself, to the address it checked. Rules 1 to 3 of the amendment of 20 December stand, with a host judged as the one it names.
