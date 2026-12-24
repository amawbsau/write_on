# The end of a piece: when it was finished and where it went, in the draft's meta; and the tab Publish… opens on

**Status: accepted, 24 December 2026.** The owner's decisions "FW-13: A", "FW-14: A" and "FW-15: A" on the decisions page of the focused writing review of 24 December 2026 (`docs/reviews/2026-12-24-focused-writing.md`) are recorded in stream #259. Slice F1 brings them. What is stored, under which names, and the order of the rules for the tab were left to the slice; they are decided here.

## Context

"Publish…" is the one accent-coloured control in the bar, so it is where a writer who is done goes. It opened on a form for a Ghost blog's Admin API key; copying the text or saving a file was in another menu (FW-13). Its LinkedIn tab led with a developer-app set-up and kept the post below the fold (FW-14). After an export the app said one line for 2.4 seconds; ending the piece was an unlabelled ✓ in the Library, and a finished draft's page said one grey word while the bar still counted the Lab's findings (FW-15).

A draft is on Drafts, Finished or Recently deleted by two fields of its meta, `meta.finished` and `meta.deletedAt` ([ADR 0012](0012-finished-and-deleted-drafts-in-their-meta.md)). A draft is stored whole in `writeon_docs_v1`; the hosted app's sync sends its title, its working Markdown and its `meta`, less `LOCAL_ONLY` (`src/sync.js`), and the server keeps `meta` as it is given and refuses any field beside `id`, `base`, `title`, `text` and `meta` ([ADR 0006](0006-a-hosted-multi-user-write-on.md)). `meta.fileMark`, `meta.pageMark`, `meta.deletedCards` and `meta.board` already travel this way.

Slice H5 (the same day, [ADR 0061](0061-a-new-pages-address-shown-and-chosen-and-a-page-where-there-is-none.md), HO-12) made Publish… open on the Write_On page tab where the open draft has a page, or a signed-in writer has an @name and no blog. FW-13 puts a new tab first and asks the dialog to reopen on the tab last used; the two have to be put in one order.

## Decisions

### What a draft keeps

1. **Two more fields of the draft's meta**, owned by `src/finish.js` (gated), beside `meta.finished`:
   - `meta.finishedAt`: when the draft was marked as finished, in ms since 1970. Set by every way of marking (the message's "Mark as finished" and the Library's ✓), removed by "Move back to Drafts". Absent on Drafts.
   - `meta.wayOut`: the kind of the last save, copy or publish of the draft, one short word: `docx`, `clean-md`, `html`, `tex`, `tex-tufte-book`, `tex-tufte-handout`, `critic-md`, `pdf` (each with `share-` before it when it went to the share sheet), `copy-text`, `clean-md-copy`, `linkedin-copy`, `linkedin`, `ghost`, `page`. Written when the draft goes out, whether or not it is then finished, so that a piece ended later from the Library still says where it last went; kept when the draft is moved back. Only a change is stored: the same way out again writes nothing.
   No new storage key, no change to the working `.md`: neither field is in a saved file, a backup, Source or an export.
