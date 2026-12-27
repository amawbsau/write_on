# Write_On: the last open questions, and the owner's answers (27 December 2026)

The owner answered all 44 on the decisions page. Each card below is as it was put, with the answer chosen. "Build it" cards are built by the closing slices of stream #259 (K1 to K6); the rest are closed.


## #282, #272, #259

### fq-01: Should a page published before its draft first synced be matched on your other devices?

A draft published before its first sync (before #282) is not recognised as published on another device. Publishing it again there is now refused, so no second page is made; Unpublish and publish again puts it right by hand. A fix would be a line in the tab or a change on the server. Recommended by the session that asked. ("If it matters.")

- A: Leave it (S). The by-hand fix stays the answer. No work.
- B: Offer "This is that page" (S). The Publish tab offers to join the page to its draft on the other device.
- C: The server joins them (M). The server re-keys the page when the draft first syncs. A design slice.

**Answer:** A: Leave it (S). The by-hand fix stays the answer. No work.


## #334

### fq-02: Should a one-page printed piece go without a page number?

Every printed page now carries its number at the foot, a one-page piece included. Leaving the number off a single page needs script that counts pages at print time. Recommended by the session that asked.

- A: Number every page (S). As built. No work.
- B: No number on a one-page piece (S). A page count at print time, then the number is hidden when it is 1.

**Answer:** B: No number on a one-page piece (S). A page count at print time, then the number is hidden when it is 1.


## #368 (ADR 0088), #23

### fq-03: Should a deleted writer's @names stay reserved for good?

When an account is deleted, its @names, current and old, can never be claimed again, by anyone. So an old link leads to that writer or nowhere. Asked by the server-hardening-2 session. Doubtful whether it is still open: stream #23 records "the owner said yes, 26 Dec", and it is built this way. Recommended by the session that asked.

- A: Yes, for good (S). As built. A name claimed by mistake is freed only by you, by hand, on the server.
- B: Free them after a time (S). A deleted writer's names can be claimed again after, say, a year. The table would also need the date.

**Answer:** A: Yes, for good (S). As built. A name claimed by mistake is freed only by you, by hand, on the server.


## #175, #363, #272

### fq-04: Have the jobs only you can do on the server been done?

Sessions never deploy, so three jobs wait for you. Writers' subdomains are turned on by deploy/RUNBOOK.md step 14. After the first upgrade, step 10 ("Pictures kept once") is run once by hand and the backup monitor is set up. The session environment still allows chromium.googlesource.com, which can be removed. This card is a checklist, so nothing is recommended.

- A: All done (S). Nothing is left. Note below anything that went wrong.
- B: Not yet (S). They stay on the list. Note below which are done.

**Answer:** I need more detail (ask below) Note: Please add them to the artifact in an easy to follow set of steps that I can work through


## #274, #259

### fq-05: When a file changed on disk and your draft had no changes, should Load replace the draft?

If a file changes on disk, the desktop app offers Load or Keep mine. Load always opens the file as a second draft, so you end with two drafts of one file even when yours had no changes of its own. Doubtful: #259's fourth round says it closes the questions above it, but this one was not on that page. My recommendation; the session gave none.

- A: Keep: always a second draft (S). Nothing is ever replaced. No work.
- B: Replace in place when mine had no changes (S). One draft, with the file's words. A draft with changes of its own still gets a second draft.

**Answer:** B: Replace in place when mine had no changes (S). One draft, with the file's words. A draft with changes of its own still gets a second draft.


## #280

### fq-06: At the usual window width, should there be a bare strip to drag the window by?

With the frame hidden you drag the window by the bare part of the toolbar. You chose "the title only as wide as its words" (EL-08 A), but at the default 1280 px the controls fill the bar and only about 14 px is left bare; at 1600 px it is 325 px. My recommendation; the session gave none.

- A: Leave it (S). Drag room comes only on wider windows. No work.
- B: Add a reserved strip (S). About 120 px beside the window's buttons is always bare, at every width.

**Answer:** B: Add a reserved strip (S). About 120 px beside the window's buttons is always bare, at every width.

### fq-07: When the window frame is switched on or off, should the old window stay until the new one shows?

Changing "Hide window frame and menu bar" rebuilds the window. For a moment there is no window at all: the old one closes, then the new one appears when it is drawn. My recommendation; the session gave none.

- A: Leave it (S). A brief gap with no window. No work.
- B: Keep the old one until the new shows (S). No gap. A small change in the desktop app's main file, which is read line by line before merging.

**Answer:** B: Keep the old one until the new shows (S). No gap. A small change in the desktop app's main file, which is read line by line before merging.


## #272

### fq-08: Should a right-click on a misspelt word offer the dictionary's suggestions?

The desktop app underlines misspelt words from its shipped dictionaries. In the automated tests a right-click on such a word in the draft never reached the spellchecker, so no suggestions were offered; the page draws its own menu there. Nobody has looked further or tried it by hand. My recommendation; the session gave none.

- A: Look into it and fix it (M). Find out what the real app does, then put the suggestions in the page's own right-click menu if they are missing.
- B: Leave it (S). Spelling stays underline-only where the suggestions do not appear.

**Answer:** A: Look into it and fix it (M). Find out what the real app does, then put the suggestions in the page's own right-click menu if they are missing.


## #264

### fq-09: In a browser and on the iPad, should a draft opened from a file say plain "Saved"?

There a draft opened from report.md reads "Saved to report.md", though the app cannot write that file outside the desktop app. On the desktop you chose "say what is true" (EL-02 A); this place was out of that slice's scope. My recommendation; the session gave none.

- A: Say "Saved on this device" (S). The file's name is not claimed where the file is never written.
- B: Leave it (S). It keeps saying "Saved to report.md". No work.

**Answer:** A: Say "Saved on this device" (S). The file's name is not claimed where the file is never written.


## #351, #296, #378, #385, #387, #334, #182

### fq-10: Will you do one sitting of checks on a real iPhone and iPad?

Sessions cannot use a real device, and several things are marked untried: the new phone Library in iOS Safari, a drawing's dark look on an iPad, the home-screen app and Scriptable after the script change, dragging and cut-and-paste by touch, and page numbers when printing from Safari or Firefox. #182 lists this sitting as work to do. My recommendation; the session gave none.

- A: Yes, I'll try them (S). I write you a one-page list to tick; faults you note become slices.
- B: Leave them untried (S). They stay marked untried until someone reports a fault.

**Answer:** A: Yes, I'll try them (S). I write you a one-page list to tick; faults you note become slices.


## #302

### fq-11: Should takes be able to hold the marks } and || ?

Takes are stored as {one || >two}, so a take cannot hold "}" or "||". Such words are now set aside and never lost. An escape (\} and \|) would let takes hold anything, but it changes the stored format and older copies of the app would show the backslashes. Recommended by the session that asked.

