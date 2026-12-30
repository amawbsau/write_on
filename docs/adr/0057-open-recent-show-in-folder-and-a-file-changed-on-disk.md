# Open Recent, Show in folder, and a file changed on disk

**Status: decided by the owner, 23 December 2026 (stream #259, slice D4: EE-01 A, EE-02 A, EE-03 A on the decisions page of the full review); the detail below decided by Claude and easy to undo.** Amends [ADR 0003](0003-electron-window-shows-only-the-app.md) and [ADR 0043](0043-one-copy-handed-files-and-the-windows-place.md): main reads a path from a list it stored, looks at a file again without a fresh choice, shows a file in its folder, and `window-prefs.json` stores one more thing.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone: Open Recent, Show in folder and its watching of files went with it. A browser still notices a changed file (ADR 0078).

## Context

The full review of 23 December 2026 proposed three enhancements to the desktop app, and the owner chose option A of each:

- **EE-01.** A writer who keeps drafts as `.md` files comes back to the same few. File › Open Recent: the last eight opened or saved paths, with Clear.
- **EE-02.** The status names the file ("report.md") but not where it is, and two files can share a name. The full path and a "Show in folder" button in the save status's popout.
- **EE-03.** Files kept in a synced folder or a git repository change behind the app. When the window regains focus, compare the file with what the draft last read or wrote and offer Load / Keep mine.

The rule so far (ADR 0003's amendment of 20 December, ADR 0043): main reads a file only when a dialog or a launch's arguments gave its path, writes without a dialog only to a `.md` path a dialog or a launch gave this session, and the page never names a path for main to read. Each of the three asks main for something that rule did not cover.

## Decisions

### Open Recent (EE-01)

1. **Main keeps the list, alone.** `recentFiles` in `window-prefs.json` (written by `writeWindowPrefs`, which merges, beside `bounds`, `spellcheck` and `spellLanguages`): up to eight full paths, newest first, each once (`electron/recent-files.js`, pure, gated). Main adds a path only after it has itself read the file for the page (File › Open's dialog, a launch's arguments, Open Recent) or written it for Save. An export is not a draft's file and is not listed.
2. **The page can neither add to the list nor read it.** No bridge method and no IPC channel touches it; `tests/architecture.test.js` keeps it so. The only path the page ever hands main is Save's `filePath`, which reaches the list only when main wrote it, which needs it approved or chosen in the Save dialog.
3. **The list is shown and chosen in main's own menu**, File › Open Recent: a row for each file ("report.md — its folder"), then Clear Recent; "No Recent Files" when empty. The menu is rebuilt when the list changes. A chosen row travels as a handed file does (ADR 0043, decision 3): main reads it, keeps the reply, and sends the page the File › Open action, whose `openFile` call is answered with it. The bridge gains nothing for this.
4. **A `.md` opened from the list is approved for Save, as a launch's is.** The reasoning is ADR 0043's. The rule exists so that a compromised page cannot have main write a path nobody chose. The page cannot put a path in the list (decision 2) and cannot click main's menu; whoever can edit `window-prefs.json` in the profile is already running as the writer and can write the file without Write_On. And the writer who picks `chapter.md` from Open Recent and presses Ctrl+S expects `chapter.md` to be saved. Only `.md` is approved (`ipc-guard.js`, unchanged): a listed `.txt` or `.markdown` opens, and asks where to save.
5. **A listed file that has gone is said, and leaves the list.** The read fails with `ENOENT`; the page says "Couldn't open b.md: it is no longer there." in `#fileAlert` as for any refused open, and main drops the path and rebuilds the menu. Any other refusal (no permission, in use) is said and the path stays.
6. **Clear Recent empties the stored list.** It does not withdraw this session's approvals: those came from a choice already made.

### What main knows of this session's files (the ground for EE-02 and EE-03)

7. **Main keeps, for this session only, each file it read or wrote for a draft, as it last had it** (`electron/disk-check.js`, pure, gated, the file system passed in): the path, the file's modified time and size, and a SHA-256 of the words. These are the paths a dialog, a launch or Open Recent gave: `.md`, and also a `.txt` or `.markdown` that was opened (which Save still asks about). Nothing of it is stored.
8. **The page says which of them the draft shown is kept in** (`activeFile(filePath)`), and main keeps that only when it is one of the files of decision 7; otherwise nothing is active. Main answers `{ known }`, which is all the page learns. This is the page naming a path, as Save's `filePath` is, and it is held the same way: a path main was not given this session selects nothing.

### Show in folder (EE-02)

9. **`showInFolder()` takes no path.** Main calls `shell.showItemInFolder` on the active file of decision 8, or refuses (`false`). A page that asks with a path of its own choosing is shown the draft's file, or nothing. The handler is the one place `showItemInFolder` is called, and `tests/architecture.test.js` keeps its signature.
10. **The popout says the path; the button is offered only when main will act.** The save status's popout (`renderSaveStatus`; `src/file-ui.js` adds to it, after `accountUi.renderSaveTip`) gains the draft's full path, from the draft itself, and "Show in folder" when main answered `known`. After a restart the path is still said, with no button until the file is opened or saved again in this session *(amended 25 December 2026, below: a file still in Open Recent has the button after a restart)*. The button keeps the focus through the popout's redraw at every save, and is reached by Tab from the nib.

### A file changed on disk (EE-03)

11. **On the window's `focus`, main looks at the active file and no other.** It compares modified time and size with what it holds (decision 7); only if they moved does it read the file, and only if the words' hash differs is it a change. A file touched without change is not one. A file that has gone or can't be read says nothing here: Save says it.
12. **The page is told only that it changed** (`writeon:file-changed`, `{ filePath }`, the path the page gave). The words cross only when the writer chooses Load: `loadChangedFile()` takes no path and answers with the file main itself noticed, once; asked at any other time it answers `{ canceled: true }` and reads nothing.
13. **It never loops.** Main notes a file as it writes it, so Write_On's own save is not a change; and a change, once said, is the new state main holds, so it is said once.
14. **The page says it in `#fileAlert`**, as a notice: "report.md changed outside Write_On. Load opens what it holds now as a new draft; this draft stays in your library.", with **Load** and **Keep mine**. When the draft had moved on from its file before the change (`meta.fileMark`, ADR 0043's amendment), the words say so: "…, and this draft has changes it doesn't hold."
15. **The draft's mark goes when the change is noticed** (`FileStatus.stale`), because the file no longer holds its words: the status reads "Saved on this device · report.md not updated" and the window's title carries "● ", whichever button is pressed.
16. *(Amended by [ADR 0058](0058-a-file-opened-twice-the-save-on-the-way-out-and-esc-in-full-screen.md), 24 December 2026: when the draft had no changes of its own, Load brings that draft up to date in place; what follows holds when it had.)* **Load opens the file's words as a new draft, as File › Open does**; the draft that was there stays in the library with its file's path. Nothing is merged and nothing is lost: the other version is a draft beside mine, which is the app's own idea (EE-03 B, the difference as paragraph takes, was not chosen). **Keep mine** closes the notice; Ctrl+S then writes mine over the file, as the status says it would.

## Consequences

- `electron/recent-files.js` and `electron/disk-check.js` are new shipped files (`scripts/build-win.js`, `tests/package.test.js`). The bridge gains `activeFile(filePath)`, `showInFolder()`, `loadChangedFile()` and `onFileChanged(callback)`.
- `window-prefs.json` now holds paths of the writer's files. It is in the profile, on this device, and nothing sends it anywhere. Clear Recent removes them.
- After a restart, a draft's file is not looked at for changes and has no Show in folder until it is opened or saved again in that session: main was not given it. Open Recent makes that one choice. *(Amended 25 December 2026, below.)*
- The check runs when the window regains focus, not while it has it: a file changed while the writer is typing is noticed the next time they come back.
- A draft kept in a file but not shown is not looked at. When it is shown and the window next regains focus, it is.
- Load when the draft had no changes of its own leaves two drafts of the same file in the library, the older reading "not updated". Replacing in place was not chosen: it would discard a draft without the writer asking. *(The owner has since chosen it for that one case: ADR 0058.)*
- Open Recent is in the app's menu bar only (Alt brings it where the bar is hidden); the page's own File & Export menu does not list it, because the page cannot read the list. *(Amended 27 December 2026, below.)*
- The Windows taskbar's jump list (EE-01 B) was not chosen: nothing is handed to Windows.

## Amendment, 25 December 2026: after a restart, a path in Open Recent is trusted for reading (OQ-30 B)

**Status: decided by the owner, 25 December 2026 (stream #259, slice Q7: OQ-30 B on the page "Write_On open questions, 25 December"); the detail below decided by Claude and easy to undo.**

After a restart main had been given nothing, so a draft kept in a file had no Show in folder and was not looked at for changes until the writer opened or saved the file again. The owner chose that a path in Open Recent's list is trusted **for reading**. Decisions 7 to 13 now read with these:

17. **A file main may look at is given or listed.** *Given* is decision 7: main read or wrote it this session, at the writer's choice. *Listed* is new: it is in `recentFiles`, the list only main writes and only after the writer opened or saved that file through a dialog, a launch or the menu (decisions 1 and 2). Nothing new is stored.
18. **The page still names a file only by what main holds.** `activeFile(filePath)` is compared with the list exactly as the list compares its own paths (`recentFiles.entry`: a full path, resolved, case folded only on Windows), and what main then holds, reads and shows is **its own stored entry**, not the page's string. A path that merely looks like one (a neighbour, the folder, a longer or shorter name, `..` leading elsewhere, a relative name) matches nothing, and nothing of it is read or stat'ed. The page learns `{ known }`, as before.
19. **A listed file is read once when the page names it**, so that main holds it as it is now (modified time, size, the hash of its words): that is what a later change is measured against. The words stay in main. A listed file that has gone or can't be read is not active; the list is not touched (only Open Recent's own read drops a file that has gone, decision 5).
20. **Listed is for reading only.** It allows Show in folder, the look on focus, and Load. It never approves a path for Save: `readForPage(filePath, readingOnly)` hands over the words of a listed file without `approvedPaths.approve` and without noting it as given or moving it in the list, so a Load the page asks for cannot turn into a write. Ctrl+S on such a draft opens the Save dialog on the draft's own file (ADR 0043's amendment, `ipcGuard.saveDialogPath`), as it did before this amendment; choosing there, or opening the file from Open Recent, makes it given.
21. **A file that leaves the list stops being trusted, at once.** Every use (`active()`, `check()`, `takeChanged()`) asks the list again: after Clear Recent, or when a ninth file pushes it out, a listed file is not shown, not stat'ed, not read and not handed over, even if a change to it had already been noticed. This differs from decision 6 on purpose: Clear does not withdraw what the writer *chose* this session, and a listed file was not chosen this session.

### The page as an attacker

- *Have main read or reveal a path of its choosing.* It can select only an entry of main's list (18). No channel reads or changes the list (decision 2; `tests/architecture.test.js`).
- *Put a path in the list.* Only `noteFile` adds, after main read or wrote the path for a dialog, a launch or the menu. Save's `filePath` reaches the list only once approved or chosen in the Save dialog.
- *Get the words of a listed file.* It learns one bit (changed) when the file changes after it was named, and can then call `loadChangedFile()` once without the writer pressing Load. That was already so for a given file. The files are ones the writer opened in Write_On, whose words the page was given then; what is new is that this reaches across a restart, for at most eight files, until Clear. That is the trust the owner chose.
- *Write a listed file.* Not without the Save dialog (20).
- *A listed path whose file was replaced by a link to somewhere else.* `shell.showItemInFolder` opens the file manager on the listed path's folder with the link selected; it does not follow the link, and reveals nothing but a folder the writer already used. Reading does follow it (`statSync`, `readFileSync`): main would hash the target's words, and Load would hand them to the page. It is left so, for three reasons: it is what a given file and Open Recent's menu already do; writers do keep notes behind links (a synced folder, dotfiles), and refusing links would break those; and whoever can replace a file in the writer's folder already runs as the writer and can read the target without Write_On. The page cannot make a link. Nothing is written through the link without Save's dialog.
- *Edit `window-prefs.json`.* Whoever can is already running as the writer (decision 4's reasoning).

### Consequences

- After a restart, a draft whose file is still among the last eight has Show in folder, and a change made to the file **from then on** is noticed when the window regains focus. Load brings it in; Save still asks once.
- **A change made while Write_On was closed is still not noticed** on its own: main keeps no state of a file across restarts, and the page's mark (`meta.fileMark`) is of the draft's own serialisation, which main cannot compare with a file. Opening the file from Open Recent says so (EL-05, ADR 0058). Noticing it at launch would need main to store each listed file's state beside the list (a change to what is stored): an open question for the owner.
- A draft whose file fell out of the last eight is as before: no button, no look, until it is opened or saved again.
- Main reads `window-prefs.json` once more at each `activeFile`, focus and Show in folder (the list is not cached, so Clear holds at once).
- `disk-check.js`'s `takeChanged()` now answers `{ filePath, given }`; `createKnownFiles(fs, listed)` is passed the list's lookup. No channel and no bridge method was added; `electron/preload.js` is unchanged.

## Amendment, 27 December 2026: the page's File menu opens the same list (fq-43 A)

**Status: decided by the owner, 27 December 2026 (stream #259, slice K2); how, decided by Claude and easy to undo.**

22. **The page's File menu has Open Recent, and main draws the list.** The row asks `windowAction('openRecent', { x, y })`; main pops up the very submenu the menu bar has (`recentMenu()`), there, and answers what is chosen in it itself. The page gives a place and is told nothing of the list; a file chosen reaches it as one chosen in the menu bar does (`openHandedFile`). So decisions 1, 2 and 18 stand, no channel reads the list (`tests/architecture.test.js` still says so), and a file chosen there is *given*, saved without asking, because the writer chose it in main's own menu.
23. **Why not a list drawn by the page.** The page would then hold the paths, and would name one to be opened. Either that made the file given, and a page run by an attacker could have a listed file written without a dialog (decision 20 refuses exactly that), or it did not, and the same words in two menus would do two things at the next Ctrl+S.
- `writeon:windowAction` gains one action; `electron/preload.js` is unchanged.
