# One menu bar, from the command registry; the app's own Undo; zoom that says its level; the goal on the taskbar icon

**Status: decided by the owner, 24 December 2026 (stream #259, slice D6: EL-10 A, EL-11 A, EL-13 A, EL-16 B, EE-05 A on the decisions page of the full review, second round); how the one list reaches both menus, and the detail below, decided by Claude and easy to undo.** Amends [ADR 0003](0003-electron-window-shows-only-the-app.md) (one new channel, three new or changed window actions).

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone, and this menu bar with it (`src/menu-bar.js`, the desktop keys and zoom commands).

## Context

The full review of 23 December 2026 found the desktop app with two sets of menus. The menu bar was a hand-written template in `electron/main.js`; the page's menus, palette and shortcuts come from the command registry (`src/commands.js`). So the same action had two names ("Toggle Minimal Chrome" and "Focus mode"), Redo two keys, and the bar had no Help, Find, Print or Settings, no access keys and no ticks (EL-11). Its Undo and Redo were Electron's roles, the browser's own text undo, not the app's history: after ghosting a paragraph Edit › Undo did nothing (EL-10). Reload and Developer Tools sat in the writer's View menu, and Reload forgot the session's keys without a word (EL-13). Ctrl+= did not zoom in, and nothing said the level reached (EL-16). And the day's goal, a 2 px bar in the page, could be on the taskbar icon (EE-05).

The registry is logic in `src/`, built into `write_on.html`. Main cannot `require` it in the package unless the file is shipped beside `electron/*.js`.

## Decisions

### How the one list reaches both menus (EL-11)

1. **The page describes the menu bar and sends it to main as data.** `src/menu-bar.js` (logic, Node-tested) says which command sits in which menu and describes the bar from the registry: for each command its id, its name in a menu and its one shortcut as the registry writes it (`Mod+Shift+S`), and a tick where it is a toggle. `src/desktop-ui.js` sends the description through one new channel, `writeon:setMenu` (`electronAPI.setMenu`), at the start and again whenever a tick changes.
2. **Why not ship `src/commands.js` to main.** Main would then run a file from `src/` (the package ships only `electron/`, the page, the drawing bundle and the dictionaries, and `tests/package.test.js` holds that), and would still need a channel: only the page knows whether the Lab is open or which view mode shows. One channel that carries the whole description does both jobs and keeps the boundary where it was: `src/` is the page's, `electron/` is main's, and neither requires the other.
3. **What crosses is data, and main keeps only what it expects** (`electron/app-menu.js`, `clean`): at most eight menus of forty items, one level of submenu; a label is one line of at most sixty characters; an id is `word.word`; a shortcut must be one the registry's grammar allows (Mod, Alt, Shift and one key), else it is not shown; a tick is a boolean. Everything else on an item (a `role`, a `click`, an `enabled`, a deeper submenu) is dropped. Nothing in the description is run. A command chosen is sent back to the page by its id on the existing `writeon:menu-action` channel, and the page runs it as the palette would: the bar can do nothing the page could not already do.
4. **Main's own items never come from the page.** Open Recent (ADR 0057), Quit, the clipboard's five (Cut, Copy, Paste, Paste as plain text, Select all: Electron's roles) and the developer's are named in the description by a fixed word (`main: 'recent'`) and made in main. The page gives the clipboard's items their names from the registry's `BROWSER_KEYS`, so those too have one name; it cannot name any other role.
5. **Until the page has sent its menu** (a moment at the start; and if it never does) the bar is a short one of main's own: File (Open Recent, Quit), Edit (the clipboard's), View (the developer's, outside the package).
6. **One name.** A command's name in a menu is its `menu` in the registry, or its label. `tests/menu-bar.test.js` compares it with the words of the page's own File and Tools menus in `src/template.html`, so the two cannot drift. The bar is File, Edit, View, Tools, Help, the platform's order; Help has the tour, the tutorial draft, Shortcuts and About; File gains Print… and Settings… (Ctrl+,); Edit gains Find… and Replace…; View the Library, the view modes and zoom; Tools the command palette.
7. **One shortcut, and the page answers it.** The bar shows each command's shortcut and does not register it (`registerAccelerator: false`): the page hears its own keys, in the desktop app as in a browser, so a key cannot run twice. `desktopKeys` in the registry are keys a browser keeps for itself and only the desktop window answers (Ctrl+N, Ctrl+P, Ctrl+comma, the zoom keys, F11); `src/desktop-ui.js` listens for them when the bridge is there. A function key alone is the exception: the bar registers F11 as well, since it is no chord the page's shortcuts hear when focus is elsewhere.
8. **Access keys are given by main**, as the platform's convention: in each menu, the first free letter that starts a word, else the first free letter; an ampersand in a name is escaped. The top menus get theirs the same way (Alt+F, E, V, T, H).
9. **Ticks.** A command with a `tick` in the registry is a checkbox in the bar; the three view modes are radios. The page reads which are on after each click, key and menu command, and when the root's or the body's classes change, and sends the bar again only when it differs from the one last sent.

### Undo and Redo (EL-10)

10. **Edit › Undo and Redo are commands like the rest**: `edit.undo` and `edit.redo`, run by the page. The native right-click menu's Undo and Redo send the same ids. Redo shows Ctrl+Y, the registry's key.
11. **A command chosen in the bar honours its condition**, as its key does: Bold with nothing to make bold does nothing. Undo and Redo chosen while a text box has the focus ask for that box's own undo (`document.execCommand`), as Ctrl+Z does there.

### Reload, Developer Tools and Inspect (EL-13)

12. **They are offered only outside the packaged app, or when it is started with `--dev`** (`appMenu.developerTools(app.isPackaged, process.argv)`). In the package the View menu and the native right-click menu have none of them, `windowAction('reload')` and `('inspect')` are refused, and `getWindowState` says `developer: false`, on which the page hides Reload and Inspect element in its own right-click menu (their markup stays where it is, in `src/template.html`).

### Zoom (EL-16)

13. **Ctrl+= zooms in, as Ctrl+Shift+= and the number pad's plus do.** Zoom moves between the steps browsers use (50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300 %; `windowOptions.zoomStep`), from wherever it was. `windowAction('zoomIn' | 'zoomOut' | 'resetZoom')` now answers `{ zoom: percent }` and the page says it in a toast, "Zoom 125 %". The three are commands, in View and in the palette in the desktop app only (`needs: 'desktop'`); a browser's zoom is the browser's.

### The day's goal on the taskbar icon (EE-05)

14. **The goal bar's fraction goes to the window's progress bar.** `src/desktop-ui.js` watches the page's goal bar and sends `windowAction('goalProgress', { fraction })`: the day's words over the goal, to a hundredth, while the bar is shown and the goal is not met; -1 otherwise. Main sets `setProgressBar` to the fraction when it is a number from 0 up to 1, and clears it for anything else (`windowOptions.progressValue`). The fraction is all that crosses: no count, no goal, no words. Nothing is stored.

## Consequences

- The menu bar is the page's a moment after the window is shown, not before; the journeys wait for it.
- A page that sent nonsense would get the short menu, or a bar of commands that only run in that page. Open Recent and Quit stay reachable whatever it sends.
- `src/app.js` still hears main's older action names; main now sends only `open-md` of them (a file handed over). The rest are dead until the Page lane removes them.
- Settings' Shortcuts list shows the registry's `keys`, not `desktopKeys`: Ctrl+N and the zoom keys are in the menu bar but not in that list. *(Amended 27 December 2026, stream #259, slice K2, fq-43 A: in the desktop app it lists them, `Commands.shortcuts(list, desktop)`; in a browser, which keeps those keys for itself, it doesn't. The page's File menu has Open Recent: ADR 0057's amendment.)*
- Zoom is kept by Chromium for the page's origin, as before; a stored half-step from the old 0.5-level steps is moved to the nearest step at the next change.
- On macOS (not shipped) the bar would register its accelerators whatever `registerAccelerator` says, and the system would take them before the page: still once each.
- A second window action that the page can call often (`goalProgress`) is bounded by the page sending only a changed fraction.