- A: Not now (S). As built. Worth another look if writers of code or maths ask.
- B: Add the escape (M). A change to what is stored, with an ADR.

**Answer:** A: Not now (S). As built. Worth another look if writers of code or maths ask.


## #268, #273

### fq-12: Should the Board travel in the saved file?

The Board lays a draft's paragraphs out as cards. Its layout is kept in the app but not written to the .md file, and Source does not show it; the mock-up had it in the file after the Overflow. Writing it would change the file format. My recommendation; the session gave none.

- A: Keep it out of the file (S). As built. The .md file stays as other programs expect it.
- B: Write it to the file (M). One block after the Overflow, shown in Source. A change to the format, with an ADR.

**Answer:** Backlog: not now


## #273

### fq-13: On the Board, which number should a moved card show while the move waits?

A moved card reads "¶ 2 · moved from 4": the number it will have, then the one it has, as the mock-up drew. Until you apply the move, another card still shows "¶ 2" too. Recommended by the session that asked. (It follows the mock-up.)

- A: Keep "¶ 2 · moved from 4" (S). As built. No work.
- B: Its own number: "¶ 4 · moved" (S). No two cards share a number while a move waits.

**Answer:** A: Keep "¶ 2 · moved from 4" (S). As built. No work.


## #265, #268

### fq-14: Should the drawing canvas be restyled to look like Write_On?

Figures and the Board open in Excalidraw with its own toolbar, colours and hand-drawn lettering. The mock-up drew seven tools in Write_On's colours and the Caveat face. Restyling it that far is a slice of its own and must be redone when Excalidraw is upgraded. My recommendation; the session gave none.

- A: Keep Excalidraw's look (S). As built. No work.
- B: Restyle it (L). Write_On's colours, face and a shorter toolbar, as the mock-up drew.

**Answer:** Backlog: not now


## #263

### fq-15: Can you confirm Excalifont's licence, so drawings can use it?

Excalifont is Excalidraw's own hand-drawn face. It was left out because its file says "All rights reserved" and the page said to state SIL OFL 1.1 could not be reached. Drawings use Virgil, the earlier face, until then. Adding it is one line and about 85 KB. My recommendation; the session gave none.

- A: Keep Virgil (S). As built. No work.
- B: I confirm it is OFL: ship it (S). Say below where the licence is stated; it is recorded and the face is added.

**Answer:** B: I confirm it is OFL: ship it (S). Say below where the licence is stated; it is recorded and the face is added. Note: https://plus.excalidraw.com/excalifont


