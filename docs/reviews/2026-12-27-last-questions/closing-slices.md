# The closing slices of stream #259 (27 December 2026): the brief

You are a slice session for Write_On. Follow CLAUDE.md and docs/WORKFLOW.md exactly: one slice, one draft pull request, test-first, `npm run prove`, the Handover, then hand on by sending "<slice> ready: <url>" to the orchestrating session, whose id is `session_014JRcwocqqM98cQSdRJe2c3`.

Read stream issue #259 first (`gh api repos/amawbsau/write_on/issues/259 --jq .body`): "The clash rule for this stream" and "Owner decisions, fifth round (27 Dec)". The owner answered 44 last questions; the cards, their context and the option chosen are in `answers.md` beside this file. The answers are decided: do not ask again. Each card names the pull request where the thing was first seen: read that pull request's Handover for the detail (`gh api repos/amawbsau/write_on/pulls/N --jq .body`). Commit this folder in your pull request; if a sister slice landed it first, keep main's copy.

## Rules for every slice

- **Check each card against main first, with a failing test.** The list was made from issue and pull-request text and other streams have landed since (#344 to #393). If a card is already done on main, say so in the pull request with the test that holds it and build nothing for it.
- **Size:** up to about 1,200 changed lines outside tests in this stream (owner, 23 Dec). If the whole will not fit, land the cards that are done and working and write the rest into "Next slice" precisely. Every card ends built with a journey, shown already done, or named as left with why.
- **Clash rule:** the app-split stream (#188) is moving code out of `src/app.js` into parts (`src/<place>-ui.js`); #392 (`src/paragraph-menu-ui.js`, `src/caret-ui.js`) and #393 (`src/selection-ui.js`; takes, sweeps and ghosts) are open, and its next part moves `wireEditableEvents` out of `src/app.js` into `src/editing-ui.js`. **Make no edit inside `wireEditableEvents`**: if a card needs one, stop that card and tell the orchestrator which lines. List the open pull requests before writing code. Work in the parts' own files; in `src/app.js` wiring only, listed in the pull request. Sister slices run beside you (K1 to K6 below): keep to your cards' files. Merge main before proving; rebuild `write_on.html` rather than merging it.
- **The page runs only its own script, by hash (ADR 0084):** no inline event handlers, no second inline script.
- **The repository is public:** anything touching security goes to the orchestrator by message, not into an issue or pull request.
- A change to what is stored or sent, or to `electron/main.js`, `electron/preload.js` or `electron/navigation.js`, makes the pull request `slice:design`: say exactly what changed. Use only the ADR numbers given to your slice; otherwise amend the ADR that holds the matter.
- Where you change behaviour on purpose, change the pins in `tests/*-stored.e2e.test.js` only for the acts you mean to, and say which. After any change in `src/format-marks.js`, run `tests/format-rule.e2e.test.js` on fresh seeds (`RULE_FROM`, `RULE_SEEDS`).
- All seven themes, the text-size step (`--wo-chrome-step`, `tests/text-size.test.js`), corners as tokens (`tests/radii.test.js`), 44 px by touch. Never loosen a test's bound to pass: fix the layout. GitHub's runner draws text a few px wider than your machine: leave real room. No words of the writer's may be lost by any change.
- GitHub's Checks run as jobs `checks`, `journeys` (and `windows`, `deploy` where they apply). Say plainly in the Handover what was not tried on a real device, browser or Windows.

## K1: the phone's Library and the check-in's last things

fq-21 (on a phone, Recently deleted rows as short as the others: Restore and Delete now behind the row's "…"; `deletedRow` in `src/drafts-ui.js`, `src/styles/library-phone.css`; from L1 #351) · fq-22 (the Library's search at 16 px by touch so iOS does not zoom; find the head the room at 360 px with the largest text) · fq-23 (in Midnight blue on a phone, room between the script "Library" and the search: a smaller title there is the easy way; picture `docs/reviews/2026-12-26-phone-library/built-midnight-384.png`) · fq-20 answer B (a writer whose sign-in brings drafts is not offered the tour again on that device; from T6 #333, `startOwed`, ADR 0072 to amend) · fq-44 (from #315 and #319: the tour's card, the weekly recap, the starter cards and a finished sprint's line looked at and put right in the cream themes; "Copy link" in the File menu and on a row by mouse; the sprint line's × and Start 44 px by touch; a link to a draft not yet on this browser says so plainly instead of opening nothing).

Keep `tests/phone-library.journey.test.js`'s floor of eight rows and its 8 px of room. Put pictures of the phone's Library as built (Midnight blue, 384 × 685: Drafts, Recently deleted) in this folder as `built-k1-*.png`.

## K2: the desktop app

fq-05 answer B (a file changed on disk and Load chosen: when my draft had no changes of its own it is replaced in place, undoable; a draft with changes still gets a second draft; from D4 #274) · fq-06 answer B (about 120 px beside the frameless window's buttons is always bare so the window can be dragged, at every width; D5 #280) · fq-07 answer B (when the window frame is switched on or off, the old window stays until the new one shows: `electron/main.js`, a protected file, the smallest change, described line by line; #280) · fq-08 answer A (find what a right-click on a misspelt word does in the real app; if the dictionary's suggestions are missing from the page's own right-click menu, put them there, fetching nothing: ADR 0051; D3 #272) · fq-25 (EL-17: the frameless window's minimise, maximise and close larger and properly named for a screen reader, with their states) · fq-43 (Settings' Shortcuts list shows the desktop-only keys in the desktop app; the File menu lists the recent files: D6 #284, D4 #274, ADR 0060).

`slice:design`. ADR 0087's settings stay (permissions, requests, calls from the page, fuses); `contextIsolation` on, `nodeIntegration` off. Leave `package.json`'s version alone. ADR 0091 is yours if a new one is needed. Electron journeys for each card.

## K3: publishing, the hosted app and print

- **The publish tab says when a drawing went out as the plain PNG** (the owner's yes of 27 Dec; Q6 #343, ADR 0077): a line, not an error.
- fq-42 (#282, #270: with writers' subdomains on, the address shown before an @name is claimed is the subdomain, not one that redirects; the preview shows the address; a writer's index page carries link-preview tags: `server/`, ADRs 0029 and 0054).
- fq-41 (H4 #278: an invitation link pasted into a tab that already shows the app is read without a reload; a disabled button looks disabled everywhere, in every theme).
- fq-26 (HE-06: the Account tab shows what the account holds: drafts, pages, stored keys by name only, when last synced, with "Sync now"; nothing new stored or sent beyond what sync already does, or say what).
- fq-38 (#324: Share says what happened; never "Shared" when the file was only downloaded).
- fq-09 answer A (D2 #264: in a browser and on the iPad a draft opened from a file says "Saved on this device", never "Saved to report.md". Keep the status's words in one function: K5 will make "Saved to …" true where a browser can write the file).
- fq-02 answer B (Q3 #334, ADR 0076: no page number on a one-page printed piece).
- fq-35 (F5 #288: Print from Source prints what was just typed there).

Server routes keep the limits of ADRs 0083, 0085 and 0088. Credentials are never shown, logged or put in fixtures. Rebuild after changing `server/lib/page-shell.js`.

## K4: the page (takes, focus, formats, the Board)

fq-33 (a take's count "2/2" is not read out inside its heading by a screen reader; P5 #283, F2 #287) · fq-34 (after closing a takes list or the Library, focus goes back to the caret where it was) · fq-37 (on a finished page the Lab's, Overflow's and the Board's actions are greyed and say why, not only refused when pressed; Q1 #340, `finishUi.locked()`/`guard()`) · fq-39 ("Write another take" keeps the paragraph's other takes and its ghosted words; #294; a later takes fix may cover it: prove it on main first) · fq-40 (noted in #188: in a table cell a format goes on but not off again; bold and italic do nothing on paragraphs chosen by dragging over them; in Source a format across several paragraphs can leave marks showing) · fq-31 (G4 #273: the keyboard stays inside the Board and the drawing place while they are open; Esc closes) · fq-32 (#273: "To column…" moves a card once, when the choice is made; a new card does not land under another when a column is stacked again; a move not yet applied is not lost by an unrelated change to the draft) · fq-19 answer B (C1b #307: the page's Undo restores a source's details too; a change to what Undo holds: `slice:design`, ADR 0069 to amend).

You meet the app-split most: formatting is in `src/format-ui.js`, selection in `src/selection-ui.js`, undo in `src/undo-ui.js`. If #392 or #393 changes a function your fix needs, do that card last on top of main once it has merged; never stack on their branches. ADR 0090 is yours if a new one is needed.

## K5: Save back to the same file in a browser, and CriticMarkup read in

`slice:design`. The findings are in the first review (`docs/reviews/`, search EN-02 and EN-05) and #259's first table.

- **fq-27 (EN-02).** Where the browser offers the File System Access API (Chromium on a desktop), a draft opened from a file with the picker keeps its handle for the session and Ctrl+S writes the working .md back to it, as the desktop app does (D2 #264 for how the app tells the truth about the file; ADR 0057). A refusal or a failed write is said in plain words (role=alert); nothing is claimed that did not happen. Where the API is absent nothing changes: Save downloads and the status says "Saved on this device" (K3 is changing those words under fq-09: merge main when K3 lands). Record in **ADR 0078**: the handle lasts the session only (nothing new stored); a file changed on disk meanwhile is never overwritten silently (compare and ask, as the desktop's disk check does); the page still loads and sends nothing. Logic in a Node-tested module; the browser API at the edge.
- **fq-29 (EN-05).** A .md that comes back with CriticMarkup (`{++added++}`, `{--deleted--}`, `{~~old~>new~~}`, `{>>comment<<}`, `{==highlight==}`) is opened or pasted as a draft whose changes can be seen and taken or refused one by one or all at once. Read first how Write_On writes and reads its own marks (takes `{a||b}`, ghosts, notes: `src/core.js`, `src/md-import.js`, `src/notes.js`, `src/md-formats.js`) and map the reviewer's marks onto what the app already has, so no new kind of thing is stored if that can be avoided; the writer's words are never lost by reading a file in. Record the mapping in **ADR 0079**. A pure parser module, gated, with round-trip tests, then the journey.

The two cards are independent: if both will not fit one proved pull request, land the one that is whole and write the other into "Next slice". ADR 0092 is yours if a third is needed.

## K6: Excalifont in drawings, if its licence allows

fq-15. G1 (#263, ADR 0044) left Excalidraw's own hand-drawn face, Excalifont, out of the drawing bundle because its file says "All rights reserved" and the page said to state SIL OFL 1.1 could not be reached; drawings use Virgil. The owner answers "I confirm it is OFL: ship it" and points to https://plus.excalidraw.com/excalifont. CLAUDE.md's rule stands: add only fonts whose licence allows it.

1. **Read the licence yourself before adding anything:** the page the owner names, and the licence text shipped with the font in the pinned `@excalidraw/excalidraw` package in `node_modules` (and its repository's fonts folder). If the page cannot be fetched from your container, use what the package and the public repository say; do not ask for wider network access yourself.
2. **If the text you can read says SIL OFL 1.1** (or another licence that allows shipping it embedded): add the face to the bundle (`drawing-src/`, `scripts/build-drawing.js`, `npm run build:drawing`; never edit `drawing/` by hand); record the licence as the other fonts' are and amend ADR 0044 with where it is stated and the date read; a drawing already made in Virgil looks as it did (say how that is held); the bundle still fetches nothing; its size; the published page's SVG allowlist and PNG fallback (`server/lib/page-drawings.js`, ADR 0077); dark and light; the Electron and package suites.
3. **If you cannot find a text that allows it:** add nothing. Ask the owner as CLAUDE.md says (a comment on your draft pull request in the form in docs/WORKFLOW.md, label `needs-owner`), saying exactly what you read and where, tell the orchestrator in one line, and end your turn. The owner's word is a pointer to where to read, not a licence text to record.

`slice:design`. You touch `drawing-src/`, `drawing/`, `scripts/build-drawing.js`, the fonts' licence record, ADR 0044 and tests only.