2. **A draft finished before this has no date and is not given one.** Its page says "✓ Finished · 342 words": the length is counted, not stored. A way out it has no record of is not said. A `wayOut` this copy of the app does not know (a later version's) is kept and not said.
3. **They travel as meta.** Neither is in `LOCAL_ONLY`, so a signed-in sync sends them with the draft and another device shows the same line. The server needs no change. A draft marked on one device and moved back on another follows the draft's own rule (the later save wins; changed in both places, it is kept twice).
4. **Kept through Source.** `finish.js` exports `metaFields` and is listed in `META_FIELDS` ([ADR 0035](0035-a-drafts-meta-fields-kept-by-one-list.md)). A channel copy starts with neither.
5. **The word count and the date's words are made when the line is drawn**: the count from the draft as it is (a finished draft can still be edited), the date in the writer's own time, with the app's month names (`src/days.js`).

### Ending a piece

6. **After a save, a copy or a publish the message stays until it is answered.** It says what went out and how long it is ("Saved the-case-for-the-slow-walk.docx · 342 words"), with "Mark as finished" beside "Keep writing"; for a draft already finished, "Close" alone. One at a time: the next way out replaces it. It is never finished by itself. The ways out that say it: every file export (File, the desktop menus, the share sheet, the hosted PDF), Copy the text, Copy as Markdown, Copy & open LinkedIn composer, a LinkedIn post, a Ghost post that is published, a Write_On page published. Not: saving the working `.md`, "Back up all drafts", a Ghost post saved as a draft, a save dialog or share that was cancelled.
7. **While Publish… is open the message waits.** A post or a publish leaves the dialog open with its own line of what was sent (and the short toast it always had); the page behind it is inert, the toasts' box with it. The message is said when the dialog closes, so nothing outside a dialog asks to be answered, and nothing lies over the dialog's buttons. A copy or a file from the first tab closes the dialog itself, so its message is said at once.
8. **A finished draft's page** says "✓ Finished 24 December 2026 · 342 words · saved as Word" with Copy (the text, plain), Save a file… (Publish…, on its first tab) and Move back to Drafts. The Lab, Overflow and the view switch step aside by one class on the page's root, `wo-finished-page`, which `src/styles/finish.css` reads: nothing in the bar is moved or rebuilt, so the Page lane's work on the bar (P6) is not in its way. The page shows as Write does while the draft is finished (`currentViewMode` answers `write`); the writer's own view is not changed and is back when they leave or move the draft back. The draft is still a draft: it can be edited, found in, exported and deleted, and Source stays in the bar.

### The Publish dialog

9. **"Copy or save a file" is the first tab** (`pubTabFile`): Copy the text, Copy as Markdown, Word, Markdown, HTML, and "More formats…" (LaTeX, the two Tufte layouts, CriticMarkup), each with a line saying what it is for. Each is File's own export or copy (`exportDraft`, one road out); File keeps them all. Choosing one closes the dialog. The line of what is still open sits at the foot of this tab as of the others; the exports from here do not ask again in a second dialog.
10. **The tab Publish… opens on** is the first of these that applies:
    1. **the way out asked for by name**: "Post to LinkedIn" in the palette, Save a file… on a finished page (the Write_On page only where it can publish);
    2. **where this draft is published** (HO-12, ADR 0061): the Write_On page tab when the open draft has a page, or a signed-in writer has an @name and no blog;
    3. **the tab last used**, while it can still be shown;
    4. **"Copy or save a file"**, for a writer who has used none.
    Rule 2 comes before rule 3 because a draft's own page is a fact about this draft, and the tab last used a habit across all of them: unpublishing or publishing again is what a writer most often opens Publish… for on a published draft. The list of the writer's pages may arrive after the dialog opens; the tab follows it once, as before, unless the writer has chosen a tab or is in Ghost's form.
11. **The tab last used is `publishTab` in the settings record** (`writeon_settings_v1`; `''` until one is chosen), with the other things this device remembers. It is kept when the writer presses a tab, not when a command opens the dialog on one. It is not synced.
12. **LinkedIn: the post first.** "Your post" (the line that no set-up is needed, visibility, image, count, text) leads the tab; the developer set-up and the saved mentions are folded under "Post straight from Write_On (needs a LinkedIn developer app; set up once)", closed each time the dialog opens. "Copy & open LinkedIn composer" is the accent button. "Post directly" says "(set up first)" until there is a token, and pressed without one it opens the set-up with the keyboard in its first field and sends nothing. The Ghost admin key and the LinkedIn secret and token stay session-only: nothing about how they are kept changes.

## Consequences

- Undoing the stored fields is easy: nothing else reads them, and dropping them loses only a date and a word.
- Every way out of a draft that differs from its last writes the draft once more, and signed in, syncs it: one more version on the server for a change of `wayOut`.
- An older copy of the app on another device shows "Finished" alone and keeps both fields when it saves, except through Source there, which drops them as it would any field it does not know.
- The message does not go by itself: a writer who ignores it sees it until the next way out, or until they press one of its buttons. It takes no focus when it appears, so it does not interrupt typing.
- A writer in Review who opens a finished draft sees it as Write shows it, and has no switch there to change that; moving it back to Drafts brings the switch and their view back. The Lab and Overflow can still be opened from the palette and by their shortcuts on a finished page.
- The Ghost tab is now the second tab. The command `publish.ghost` is the desktop menu's "Publish…" and Ctrl+Shift+B ([ADR 0060](0060-one-menu-bar-from-the-command-registry.md)), so it opens the dialog as the button does, by these rules; the palette still words it "Publish to your blog".
- Tested by `tests/finish.test.js` (the rules and the words), `tests/finish.e2e.test.js` (the message after each way out, the finished page, an older finished draft, Find and the Library), `tests/december-f1.e2e.test.js` (the first tab, the order of the tab rules against the stand-in server, the synced meta, LinkedIn) and `tests/december-f1.journey.test.js` (Chromium at 1440 and 390 px: focus, layout, a reload).