## #331

### fq-16: Should Midnight blue's menus grow at both text-size steps, like the other themes'?

In every other theme the menus and dialogs grow a step at 20 px of page text and another at 22 px. Midnight blue's grow once, at 22 px, because its drawing is pinned at its usual 20 px. Taking both would make its menus 14 px at its usual size, a pixel over the drawing. Recommended by the session that asked. (Taken as easy to undo.)

- A: Keep: one step, at 22 px (S). As built. Midnight blue matches its drawing at its usual size.
- B: Both steps (S). Its menus are a pixel larger at 20 and 21 px.

**Answer:** A: Keep: one step, at 22 px (S). As built. Midnight blue matches its drawing at its usual size.


## #303, #305, #293

### fq-17: Have you tried Readwise with your real account?

No test has called the real Readwise: every test uses a stand-in. Once deployed, connect in Settings › Connections, search, and add three cards. This card is a check, so nothing is recommended.

- A: Tried: it works (S). Note below what the line in Settings read.
- B: Tried: something is wrong (S). Note below what happened; it becomes a bug slice.
- C: Not yet (S). It stays on the list.

**Answer:** Backlog: not now


## #303 (ADR 0070)

### fq-18: Readwise's token can also write to your Readwise. Is that accepted?

Readwise has no read-only token. The server keeps yours encrypted and its code only reads, but a kept token could write if the code ever did. It follows from your yes to keeping the token on the server; it was asked so that it is known. Recommended by the session that asked.

- A: Accepted as recorded (S). ADR 0070 already says so. No work.
- B: Not accepted (M). Say below what you want instead, such as the token kept for the session only.

**Answer:** A: Accepted as recorded (S). ADR 0070 already says so. No work.


## #307

### fq-19: Should the page's Undo fully undo an edit to a source's details?

Editing a source's title, author or year adds an Undo step when the source has a reference. That step puts the reference back but not the source's own details. Undoing both would need one more stored member in the draft. Recommended by the session that asked.

- A: Keep as built (S). Undo restores the reference; you correct the source again by hand.
- B: Undo restores the source too (M). A change to what is stored.

**Answer:** B: Undo restores the source too (M). A change to what is stored.


## #333

### fq-20: On a second device, should a signed-in writer still be offered the tour?

The line "New here? Take the tour" is offered at up to three openings on each device until answered once. So a writer who signs in on a second device sees it there too. Clearing it when sign-in brings drafts would end that, but it guesses who is new. Recommended by the session that asked. (It was left undone.)

- A: Keep: offered on each device (S). As built. No work.
- B: Stop once sign-in brings drafts (S). A writer whose account already has drafts is not offered the tour again.

**Answer:** B: Stop once sign-in brings drafts (S). A writer whose account already has drafts is not offered the tour again.


## #351, #259

### fq-21: On a phone, should Recently deleted rows be as short as the others?

Rows in Drafts and Finished are now two lines with their actions behind "…". Recently deleted rows are still about 90 px: text, then Restore and Delete on a line of their own. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.

### fq-22: Should the Library's search stop making the iPhone zoom in?

The Library's search box is 13 to 15 px, and iOS zooms the page when a field under 16 px takes the focus. At 16 px the one-line head needs about 8 px more room at the narrowest width. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.

### fq-23: In Midnight blue on a phone, should "Library" have room before the search?

In the one-line head the script title "Library" sits tight against the search box in Midnight blue. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #287, #259

### fq-24: On a phone, should typing put the folded Lab card away? (OQ-21)

Choosing a finding folds the Lab to one card above the bar; it stays while you type. You sent this to the backlog on 25 December. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** B: Drop it (S). It leaves the lists and is not raised again.


## #259, full review

### fq-25: Should the frameless window's own buttons be larger and properly named? (EL-17)

