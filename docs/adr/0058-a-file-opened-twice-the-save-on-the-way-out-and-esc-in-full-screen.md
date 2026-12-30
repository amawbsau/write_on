# A file opened twice, the save on the way out, and Esc in full screen

**Status: decided by the owner, 24 December 2026 (stream #259, slice D5: EL-05 A, EL-07 A, EL-08 A, EL-09 A, EL-19 A on the decisions page of the full review, second round; and D4's open question, answered with EL-05); the detail below decided by Claude and easy to undo.** Amends [ADR 0057](0057-open-recent-show-in-folder-and-a-file-changed-on-disk.md) (decision 16 and one consequence), and [ADR 0003](0003-electron-window-shows-only-the-app.md) and [ADR 0043](0043-one-copy-handed-files-and-the-windows-place.md) in one small way each. Nothing new is stored, and main reaches nothing it did not reach before.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone, and Esc in full screen with it. A file opened again in a browser that can write it (ADR 0078), and the save on the way out, stand.

## Context

The full review of 23 December 2026 found five faults in the desktop app, and the owner chose option A of each:

- **EL-05.** File › Open on a file that is already a draft added a second draft tied to the same path; Save from either overwrote the file, so the older could silently replace the newer.
- **EL-07.** The page saves 180 ms after the last key and nothing saved on the way out, so words typed just before closing (or reloading) were gone at the next start. The browser and the iPad had the same fault.
- **EL-08.** Where the toolbar is the title bar, the title box stretched over the free space and, being a text box, did not drag the window.
- **EL-09.** In full screen, Esc closed what was open and left full screen too: main left on any Esc without knowing whether the page had used it.
- **EL-19.** The window appeared before the page had drawn, filled with the window's own navy, whatever the theme.

D4 (ADR 0057) had left a question for the owner: when a file changed outside Write_On and the draft had no changes of its own, should Load replace the draft in place? The owner's answer came with EL-05: yes.

## Decisions

### A file opened twice (EL-05)

1. **A file that a draft is already kept in is not opened as a second draft.** When main hands the page a file (File › Open, a launch's arguments, Open Recent), the page looks for a draft with that path that is not in Recently deleted (`FileStatus.draftOf`). With none, the file opens as a new draft, as before. With one, that draft is shown.
2. **When the file's words are the draft's, that is all.** The file, read as File › Open reads it, is compared with the draft as it would be written (`serializeWorkingMarkdown`, without image payloads: what `meta.fileMark` is taken from). Equal: the draft is marked as in its file and a toast says "report.md is already open".
3. **When they differ, the writer is asked**, in `#fileAlert` as a notice, with **Load** and **Keep mine**, as D4's check on focus asks. The words say which case it is: "report.md is already this draft, and it has changed on disk since…" when the draft had no changes of its own, and "…and the draft has changes the file doesn't hold…" when it had. The draft's mark goes, as in ADR 0057's decision 15. The file's words are the ones main handed over with the open; Load reads nothing again.
4. **A draft in Recently deleted does not count.** Its file opens as a new draft; restoring the deleted one then gives two drafts of the file, which is the writer's doing.
5. **The path is compared as it is written**, as the rest of the page compares paths. Two spellings of one file (another case on Windows, a link) are two files to the page.

### Load, when the draft had no changes of its own (amends ADR 0057, decision 16)

6. **Load brings such a draft up to date where it is.** "No changes of its own" means the draft's words were the ones its file last held (`FileStatus.holds`: its `fileMark` is theirs) when the question was asked, and have not been edited since. Then nothing of the writer's would be lost, and Load replaces the draft's text with the file's: the same draft (its id, its place in the library), keeping what the file does not hold (`Drafts.keptThroughSource`, as leaving Source view does). The alert says so: "Load brings this draft up to date with it; Keep mine leaves the draft as it is."
7. **With changes of its own, Load is as ADR 0057 decided**: the file opens as a new draft beside it, and nothing is merged. Words typed between the question and Load are changes of its own. A draft with no mark (stored before D2, or after a failed write) is never guessed to be unchanged.
8. This holds for both questions: the file noticed on focus (ADR 0057) and the file opened again (decision 3).

### The save on the way out (EL-07)

9. **On `pagehide` and `beforeunload`, a save that is waiting is written at once.** `saveToStorage` writes `localStorage` before it first waits, and `localStorage` is synchronous, so the words are kept though the page ends in the same turn. With no save waiting nothing is written. Both events are listened to because neither is sent everywhere (a closed window sends `beforeunload`; an iPad app put away sends `pagehide`); the second finds nothing waiting. The typing pause's own `pagehide` (ADR 0049) stays.
10. **Main does not wait for the page** (EL-07 B was not chosen): no close handler, nothing new on the bridge. The copy in IndexedDB is written after the first wait and may not land; `localStorage` is the copy the page reads first.
11. This is the page's change, so it holds in the browser and on the iPad too.

### The title's width (EL-08)

12. **Where the toolbar is the title bar, the title box is as wide as its words** (`field-sizing: content`, between its 72 px minimum and 560 px maximum), under `html.wo-titlebar-overlay` and `html.wo-frameless` only. The bar beside it is then the bar itself, which drags the window and maximises on a double-click. Elsewhere (a framed window, the browser) the title keeps the room the toolbar leaves: nothing drags there, and a wide box is easier to click.
13. At 1280 px the toolbar's controls fill the bar whatever the title's width; the room appears in wider windows and with shorter titles. No drag gutter was added (EL-08 B was not chosen). *(Amended 27 December 2026, below.)*

### Esc in full screen (EL-09; amends ADR 0003's account of main)

14. **Esc is the page's to decide.** Main no longer leaves full screen on an Esc key-down (`leavesFullScreen` is gone from `window-options.js` and `watchWindowKeys`). The page (`src/desktop-ui.js`) watches each Esc from before its handlers run until they have: if an element was put in or taken out, a `class`, `hidden`, `open`, `style` or `aria-expanded` changed, the focus moved, or a dialog (the drawing place and the Board among them) is still open, Esc was used and the window stays. Otherwise the page asks main to leave.
15. **The page asks with `windowAction('leaveFullScreen')`**, a new action on the channel the page already has: main leaves full screen if the window is in it and does nothing otherwise. `toggleFullScreen` was not used, because an unused Esc in a window not in full screen would then enter it. The page can already toggle full screen, so main is asked for nothing new.
16. **What Esc did is seen, not listed.** The page has a dozen handlers for Esc across its places; a list of "things that can be open" would go stale with the next place. Leaving focus mode, ending the tour and putting a selection's toolbar away all count as uses: the next Esc leaves full screen.

### The window is shown when it is ready (EL-19)

17. **The window is made with `show: false`** (`window-options.js`) **and shown on `ready-to-show`** (`main.js`). A remembered maximised window is maximised there too, because maximising shows a window. EL-19 B (the last theme's colour in `window-prefs.json`) was not chosen: nothing is stored.

## Consequences

- ADR 0057's consequence "Load when the draft had no changes of its own leaves two drafts of the same file" no longer holds: there is one.
- Two drafts of one file can still come about: Load beside a draft with changes of its own (by the writer's choice), a deleted draft restored, drafts made before this slice. Each still saves to the file; the status says which is behind.
- Open Recent on a file whose draft is in the library goes to that draft, where it used to add one.
- A window that never becomes ready to show would never be shown. Electron sends `ready-to-show` once the page has first painted, hidden or not (`paintWhenInitiallyHidden`), and the journeys wait for it at every launch.
- When the frameless setting rebuilds the window, the old one closes at once and the new one appears when it has drawn: a moment with no window, where there used to be a navy one. *(Amended 27 December 2026, below.)*
- An Esc pressed in the same instant as an unrelated change to the page (a toast leaving) is taken as used; the next one leaves.
- Words typed in the last 180 ms are kept in `localStorage`; a draft too large for it (the recovery copy in IndexedDB) may still lose them.

## Amendment, 27 December 2026: a strip to drag by, the frameless window's own buttons, and no gap when the frame is switched

**Status: decided by the owner, 27 December 2026 (stream #259, slice K2: fq-05 B, fq-06 B, fq-07 B and fq-25 A of `docs/reviews/2026-12-27-last-questions/answers.md`); the detail below decided by Claude and easy to undo.**

18. **120 px beside the window's buttons are always bare** (fq-06), wherever the toolbar is the title bar: beside the page's own buttons with the frame hidden, and beside Windows' in Windows' look. The strip and the buttons are the bar's right border (`src/styles/window-bar.css`), so what the bar holds is cut off before them where it scrolls. In focus mode the strip is there too, and "Leave focus", which stood under Windows' own buttons, is clear of them; so is an open panel's Close.
19. **What gives way for the strip is what is least missed; the view switch stays.** The switch is the one move into Review (ADR 0068), so it is in the bar as far down as elsewhere: to 1280 px, here 1260, which is the page of a 1280 px window less Windows' own borders, at every text size and in every theme. Under 1620 px the Library's button is its icon and the controls on the right stand closer. Under 1460 px the count of words and Source are in More, and Sources is Overflow's tab, as on an iPad. Under 1260 px the view switch, Tools, File, Settings and Publish are in More (elsewhere the switch under 1280 px and the rest under 1100 px); the count of words is back until 960 px, where it goes into More too. *(The slice's first form put the view switch in More under 1620 px; changed on the orchestrator's review before it merged.)*
20. **Minimise, maximise and close are 46 px wide and as tall as the bar** (32 px in focus mode, 44 by touch), at the window's corner, drawn as pictures and named for a screen reader (EL-17). The second is "Restore" while the window is maximised, however it came to be: the page asks `getWindowState` when its size changes (`src/window-controls-ui.js`). Settings says under the switch that Alt brings the menu.
21. **When the frame is hidden or shown, the old window closes once the new one is on screen** (fq-07). `createWindow`'s `ready-to-show` handler shows the new window, then closes every other one. A window that a newer one has overtaken meanwhile is never shown, so switching back and forth ends in the last choice. If the writer closes the old window before the new one shows, the new one closes too. For that moment two pages hold the same drafts, which ADR 0081 already makes safe: words typed in the old window until it goes are stored as it closes, and the new one follows them.
22. **fq-05 was already so**: decision 6 above is the owner's answer B, held by `tests/file-ui.e2e.test.js` and the EL-05 journey, its Undo included.