With the frame hidden, minimise, maximise and close are 24 by 22 px (Windows' are 46 by 32) and a screen reader hears their glyphs, not their names. The setting does not say Alt brings the menu. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #259, #270, full review

### fq-26: Should the Account tab show what the account holds, with "Sync now"? (HE-06)

Today the tab says only "Signed in as …, synced at 12:05". The idea: list what is kept there and let the writer sync when they choose. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (M). It becomes a small slice.


## #259, full review

### fq-27: In a browser, should Save write back to the same file? (EN-02)

Outside the desktop app, saving downloads a new copy each time. Chromium browsers can write back to a file the writer has opened; Safari and Firefox cannot. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (M). It becomes a small slice.

### fq-28: Should Write_On open Word documents, and save a PDF offline? (EN-03)

Today it opens Markdown and text, and a PDF comes from Print or the hosted server. Both would likely need a library shipped in the app. My recommendation; the session gave none.

- A: Build it (L). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** B: Drop it (S). It leaves the lists and is not raised again.

### fq-29: Should a reviewer's CriticMarkup be read back in? (EN-05)

Write_On can export a draft with its changes as CriticMarkup. A file a reviewer marked up that way cannot be opened as suggestions. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (M). It becomes a small slice.

### fq-30: Should there be notes by hand on the page, with Apple Pencil? (DR-04)

A mock-up drew handwritten notes over the page on an iPad. Nothing is built. My recommendation; the session gave none.

- A: Build it (L). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** B: Drop it (S). It leaves the lists and is not raised again.


## #273, #259

### fq-31: Should the keyboard stay inside the Board and the drawing place?

Both cover the page, but Shift+Tab from the title moves the focus to the page hidden behind. A keyboard or screen-reader user can get lost there. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #273

### fq-32: Should the Board's three smaller faults be fixed?

"To column…" moves a card at each arrow press, so it passes through columns between. A new card can land under another when a column is stacked again. A move not yet applied can be lost by an unrelated change to the draft. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (M). It becomes a small slice.


## #283, #287

### fq-33: Should a take's count stop being read out inside its heading?

A heading with a take is named "The quay2/2 by the sea" to a screen reader, because the "2/2" badge sits in the text. Two sessions found it is not a one-line fix. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (M). It becomes a small slice.


## #287, #283

### fq-34: After closing a takes list or the Library, should focus go back to the caret?

After Esc, Cancel or Keep in the takes list the focus is on nothing, so the next key does nothing until you click. One general rule would fix the three places found. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #288, #334

### fq-35: Should Print from Source print what you just typed there?

Printing while in Source prints the page as it was when Source was opened, without the words typed since. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #271

### fq-36: Should citations get their extras?

Left from the citations slice: suggest keys as you type "@"; a box for a prefix such as "see"; save the .bib file on its own; Insert › Citation in the phone's More menu; year letters by APA's rule. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). Citations stay as built until a writer asks for one of these.

**Answer:** B: Drop it (S). Citations stay as built until a writer asks for one of these.


## #340

### fq-37: On a finished page, should the Lab, Overflow and Board be greyed, not just refused?

A finished page is read-only. From the palette those three still open, and their buttons that change the text are refused only when pressed. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #324

### fq-38: Should Share stop saying "Shared" when the file was only downloaded?

In a browser with no share sheet for files, File › Share downloads the file and then says "Shared <name>". After a failed share it says "Downloaded" and then "Shared". My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #294

### fq-39: Should "Write another take" keep the paragraph's other takes and ghosted words?

On the Sentence tab it rebuilt the paragraph from the words showing, dropping a take on another word and any ghosted words, with no Undo step. Found on 25 December; I could not confirm whether a later takes fix covered it, so building starts with a check. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #188

### fq-40: Should three small formatting gaps be closed?

In a table cell a format goes on but not off again. Bold and italic do nothing on paragraphs chosen by dragging over them. In Source, a format across several paragraphs can leave marks showing. No words are lost by any of them. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (M). It becomes a small slice.


## #278

### fq-41: Should two small hosted faults be fixed?

An invitation link pasted into a tab that already shows the app is not read until a reload. A disabled button looks no different from a live one outside the Account tab. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #282, #270

### fq-42: Should the Publish tab's three small extras be built?

With subdomains on, the address shown before an @name is claimed is one that redirects, not the subdomain. The preview does not show the address. A writer's index page has no link-preview tags. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). The tab stays as built.

**Answer:** A: Build it (S). It becomes a small slice.


## #284, #274

### fq-43: Should Settings' Shortcuts list show the desktop-only keys, and File list recent files?

Ctrl+N, Ctrl+P, Ctrl+comma and the zoom keys are in the menu bar but not in Settings › Shortcuts. The page's own File menu cannot list recent files; only the desktop menu bar does. My recommendation; the session gave none.

- A: Build it (S). It becomes a small slice.
- B: Drop it (S). It leaves the lists and is not raised again.

**Answer:** A: Build it (S). It becomes a small slice.


## #315, #319

### fq-44: Should the check-in link and the cream theme get their small extras?

Not yet seen in the cream theme: the tour's card, the weekly recap, the starter cards, a finished sprint's line. "Copy link" is not in the File menu or on a row by mouse. The sprint line's × and Start are 36 px by mouse. A link to a draft not yet on this browser opens nothing. My recommendation; the session gave none.

- A: Build it (M). It becomes a small slice.
- B: Drop it (S). The stream stays complete as it is.

**Answer:** A: Build it (M). It becomes a small slice.
