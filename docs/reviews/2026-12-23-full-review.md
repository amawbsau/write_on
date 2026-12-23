# Full review of Write_On (23 December 2026)

A usability and accessibility review of all four shapes of Write_On at commit `6660c5b`: the offline page at desktop, tablet and phone widths, the hosted app, and the Electron desktop app. It also proposes how a drawing canvas (Excalidraw or tldraw) could be added, with mock-ups, and lists other enhancements. It finds and proposes; it fixes nothing. The owner decides on the decisions page: https://claude.ai/artifact/S7QpFVQ6BCkqYRhnJcvRig (private to the owner).

It does not repeat the earlier slice reviews in this folder (the top bar, the More sheet, Show me, the Lab panel, Midnight blue, the publish pages), whose subjects were looked at again only where a task crossed them.

## How it was reviewed

- **The method** is MUAM's usability-review skill (`amawbsau/muam`, `.claude/skills/usability-review`): its fixed standards, severities, option sizes, one screenshot for every finding and the decisions page. The measuring scripts and the principles are from `amawbsau/design-review` (review-screen, review-flow, review-copy, review-scope and audit): `audit-page.mjs` on the page in all five themes at desktop and phone widths, `audit-keyboard.mjs`, and `lint-source.mjs` on `src/`.
- **The app** was the committed `write_on.html` served locally in Chromium (Playwright), the server in `server/` started as the journeys start it, and Electron from source under xvfb.
- **Whole tasks**, as someone who knows writing but not this app: start a new piece and name it; write and try alternatives (takes), keep one; set a passage aside and bring it back; check the draft in the Lab; publish to a blog; delete a draft and get it back; write a long piece (17,200 words); on the desktop, open a file, edit, save, quit and come back; on the hosted app, arrive, sign up, write on two devices, publish a page and read it.
- **Widths and inputs:** 1440, 1280, 1024, 768, 390 and 320 px; mouse, keyboard alone, and touch emulation; 200 % zoom; all five themes.
- **Standards:** Nielsen's ten heuristics, WCAG 2.2 AA, ISO 9241-110:2020 and the GOV.UK patterns, cited per finding. Severity: P1 blocks a task; P2 a new user is likely to fail, give up or read a wrong result; P3 slows or confuses; P4 polish. Sizes: S under a day, M a slice, L more than a slice.
- **One addition to the scale, for this review:** `E`, an enhancement to consider, not a fault. The drawing proposals and the other ideas carry it so they are not mistaken for faults.
- **Not tested:** screen readers and real touch devices (semantics were read from the accessibility tree); a real iPad, a real Windows machine and macOS; the packaged `.exe`; AI providers, Ghost and LinkedIn with real accounts (no keys); printing. The mouse-on-a-touch-device fault (ED-17) was seen in emulation only.

## Summary

| P1 | P2 | P3 | P4 | Enhancements |
|---:|---:|---:|---:|---:|
| 1 | 9 | 35 | 7 | 22 |

Waiting for the owner (an option changes what is stored or sent, adds a shipped dependency or touches a protected file): EL-02, EL-04, HO-01, HO-03, EL-06, EL-12, EL-14, EL-15, EL-17, EL-18, HO-05, HO-08, HO-09, HO-15, DR-01, DR-03, DR-05, EN-04, EE-01, EE-02, EE-03, EE-04, HE-02, HE-04.

**What is already good,** so that it is not undone: no sideways scroll at any width from 320 px; no contrast failure in any of the five themes; a skip link; a visible focus ring on every control; menus that open, arrow and close from the keyboard and give focus back; a Settings dialog that holds focus and returns it; Undo and 30 days' grace on a deleted draft; empty states that say what goes there; reduced motion honoured everywhere; a first-run tour that works by keyboard.

### The patterns behind the findings

**1. Words can be lost or damaged, and nothing is said.** The app's promise is that nothing is lost, and in the editor that mostly holds. It fails at the edges.

| Finding | What happens |
|---|---|
| EL-01 (P1) | A second copy of the desktop app opens without the drafts, and what is written there is gone |
| EL-07 | Words typed in the last fifth of a second before closing are lost (the page has no save on the way out either) |
| EL-03 | A file that can't be read or written fails in silence |
| ED-01 | + Take on a take wraps its markup and shows the braces |
| ED-02 | An Overflow card is deleted in one click with no Undo |
| HO-01 | A published page outlives its deleted draft and can't be taken down |

**2. The page says something other than what happened, or says it out of sight.**

| Finding | What happens |
|---|---|
| EL-02 | "Saved to report.md" while the file on disk is unchanged |
| EL-04 | After a restart, Save offers a new name and leaves the original behind |
| HO-02, HO-03 | The account's results are written a screen above the button that caused them; a revoked link keeps its Copy button |
| HO-15 | "Ready… AI works on every device" for a key never tried |
| ED-06 | Publish names the blog "not a url" and tests the key before the address |

**3. Touch, keyboard and screen reader get less than the mouse.** The surface checks (contrast, reflow, focus rings) are strong because journeys hold them. What no journey holds has drifted.

| Finding | What happens |
|---|---|
| ED-07, ED-08, ED-09 | Two Tab stops a paragraph, handles named "⋮", headings that are text boxes, a radio group the arrows don't move |
| ED-10 | Rows of 18 to 21 px controls on a phone |
| HO-04 | A published page's side notes can't be opened by keyboard on a phone or at 200 % zoom |
| EL-17 | The frameless window's own buttons are small and named by their glyphs |

**4. One page in four shapes, with the browser's assumptions carried along.** The desktop app has a second set of menus and a second Undo (EL-10, EL-11), speaks of "this tab" (EL-14) and forgets its window (EL-15); an upright iPad gets the phone's cut-down bar without the phone's bottom bar (ED-11); the hosted app, signed out, never says it has accounts (HO-05).

A rule that would prevent most of pattern 1 and 2 in new work: **anything that removes or replaces the writer's words offers Undo where it happened, and a status names only what was actually written.** For pattern 3: a journey for target size and for names, as there is for contrast.


## Findings

### The page: editor, Library, Lab, Overflow, Publish

#### ED-01 · P2 · interaction: + Take on a word that already has takes wraps its markup in a second take, and the page shows the braces

*Editor: takes.* Met at: Write a draft and try alternatives: add a third take to a word. Click a word that has takes, press Esc, then Ctrl+/ (the natural way to "add another take"). The take is wrapped whole: the source becomes {{beans || >lovely} || {beans || >lovely}}, the page shows "{beans || >lovely}" as text, the word count rises and Keep offers to keep the braces. Cause: + Take treats the take at the caret as plain words.

![After Ctrl+/ on a word that already had two takes: the page shows the raw markup (outlined) and both rows of the list are the same.](2026-12-23-full-review/ed-01-take-on-take-1280.png)
*After Ctrl+/ on a word that already had two takes: the page shows the raw markup (outlined) and both rows of the list are the same.*

Falls short of: Nielsen H5 Error prevention; Nielsen H4 Consistency and standards; ISO 9241-110 use error robustness.

- **A: Open the takes instead** (S). With the caret on or in a take, Ctrl+/ and + Take open that take's list with the box for a new take focused. Nothing is wrapped. **Recommended.**
- **B: Refuse and say why** (S). Keep + Take for plain words only; on a take, a toast says "This already has takes: click it to add another".

#### ED-02 · P2 · interaction: Deleting an Overflow card is immediate and cannot be undone

*Overflow.* Met at: Set a passage aside and bring it back: tidy Overflow. Overflow is where cut passages are kept "so nothing is lost". Delete sits in a row with Use, Edit and Copy, 21 px tall and a few pixels from Copy. One click removes the card: no confirmation, no Undo toast, and Ctrl+Z does not bring it back. Deleting a whole draft, by contrast, shows "Draft deleted · Undo" and keeps it 30 days.

![Before: Delete (outlined) sits beside Copy on each card.](2026-12-23-full-review/ed-02-overflow-delete-before-1280.png)
*Before: Delete (outlined) sits beside Copy on each card.*

![After one click: the card is gone, with no Undo and nothing said.](2026-12-23-full-review/ed-02-overflow-delete-after-1280.png)
*After one click: the card is gone, with no Undo and nothing said.*

Falls short of: Nielsen H3 User control and freedom; Nielsen H5 Error prevention; Nielsen H4 Consistency and standards; ISO 9241-110 use error robustness.

- **A: Undo toast, as for drafts** (S). Delete removes the card and shows "Card deleted · Undo" for a few seconds; the same toast the Library uses.
- **B: Move Delete away and add Undo** (S). As A, and Delete moves to the right end of the row, apart from Copy. **Recommended.**
- **C: Recently deleted cards** (M). Deleted cards go to a short list at the foot of Overflow for 30 days, as deleted drafts do.

#### ED-03 · P3 · interaction: Typing slows as the draft grows: about a tenth of a second a keystroke at 17,000 words

*Editor: long drafts.* Met at: Write a long piece: type in a 17,000-word draft. Measured in Chromium on this machine, the work done on each keystroke before the page can repaint: 6 ms at 160 words, 10 ms at 1,600, 25 ms at 4,700 and 75 to 135 ms at 17,200 words (220 paragraphs). An article is fine; a long report or chapter lags behind the fingers, and an iPad is slower than this machine. Cause: every keystroke recounts and rechecks the whole draft. The Lab on the same draft lists 880 cards in one column.

![A 17,200-word draft: each keystroke here takes 75 to 135 ms, and the Lab (outlined) lists 880 findings.](2026-12-23-full-review/ed-03-long-draft-1280.png)
*A 17,200-word draft: each keystroke here takes 75 to 135 ms, and the Lab (outlined) lists 880 findings.*

Falls short of: Nielsen H1 Visibility of system status; ISO 9241-110 suitability for the user's tasks; Nielsen response-time limits: 0.1 s feels instant.

- **A: Do the whole-draft work after a pause** (M). On a keystroke, update only the paragraph being typed in; recount words, the Lab badge and the checks about 300 ms after typing stops. **Recommended.**
- **B: Recheck only the changed paragraph** (L). Keep per-paragraph results and re-run counts and checks only for the paragraph that changed.
- **C: A typing-speed journey in Chromium** (S). Add a journey that fails if a keystroke takes over 30 ms on a 10,000-word draft, so it cannot regress. Does not fix it alone.

#### ED-04 · P3 · workflow: A new draft puts the caret in the body, so the first line typed is not the title and the draft stays "Untitled draft"

*Library: new draft.* Met at: Start a new piece: name it. After + New the caret is in the first paragraph, under a grey "Untitled draft" that looks like a heading already there. Most people type their title first; it lands in the body, and the top bar and the Library go on saying "Untitled draft" until the title is found and typed again. Several new drafts in a row are all "Untitled draft" in the Library.

![A title typed straight after + New went into the body; the heading, the top bar and the Library card (outlined) still say "Untitled draft".](2026-12-23-full-review/ed-04-new-draft-untitled-1280.png)
*A title typed straight after + New went into the body; the heading, the top bar and the Library card (outlined) still say "Untitled draft".*

Falls short of: Nielsen H6 Recognition rather than recall; ISO 9241-110 conformity with user expectations; Nielsen H4 Consistency and standards.

- **A: Start in the title** (S). Put the caret in the heading on a new draft; Enter moves to the first paragraph.
- **B: Name it from the first line** (S). Leave the caret where it is; while the title is empty the Library and the top bar show the first line of the body.
- **C: Both** (S). Start in the title, and fall back to the first line when the title is left empty. **Recommended.**

#### ED-05 · P4 · interaction: A new take opens showing the same word twice

*Editor: takes.* Ctrl+/ on "nice" opens a list with two rows, both "nice", one marked "showing". The second is a placeholder that the first typed take replaces, but nothing says so; it reads as a duplicate to delete.

![Straight after + Take on "nice": two identical rows (outlined).](2026-12-23-full-review/ed-05-new-take-same-word-twice-1280.png)
*Straight after + Take on "nice": two identical rows (outlined).*

Falls short of: Nielsen H8 Aesthetic and minimalist design; Nielsen H2 Match between system and the real world.

- **A: One row and the box** (S). Show the word once, with the "Add another take" box focused beneath it. **Recommended.**
- **B: Label the placeholder** (S). Keep two rows but show the second as an empty, dashed "your next take" row.

#### ED-06 · P3 · interaction: Publish names the blog from whatever is typed in Blog URL, and Test connection on a bad address talks about the API key

*Publish.* Met at: Publish a piece to a blog: connect the blog. Typing "not a url" in Blog URL relabels the tab ("not a url (Ghost)"), the Publish as list ("Draft on not a url") and the main button ("Send to not a url") as you type. Test connection then shows a note about the Admin API key format, squeezed beside the button, and says nothing about the address. Send with empty fields does better: a toast and focus on the field.

![With "not a url" as the address: the tab, the list and the button (outlined) all repeat it, and the note at the right is about the API key.](2026-12-23-full-review/ed-06-publish-not-a-url-1280.png)
*With "not a url" as the address: the tab, the list and the button (outlined) all repeat it, and the note at the right is about the API key.*

Falls short of: Nielsen H9 Help users recognise, diagnose and recover from errors; Nielsen H1 Visibility of system status; GOV.UK Design System: the error message under a field; WCAG 2.2 3.3.1 Error Identification (A); WCAG 2.2 3.3.3 Error Suggestion (AA).

- **A: Name the blog only from a valid address** (S). Use the host of a valid https address (blog.example.com); otherwise keep "your blog". Test connection reports the first thing wrong, starting with the address, under its field. **Recommended.**
- **B: Errors under their fields throughout** (M). As A, and move every Publish error from a toast to a message under the field it concerns, with an error summary at the top.

#### ED-07 · P3 · surface: Every paragraph adds two Tab stops, and its handle is a button named "⋮"

*Editor: keyboard and screen reader.* Tab from the top bar goes handle, paragraph, handle, paragraph: a 60-paragraph draft is 120 stops before "+ Add paragraph". Each handle's name is the character "⋮" (its title, "Block actions & paragraph takes", is only a description), so a screen reader reads seven identical buttons and none says which paragraph it acts on. The skip link and focus rings are good; this is the page itself.

![The seven handles (outlined) are each a Tab stop named "⋮".](2026-12-23-full-review/ed-07-gutter-buttons-1280.png)
*The seven handles (outlined) are each a Tab stop named "⋮".*

Falls short of: WCAG 2.2 4.1.2 Name, Role, Value (A); WCAG 2.2 2.4.6 Headings and Labels (AA); WCAG 2.2 2.4.3 Focus Order (A); Nielsen H7 Flexibility and efficiency of use.

- **A: One stop for the page** (M). Make the page one Tab stop: arrow keys already move between paragraphs. Reach the handle's menu from the paragraph with a key (the palette and the right-click menu already list its actions).
- **B: Name the handles** (S). Keep the stops; give each handle aria-label "Actions for paragraph 3".
- **C: Both** (M). One stop for the page, and named handles for pointer and touch users of screen readers. **Recommended.**

#### ED-08 · P4 · surface: The Write / Edits / Review switch is announced as radio buttons but arrow keys do not move it

*Top bar: view switch.* The switch has role radiogroup with three radios, each its own Tab stop. Left and Right do nothing. A keyboard or screen-reader user told "radio button, 3 of 3" expects the arrows to choose. Ctrl+. does cycle the views.

![The view switch (outlined): three Tab stops, and the arrow keys do nothing.](2026-12-23-full-review/ed-08-view-switch-1280.png)
*The view switch (outlined): three Tab stops, and the arrow keys do nothing.*

Falls short of: WCAG 2.2 4.1.2 Name, Role, Value (A); Nielsen H4 Consistency and standards.

- **A: Make it a real radio group** (S). One Tab stop on the chosen view; Left and Right move and choose. **Recommended.**
- **B: Call them buttons** (S). Drop the radio roles; three toggle buttons with aria-pressed, each a Tab stop as now.

#### ED-09 · P3 · surface: A draft's headings are not headings to a screen reader

*Editor: screen reader.* Each block is a text box named by its position ("Heading 1", "Paragraph 2"). The page has no heading elements at all, so a screen-reader user cannot list or jump between the sections of their own draft, which is the usual way to move through a long document. Outline & reorder does list them, three steps away.

![The two headings (outlined) are exposed as text boxes named "Heading 1" and "Heading 5", not as headings.](2026-12-23-full-review/ed-09-headings-are-textboxes-1280.png)
*The two headings (outlined) are exposed as text boxes named "Heading 1" and "Heading 5", not as headings.*

Falls short of: WCAG 2.2 1.3.1 Info and Relationships (A); WCAG 2.2 2.4.6 Headings and Labels (AA); WCAG 2.2 2.4.1 Bypass Blocks (A).

- **A: Give heading blocks a heading role** (S). Wrap or mark heading blocks so they are exposed as headings of their level as well as editable (aria-roledescription, or a heading element round the text box).
- **B: A headings list one key away** (S). Keep the blocks as they are; add "Go to heading…" to the palette with a shortcut, listing the draft's headings.
- **C: Both** (M). Headings exposed, and the quick list for everyone. **Recommended.**

#### ED-10 · P3 · surface: On a phone several rows of controls are 18 to 21 px tall

*Phone and tablet: touch.* At 390 px with touch: the Lab's "Try a shorter take" and "Ignore" are 21 px tall; Overflow's Use, Edit, Copy and Delete are 44 by 21 px in one row; the Library's Drafts / Finished / Recently deleted are 20 px; the takes list's Word / Sentence / Paragraph are 18 px; a paragraph's handle is 25 by 20 px. They pass WCAG's 24 px minimum only through its spacing exception, and are less than half the 44 px the platforms ask for. The bottom bar, the More sheet and the dialogs are all a good size, so these stand out. The design-review script reports the same (behaviour.small-target).

![The Lab at 390 px: each card's two actions (outlined) are 21 px tall.](2026-12-23-full-review/ed-10-lab-actions-390.png)
*The Lab at 390 px: each card's two actions (outlined) are 21 px tall.*

![Overflow at 390 px: Use, Edit, Copy and Delete (outlined) are 44 by 21 px, side by side.](2026-12-23-full-review/ed-10-overflow-actions-390.png)
*Overflow at 390 px: Use, Edit, Copy and Delete (outlined) are 44 by 21 px, side by side.*

![The Library at 390 px: its three lists (outlined) are 20 px tall.](2026-12-23-full-review/ed-10-library-tabs-390.png)
*The Library at 390 px: its three lists (outlined) are 20 px tall.*

Falls short of: WCAG 2.2 2.5.8 Target Size (Minimum) (AA); ISO 9241-110 suitability for the user's tasks; Nielsen H5 Error prevention.

- **A: A 44 px touch height for these rows** (S). Under the touch media query the app already uses, give these buttons a 44 px minimum height (padding, not bigger type).
- **B: As A, with a target-size journey** (M). Add a Chromium journey that fails any visible control under 24 px in either direction at 390 px, in each place. **Recommended.**

#### ED-11 · P3 · workflow: On an upright iPad the Lab, Overflow and the view switch are inside More, while Focus mode, Settings and File keep a place in the bar

*Tablet: top bar.* At 768 px the bar shows Library, the title, the word count, More, Focus mode, Settings and File. The three things the app is built round (views, the Lab, Overflow) are a tap further away than Settings, which is used rarely, and there is room: the title field is 300 px of mostly empty bar.

![The bar at 768 px: More, Focus mode, Settings and File (outlined); no Lab, Overflow or view switch.](2026-12-23-full-review/ed-11-tablet-top-bar-768.png)
*The bar at 768 px: More, Focus mode, Settings and File (outlined); no Lab, Overflow or view switch.*

![They are in the More sheet (outlined).](2026-12-23-full-review/ed-11-tablet-more-sheet-768.png)
*They are in the More sheet (outlined).*

Falls short of: Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks; design-review obvious-easy-possible.

- **A: Swap them** (S). At tablet widths show Lab and Overflow (with their counts) in the bar and move Focus mode, Settings and File into More. **Recommended.**
- **B: The phone's bottom bar on an upright tablet** (M). Use the phone's bar (Library, Overflow, Lab, Format, More) up to 820 px.

#### ED-12 · P4 · surface: Settings has eight sections on a phone and shows three and a half

*Settings on a phone.* At 390 px the sections are a strip that scrolls sideways: Appearance, Writing, Goals & habits and a cut-off "Checks". Suggestions & AI, Publishing, Shortcuts and Library & backup are off the edge with nothing but the cut word to say so.

![Settings at 390 px: the strip of sections (outlined) ends in a cut-off "Checks"; four more are off screen.](2026-12-23-full-review/ed-12-settings-tabs-390.png)
*Settings at 390 px: the strip of sections (outlined) ends in a cut-off "Checks"; four more are off screen.*

Falls short of: Nielsen H6 Recognition rather than recall; WCAG 2.2 1.4.10 Reflow (AA).

- **A: A list of sections first** (M). On a phone open Settings on the list of eight sections; a tap opens one, Back returns. **Recommended.**
- **B: Fade and arrow on the strip** (S). Keep the strip; fade its right edge and scroll the chosen tab into view.

#### ED-13 · P4 · surface: The top bar's words are 11 to 11.5 px

*Top bar.* On a 1440 px screen Lab, Overflow, Source, Tools and File are set at 11.5 px and the word count at 11 px, beside a 19 px page. The design-review script flags them (visual.tiny-text) in every theme. The view switch is 21 px tall and the word count 22 px.

![The right of the top bar at 1440 px (outlined): 11 to 11.5 px labels.](2026-12-23-full-review/ed-13-top-bar-small-text-1440.png)
*The right of the top bar at 1440 px (outlined): 11 to 11.5 px labels.*

Falls short of: WCAG 2.2 2.5.8 Target Size (Minimum) (AA); Nielsen H8 Aesthetic and minimalist design; design-review visual.tiny-text.

- **A: 13 px and 28 px tall** (S). Set the bar's labels at 13 px and its controls at least 28 px tall from 1280 px up; there is room. **Recommended.**
- **B: Follow the text-size setting** (M). Scale the chrome a step with the page's text size, so someone who raises one raises both.

#### ED-15 · P3 · surface: The Publish form asks a writer for a "CORS proxy URL", a "slug" and an "id:secret"

*Publish: words.* Three fields use the server's words: "CORS proxy URL (optional)" with the hint "Optional prefix or ?url= relay", "Web address (slug)" with "optional-url-slug", and "Admin API key" with "id:secret (Integrations)". The hints are placeholders, so they vanish on typing. A writer connecting a blog for the first time has no way to know whether the proxy matters to them. The design-review lint reports the placeholders (copy.placeholder-instructions).

![The Publish form: the three fields whose only help is a placeholder in technical words (outlined).](2026-12-23-full-review/ed-15-publish-words-1280.png)
*The Publish form: the three fields whose only help is a placeholder in technical words (outlined).*

Falls short of: Nielsen H2 Match between system and the real world; GOV.UK Design System: visible labels (not placeholders); WCAG 2.2 3.3.2 Labels or Instructions (A).

- **A: Say what each is for, under the label** (S). "Web address: the end of the post's link (optional)". "Admin API key: from Ghost › Settings › Integrations". Move the proxy under "Advanced" with "Only needed if your browser blocks the connection". **Recommended.**
- **B: Hide the proxy until it is needed** (M). As A, and show the proxy field only after a connection fails for that reason, with the reason.

#### ED-16 · P4 · surface: The right-click menu has about 40 entries and covers the top bar

*Editor: right-click menu.* On a take it stacks seven take actions, seven Write_On actions, a grid of 18 format buttons, seven edit commands, spellcheck and a browser sub-menu: taller than a 800 px window, starting over the top bar. The things done most (flip, keep, + Take) are there, among everything else.

![The menu after a right-click on a take (outlined): it runs the height of the window.](2026-12-23-full-review/ed-16-context-menu-1280.png)
*The menu after a right-click on a take (outlined): it runs the height of the window.*

Falls short of: Nielsen H8 Aesthetic and minimalist design; design-review obvious-easy-possible.

- **A: Only what fits where you clicked** (M). On a take: its take actions, then Cut / Copy / Paste. On plain text: + Take, Ghost, Overflow, notes, then Cut / Copy / Paste. Formatting stays on the selection toolbar; the rest is in the palette. **Recommended.**
- **B: Fold the rest** (S). Keep everything but collapse Format and Edit into sub-menus, as Browser & system already is.

#### ED-17 · P3 · interaction: With a mouse on a touch-screen device, clicking More opens nothing

*Tablet: top bar.* In Chromium set up as a touch device at 768 px, a tap opens the More sheet but a mouse click leaves it closed (aria-expanded stays false). Without touch the same click works. This is the case of an iPad with a trackpad or a touch-screen laptop in a narrow window. Seen in emulation only: check it on a device before fixing.

![After a mouse click on More (outlined) in a touch-capable browser: no sheet.](2026-12-23-full-review/ed-17-more-mouse-click-nothing-768.png)
*After a mouse click on More (outlined) in a touch-capable browser: no sheet.*

Falls short of: Nielsen H4 Consistency and standards; WCAG 2.2 2.5.6 Concurrent Input Mechanisms (AAA); ISO 9241-110 conformity with user expectations.

- **A: Check on an iPad with a trackpad, then fix** (S). Reproduce on a device; if it holds, make the sheet open on click alone rather than on separate touch and mouse handlers.
- **B: Add the case to the more-sheet journey** (S). As A, and add "a mouse click on a touch device opens the sheet" to tests/more-sheet.journey.test.js. **Recommended.**

### The desktop app

#### EL-01 · P1 · workflow: Starting Write_On a second time opens a library without your drafts, and what is written there is lost

*Desktop: launch.* Met at: Start the app. With Write_On already open (say, minimised), starting it again opens a second copy. That copy shows only the Welcome draft (Library (1)), as if every draft had gone, and whatever is written in it is not there after both are closed: in two runs, closing in either order, only the first copy's drafts survived. The cause is that electron/main.js never asks for the single-instance lock (app.hasSingleInstanceLock() is false), so two processes share one profile and the second cannot read or keep its storage. Reproduced on Linux; Windows not run.

![A second Write_On window whose Library lists one draft, Settling Into the Right Words.](2026-12-23-full-review/el-04-second-copy-opens-without-drafts-1280.png)
*The second copy, started while the first had two drafts: its Library (outlined) holds only the Welcome draft.*

![The Library listing Another from the first window, Chapter from the first window and the Welcome draft.](2026-12-23-full-review/el-04-second-window-draft-lost-1280.png)
*After both copies were closed and Write_On started again: the two drafts from the first window are there, "Chapter from the second window" is not.*

Falls short of: Nielsen H5 Error prevention; ISO 9241-110 use error robustness; Nielsen H1 Visibility of system status; ISO 9241-110 conformity with user expectations.

- **A: One copy only** (S). Take the single-instance lock at start; a second launch quits and brings the first window forward (restore if minimised, focus). **Recommended.**
- **B: One copy, and pass on what was asked for** (M). As A, and hand the second launch's arguments to the first window, so a .md opened from the file manager opens there (with EL-06).
- **C: Warn in the second copy** (S). Keep two processes but have the second say "Write_On is already open; drafts written here will not be kept" and offer to switch. Weaker: the loss stays possible.

#### EL-02 · P2 · trust · needs the owner: The save status says "Saved to report.md" while the file on disk does not have the words

*Desktop: files.* Met at: Keep a draft as a .md file on disk: edit, then rely on the status. Open report.md, type a sentence and wait: the status beside the title reads "Saved to report.md just now", but report.md on disk is unchanged until Ctrl+S. Nothing marks the file as behind (no dot in the title or the window title), and closing the window or quitting never asks, so a writer who trusts the status sends or commits a stale file. The cause is that the status names the draft's file after every save to the app's own storage (saveToStorage in src/app.js shows savedFile(doc)), not after a write to the file. Option B changes what is written to disk; A and C do not.

![The editor with a sentence added and the save status popout reading Saved to report.md just now.](2026-12-23-full-review/el-01-status-says-saved-to-file-1280.png)
*Twelve words typed after opening report.md; the status (outlined) says "Saved to report.md just now". On disk the file still ends "as it is on disk."*

Falls short of: Nielsen H1 Visibility of system status; ISO 9241-110 self-descriptiveness; ISO 9241-110 conformity with user expectations; Nielsen H5 Error prevention.

- **A: Say what is true** (S). After an edit the status reads "Saved on this device · report.md not updated" and the window title carries the usual mark for unsaved changes; after Ctrl+S, "Saved to report.md". **Recommended.**
- **B: Keep the file up to date** (M). Once a file has been opened or saved to in this session, write it on every autosave, so the status is true as it stands. Changes what the app writes to disk without being asked each time: the owner's call.
- **C: Ask on close** (M). As A, and closing or quitting with the file behind asks Save / Don't save / Cancel, as desktop editors do.

#### EL-03 · P2 · interaction: When a file can't be opened, saved or exported, nothing is said at all

*Desktop: files.* Met at: Keep a draft as a .md file on disk: save. Choose a file that cannot be read (deleted or locked since it was listed), or save or export to a place that cannot be written (a read-only folder, a full or unplugged drive): no message, no toast, and the status still reads "Saved to report.md just now". The writer has only the missing "Saved …" toast to go by. The cause: fs.readFileSync and fs.writeFileSync in electron/main.js throw, the IPC call rejects, and openWorkingMarkdown, saveWorkingMarkdown and exportTextFile in src/app.js await it without a catch (seen as an unhandled rejection: "Error invoking remote method 'writeon:saveFile': ENOENT").

![The editor after a failed save, showing no error and the status Saved to report.md just now.](2026-12-23-full-review/el-02-failed-save-says-nothing-1280.png)
*Straight after Save as… to a folder that could not be written: no message anywhere, and the status (outlined) still says "Saved to report.md just now".*

Falls short of: Nielsen H9 Help users recognise, diagnose and recover from errors; WCAG 2.2 3.3.1 Error Identification (A); Nielsen H1 Visibility of system status; ISO 9241-110 use error robustness.

- **A: Catch it in the page** (S). Wrap the three calls; on failure show an error that stays until dismissed: "Couldn't save report.md: the folder can't be written to. Your draft is still safe in Write_On." with Save as… beside it.
- **B: Main answers with the reason** (M). main.js returns { ok: false, reason } for open, save and export (ENOENT, EACCES, ENOSPC, EBUSY in plain words) and the page shows it as A, announced with role=alert; the save status says the file was not written. **Recommended.**

#### EL-04 · P2 · workflow · needs the owner: After a restart, Save on a draft that came from a file offers a new name, and the original file is left behind

*Desktop: files.* Met at: Keep a draft as a .md file on disk: next day: save again. Open report.md (titled "Quarterly report"), close Write_On, start it again and press Ctrl+S. Instead of saving, the Save dialog opens, offering "quarterly-report.md" (made from the title) in whichever folder the system last used; accepting it makes a second file, the toast says "Saved quarterly-report.md", and report.md stays as it was. The dialog itself is deliberate (ADR 0003's amendment: a path from an earlier session asks once), but main.js passes defaultPath: p.defaultName rather than the draft's own path, so the one confirmation points away from the file. Option C stores file paths and loosens ADR 0003's amendment; A and B stay inside it (main.js changes, nothing widened).

![The editor with a toast reading Saved quarterly-report.md.](2026-12-23-full-review/el-03-save-after-restart-new-file-1280.png)
*After a restart, File › Save on the draft opened from report.md: the dialog offered defaultPath "quarterly-report.md"; the toast (outlined) names the new file. report.md was not written.*

Falls short of: ISO 9241-110 conformity with user expectations; Nielsen H5 Error prevention; Nielsen H4 Consistency and standards; Nielsen H1 Visibility of system status.

- **A: Offer the file it came from** (S). When the draft has a path that isn't approved yet, open the Save dialog on that path (folder and name), so Enter and the system's "Replace?" keep one file. The dialog still asks once, as the ADR requires. **Recommended.**
- **B: Say why it is asking** (S). As A, and title the dialog "Confirm where to save (asked once each time Write_On starts)".
- **C: Remember approved files** (M). Keep the approved paths between sessions so Save just saves. Loosens ADR 0003's amendment and stores paths: the owner's call.

#### EL-05 · P3 · interaction: Opening the same file again makes a second draft of it

*Desktop: files.* Met at: Keep a draft as a .md file on disk: open. File › Open on a file that is already a draft adds another draft with the same name, both tied to the same path, one with the newer words and one with the file's. Save from either overwrites the file, so the older one can silently replace the newer. loadOpenedMarkdown in src/app.js always adds a new draft and never looks for one with that filePath.

![The Library listing two drafts named Quarterly report above the Welcome draft.](2026-12-23-full-review/el-06-same-file-opened-twice-1280.png)
*report.md opened twice: two "Quarterly report" drafts (outlined), 10 and 22 words, both saving to the same file.*

Falls short of: Nielsen H5 Error prevention; ISO 9241-110 conformity with user expectations; Nielsen H4 Consistency and standards.

- **A: Go to the draft that has it** (M). If a draft already has that path, switch to it; if the file differs from the draft, ask "report.md has changed on disk" with Keep mine / Load the file's as a new draft. **Recommended.**
- **B: Say it is a copy** (S). Open as now but name it "Quarterly report (from file, 2)" and toast "report.md is already in your Library; opened a second copy".

#### EL-06 · P3 · workflow · needs the owner: A .md file handed to Write_On (Open with, a shortcut, the command line) is ignored

*Desktop: launch.* Met at: Start the app. Starting Write_On with a file's path, which is what Windows does for "Open with" and for a file dropped on the app's icon, opens the last draft as if nothing had been asked; no message says the file was not opened. main.js never reads process.argv, has no second-instance or open-file handler, and the package registers no file type, so the only way in is File › Open. Options A and B have main.js read a path that no dialog returned (a protected file, a wider reach).

![The editor showing Settling Into the Right Words after being started with another file's path.](2026-12-23-full-review/el-05-file-on-command-line-ignored-1280.png)
*Launched as "Write_On chapter.md": the window shows the Welcome draft (title outlined); chapter.md is not opened and nothing says so.*

Falls short of: ISO 9241-110 conformity with user expectations; Nielsen H4 Consistency and standards; Nielsen H7 Flexibility and efficiency of use.

- **A: Open what was handed over** (M). Read a .md, .markdown or .txt path from the launch arguments (and from a second launch, with EL-01 B) and open it as File › Open does. Main would read a file no dialog chose: the owner's call, within ADR 0003. **Recommended.**
- **B: As A, and register the file type** (L). Also add Write_On to .md's "Open with" list in the Windows package.
- **C: Say it can't** (S). If a path is passed, toast "Write_On can't open files from outside yet: use File › Open".

#### EL-07 · P3 · interaction: Words typed in the last fifth of a second before closing are lost

*Desktop: closing.* Met at: Close the app. Type and close at once (Alt+F4, Ctrl+Q, the close button): the last keystrokes are not there at the next start. In three runs, closing 0 ms and 100 ms after typing lost the text; 400 ms kept it. The page saves 180 ms after the last key (scheduleSave in src/app.js) and nothing saves on the way out: no pagehide or beforeunload in the page, no close handler in main.js. Reload (Ctrl+R) goes the same way.

No screenshot: A timing fault with nothing to see: measured by typing, closing after 0, 100 and 400 ms and reading the draft at the next start.

Falls short of: Nielsen H5 Error prevention; ISO 9241-110 use error robustness.

- **A: Save on the way out** (S). On pagehide and beforeunload, if a save is pending, write to localStorage at once (it is synchronous). **Recommended.**
- **B: Main waits for the page** (M). On the window's close event, ask the page to finish saving and close when it answers (or after a second).

#### EL-08 · P3 · interaction: With the toolbar as the title bar, there is almost nowhere to drag the window

*Desktop: window chrome.* In the Windows look (toolbar under the caption buttons) and with the frame hidden, the only draggable parts of the 52 px bar are the gaps between controls: strips of 4 to 17 px, 70 to 119 px in all, at every width from 720 to 1280. The title box stretches over all the free space and, like every button and input, is no-drag (src/styles/topbar.css), so the wide empty-looking stretch right of the title does not move the window and double-clicking it does not maximise. Measured on Linux with the Windows look named, as the journeys do; not run on Windows. Reviewed with the platform named as Windows on Linux; the -webkit-app-region values are the page's, the behaviour on Windows was not run.

![The toolbar with narrow red strips between its controls and the title box outlined.](2026-12-23-full-review/el-11-almost-no-drag-area-1024.png)
*Windows look at 1024 px: the red strips are everything that drags the window (14, 6, 6, 14, 4, 4, 4, 4 and 14 px). The title box (outlined) fills the space that looks free. The hatched block stands for Windows' caption buttons.*

Falls short of: ISO 9241-110 controllability; Nielsen H4 Consistency and standards; ISO 9241-110 conformity with user expectations.

- **A: Make the title only as wide as its words** (S). Size the title box to its text (to a maximum), so the rest of the bar is free to drag and to double-click. **Recommended.**
- **B: A drag gutter before the caption buttons** (S). Keep the title as it is and reserve about 120 px of bare bar beside the caption or window buttons.
- **C: The title drags until it is clicked** (M). Treat the title as part of the title bar: drag and double-click work on it; a click (or F2) starts editing.

#### EL-09 · P3 · interaction: In full screen, Esc closes what is open and drops out of full screen too

*Desktop: full screen.* In full screen, open the palette, a menu, Settings or a word's takes and press Esc to close it: it closes, and the window also leaves full screen. A writer who works in full screen is thrown out of it every time they dismiss something. main.js leaves full screen on any Esc key-down (watchWindowKeys, "the page still sees the key") without knowing whether the page used it. Browsers' F11 full screen does not leave on Esc.

![Two captures of the screen side by side, before and after pressing Escape.](2026-12-23-full-review/el-10-esc-leaves-full-screen-1600.png)
*Left: full screen with the palette open. Right: after one Esc the palette is closed and the window is no longer full screen (its menu bar is back). The test screen has no window manager, so full screen does not fill it.*

Falls short of: Nielsen H3 User control and freedom; ISO 9241-110 conformity with user expectations; Nielsen H4 Consistency and standards.

- **A: Esc leaves only when nothing is open** (M). Let the page decide: if Esc closed something, stay; if nothing was open, leave full screen (the page already has windowAction('toggleFullScreen')). **Recommended.**
- **B: F11 only** (S). Drop Esc as a way out, as browsers' F11 mode does, and say "F11 leaves full screen" on entering. Changes a documented key.

#### EL-10 · P3 · interaction: Edit › Undo in the menu is not the Undo that Ctrl+Z does

*Desktop: menus.* Ghost a paragraph, then choose Edit › Undo from the menu bar: nothing happens, though Ctrl+Z undoes it. After typing, Edit › Undo takes off one character where Ctrl+Z takes back the whole step. The menu items use Electron's undo and redo roles, which are the browser's own text undo, while the key goes to the app's undo history; the native right-click menu's Undo and Redo are the same. Redo is also shown as Ctrl+Shift+Z in the menu and Ctrl+Y in the page.

![The Edit menu open over a draft whose last paragraph is still greyed out.](2026-12-23-full-review/el-08-menu-undo-leaves-ghost-1280.png)
*A paragraph ghosted with Ctrl+Shift+G, then Edit › Undo chosen from the menu (shown open): the paragraph (outlined) is still ghosted. Ctrl+Z undoes it.*

Falls short of: Nielsen H4 Consistency and standards; Nielsen H3 User control and freedom; ISO 9241-110 conformity with user expectations.

- **A: Send them to the app's undo** (S). Make Edit › Undo and Redo (and the native context menu's) menu actions that run the page's undo and redo, as Bold and Italic already do; show Ctrl+Y on Windows. **Recommended.**
- **B: Take them out of the menu** (S). Remove Undo and Redo from the native menus; the keys and the page's own right-click menu remain.

#### EL-11 · P3 · interaction: The menu bar is a second set of menus with other names, and without Help, Find, Print or Settings

*Desktop: menus.* The window has two File menus: the menu bar's ("Open Working .md…", "Save Working .md", "Export Clean Markdown (.md)") and the toolbar's ("Open .md…", "Save", "Markdown (.md)"). The same places have two names: "Toggle Minimal Chrome" is the page's "Focus mode", "Toggle Spine View" is "Outline & reorder", "Toggle Overflow Stash" is "Overflow", "Toggle Raw Markdown Source" is "Source". The menu bar has no Help menu, no Find or Replace, Print, Settings, Library, command palette, Read aloud or view modes, no access keys (Alt+F opens nothing by letter), and its toggles show no tick. The cause is a hand-written template in main.js beside the page's command registry (src/commands.js). On Windows the bar is hidden until Alt is pressed, and nothing says so.

![The native File menu and the page's File menu open side by side.](2026-12-23-full-review/el-09-two-file-menus-different-names-1280.png)
*Both File menus open at once (outlined): the menu bar's on the left, the toolbar's on the right, naming the same actions differently. The bar has File, Edit, Places and View, and no Help.*

![The View menu open under a four-item menu bar.](2026-12-23-full-review/el-16-no-help-or-about-menu-1280.png)
*The whole menu bar (outlined): File, Edit, Places, View. The View menu's toggles carry no tick.*

Falls short of: Nielsen H4 Consistency and standards; Nielsen H10 Help and documentation; Nielsen H7 Flexibility and efficiency of use; Nielsen H6 Recognition rather than recall; ISO 9241-110 self-descriptiveness.

- **A: Build the menu from the command registry** (M). Generate the labels, keys and ticks from src/commands.js, so one name and one shortcut each; add Help (tour, tutorial draft, shortcuts, About), Find, Replace, Print, Settings and the palette; give each top menu and item an access key. **Recommended.**
- **B: Rename and fill by hand** (S). Bring the template's labels in line with the page's, add the missing items and the & access keys.
- **C: A short menu** (S). Keep only what a menu bar must have (File: New, Open, Save, Save as, Quit; Edit; View: Full screen, zoom; Help) and leave the rest to the toolbar and palette.

#### EL-12 · P3 · workflow · needs the owner: Nowhere says which version this is, or how to get a newer one

*Desktop: about.* The app is version 1.0.0 (package.json), and no menu, dialog or setting shows it: there is no About, and no word on updates. A writer reporting a fault cannot say which build they have, and one with an old portable zip has no way to learn there is a newer one. Electron's About panel exists (app.showAboutPanel) and is not used. Option B makes the desktop app contact the network.

No screenshot: An absence: the menu bar in el-16-no-help-or-about-menu-1280.png shows there is no Help or About; the page's text was searched for "1.0.0", "Version" and "About Write" with no match.

Falls short of: Nielsen H10 Help and documentation; Nielsen H1 Visibility of system status; ISO 9241-110 self-descriptiveness.

- **A: Help › About Write_On** (S). Show the name, version, the licences of the embedded fonts and where new versions are published; put the version at the foot of Settings too. **Recommended.**
- **B: As A, and look for a newer version when asked** (M). A "Check for a newer version" button that asks the release page only when pressed. The app would contact the network: the owner's call.

#### EL-13 · P3 · trust: Reload and Developer Tools sit in the writer's View menu, and Reload forgets the keys without a word

*Desktop: menus.* View has Reload (Ctrl+R) and Toggle Developer Tools (Ctrl+Shift+I); the right-click menu's "Browser & system menu" adds Reload, Inspect element and "Open native system menu…". Ctrl+R restarts the page at once: the AI key just typed is gone (checked: set before, empty after) with no notice, and anything typed in the last moment goes too (EL-07). main.js adds the reload and toggleDevTools roles whether or not the app is packaged.

![The View menu open with Reload and Toggle Developer Tools outlined.](2026-12-23-full-review/el-15-reload-and-devtools-in-menu-1280.png)
*The View menu of the app as it ships: Reload (Ctrl+R) and Toggle Developer Tools (outlined) among the writer's commands.*

Falls short of: Nielsen H5 Error prevention; Nielsen H8 Aesthetic and minimalist design; Nielsen H2 Match between system and the real world.

- **A: Leave them out of the packaged app** (S). Add Reload, Developer Tools and Inspect only when the app is not packaged (or behind a --dev switch). **Recommended.**
- **B: Move them under Help › Troubleshooting** (S). Keep them for support, off Ctrl+R, and have Reload say "This restarts Write_On's page and forgets your keys" first.

#### EL-14 · P3 · trust · needs the owner: The desktop app talks about "this tab" and "browser storage", and never says a key has to be typed again

*Desktop: credentials.* Settings › Suggestions & AI in the desktop app says credentials "are kept in memory for this tab only and are not written to browser storage" and "Closing this tab forgets API, Ghost and LinkedIn secrets"; there is no tab. At the next start the provider is still chosen (Anthropic) and the key box is simply empty: nothing at launch, beside the box or on the first ?? says the key was forgotten on purpose and is needed again. The wording is the web page's, unchanged for the desktop (src/template.html, #aiCredentialsNote). Option B would store credentials, against the session-only boundary.

![Settings, Suggestions and AI, with the API key box empty and the session-only note outlined.](2026-12-23-full-review/el-13-credentials-wording-after-restart-1280.png)
*After a restart: Anthropic is still chosen, the key box (outlined) is empty with no explanation, and the note (outlined) says "Closing this tab forgets…".*

Falls short of: Nielsen H2 Match between system and the real world; Nielsen H1 Visibility of system status; ISO 9241-110 self-descriptiveness; Nielsen H9 Help users recognise, diagnose and recover from errors.

- **A: Words for where it runs, and a line by the empty box** (S). "Closing Write_On forgets…" in the desktop app; when a provider is chosen and the key is empty, say under the box "Write_On never keeps keys: type it again each time you start" and link the first failed ?? to it. **Recommended.**
- **B: Offer to keep keys in the system's keychain** (L). An opt-in to store keys with the operating system's credential store. Changes the session-only boundary in CLAUDE.md: the owner's call.

#### EL-15 · P3 · interaction · needs the owner: The window forgets its size and place, and always opens at 1280 by 860

*Desktop: window.* Resize or move the window (900 by 640 at the top left, say), close and start again: it is back at 1280 by 860 in the middle of the screen. Zoom is remembered, so the two disagree. window-prefs.json holds only frameless and spellcheck, and electron/window-options.js falls back to fixed numbers. From the code only: 860 px is taller than the work area of a 1366 by 768 laptop, or a 1920 by 1080 one at Windows' 150 % scaling (720 px), so the first window may open partly off screen there. Both options add the window's bounds to window-prefs.json (a small addition to what is stored on the device).

No screenshot: Window bounds are not visible in a capture of the page: measured as {x:40,y:30,900x640} before closing and {x:160,y:70,1280x860} after the restart, with window-prefs.json holding only {"spellcheck":true}.

Falls short of: ISO 9241-110 conformity with user expectations; Nielsen H7 Flexibility and efficiency of use; Nielsen H4 Consistency and standards.

- **A: Remember bounds and maximised** (S). Save the window's bounds and whether it was maximised on close; restore them if they still fall on a connected display, else centre.
- **B: As A, and fit the first window to the screen** (S). On a first run, open no larger than the display's work area. **Recommended.**

#### EL-16 · P3 · interaction: Ctrl+= does not zoom in; only Ctrl+Shift+= does

*Desktop: zoom.* The menu shows Zoom In as "Ctrl++". Pressing Ctrl and the =/+ key, as in browsers, Word and most editors, does nothing: the zoom stayed at 0, while Ctrl+Shift+= moved it to 0.5 and Ctrl+- and Ctrl+0 worked. Electron's zoomIn role answers only to the shifted key. Nothing shows the zoom level reached, and Settings has no zoom control.

![The View menu with the Zoom In row outlined.](2026-12-23-full-review/el-14-zoom-in-needs-shift-1280.png)
*View › Zoom In (outlined) is shown as "Ctrl++"; Ctrl with the unshifted =/+ key does nothing.*

Falls short of: Nielsen H4 Consistency and standards; ISO 9241-110 conformity with user expectations; WCAG 2.2 1.4.4 Resize Text (AA); Nielsen H1 Visibility of system status.

- **A: Answer to both keys** (S). Add a second, hidden Zoom In item on CmdOrCtrl+= so either works.
- **B: As A, and say the level** (S). Toast "Zoom 125 %" on each change and add the three zoom actions to the palette. **Recommended.**

#### EL-17 · P3 · surface · needs the owner: With the frame hidden, the window's own buttons are small, are named by their glyphs, and the setting doesn't say Alt brings the menu

*Desktop: window chrome.* "Hide window frame and menu bar" swaps the system's buttons for three of the page's: 24 by 22 px each (Windows' are 46 by 32), drawn as 12 px "—", "□" and "×". Their accessible names are those characters (the words Minimize, Maximize / Restore and Close are only titles), the group's aria-label sits on a div with no role, and the maximise button looks the same when the window is maximised. The setting has no note, so a writer who turns it on is not told that Alt on its own now shows the menu. They are reachable by Tab, last in the toolbar. No spec covers these controls: the target-size and naming checks run in Chromium, where they are hidden. Option B removes a setting people may have turned on.

![The toolbar ending in three small window buttons, outlined.](2026-12-23-full-review/el-12-frameless-window-buttons-1024.png)
*Frame hidden, 1024 px wide: the window's own minimise, maximise and close buttons (outlined) at the toolbar's end.*

![An enlargement of the minimise, maximise and close glyphs.](2026-12-23-full-review/el-12-frameless-window-buttons-zoomed-1024.png)
*The same buttons enlarged four times: each is 24 by 22 px with a 12 px glyph.*

Falls short of: WCAG 2.2 4.1.2 Name, Role, Value (A); WCAG 2.2 2.5.8 Target Size (Minimum) (AA); Nielsen H4 Consistency and standards; ISO 9241-110 self-descriptiveness.

- **A: Bring them up to the platform's** (S). aria-label on each, role=group on the wrapper, at least 32 px tall and 40 px wide, a restore glyph and name when maximised, and a note under the setting: "Alt shows the menu; drag the toolbar to move the window". **Recommended.**
- **B: On Windows, retire the setting** (S). The Windows look already makes the toolbar the title bar with the system's own buttons; keep "hide frame" only where that look is not available. Removes a setting: the owner's call.

#### EL-18 · P3 · trust · needs the owner: With spellcheck on, the desktop app asks Google's servers for a dictionary at every start

*Desktop: spellcheck.* On every launch here the app tried to reach redirector.gvt1.com (Chromium's download host for Hunspell dictionaries); the test machine's proxy refused it, the Dictionaries folder stayed empty, so the built-in spellcheck had no words to check against. With spellcheck stored as off there was no request. The README and CLAUDE.md say the page loads nothing from the network; that holds for the page, but the shell's spellchecker (session.setSpellCheckerEnabled in main.js) fetches its dictionary, and nothing in Settings says so. Seen on Linux; Windows may use its own speller for installed languages and was not run. Options change what the desktop app sends or ships.

No screenshot: A network request, not something on screen: 15 refused connections to redirector.gvt1.com:443 were logged across one run of launches, none with spellcheck stored as off.

Falls short of: ISO 9241-110 self-descriptiveness; Nielsen H1 Visibility of system status; ISO 9241-110 conformity with user expectations.

- **A: Say so where spellcheck is turned on** (S). Beside the Spellcheck switch and in the README: "The desktop app downloads its spelling dictionary once from Google's servers"; check first what Windows does.
- **B: Ship the dictionaries** (M). Bundle the .bdic files for the languages offered and point the session at them, so nothing is fetched. Adds shipped files under their own licences: the owner's call. **Recommended.**
- **C: Use the app's own checker only** (M). Turn Chromium's spellcheck off in the desktop app and rely on src/spellcheck.js, if it covers the need.

#### EL-19 · P4 · surface: A light-themed Write_On opens with a flash of dark navy

*Desktop: launch.* The window appears before the page has drawn, filled with #080C1A (SOLID_BACKGROUND in electron/window-options.js), then turns to the warm paper theme: one captured frame about a second after launch, gone in the next 200 ms. It is the wrong colour for every theme but midnight blue. On Windows 11 the Mica look uses a clear background instead, so this is for Windows 10, the hidden frame and other platforms.

![A window filled with dark navy below its menu bar.](2026-12-23-full-review/el-17-launch-navy-flash-1280.png)
*The window about one second after launch, before the page draws: dark navy under the menu bar, for a profile whose theme is light.*

Falls short of: Nielsen H8 Aesthetic and minimalist design; Nielsen H4 Consistency and standards.

- **A: Show the window when it is ready** (S). Create it with show: false and show it on ready-to-show. **Recommended.**
- **B: Start in the theme's colour** (S). Keep the last theme's background in window-prefs.json and use it as backgroundColor.

### The hosted app

#### HO-01 · P2 · workflow · needs the owner: A published page whose draft has been deleted stays public and can no longer be taken down

*Hosted: publishing.* Met at: publish a piece as a Write_On page and look after it: later: delete the draft of a published piece. Unpublish exists only in Publish › Write_On page of the page's own draft. A writer who deletes that draft (the toast says only “Draft deleted · Undo”) leaves the page live at its address and on the index and feed; it is still listed under “Your pages”, but a row there is a title, a link and the word “Published”, with nothing to press. Reproduced: publish, delete the draft, delete it for good, sync; the address still answers 200 and the only way left to remove it is to delete the whole account. Option C changes what the server serves when a draft is deleted.

![The Publish dialog's list of pages, with the row of a page whose draft no longer exists outlined; the row shows a title, an address and the word Published.](2026-12-23-full-review/ho-01-page-of-deleted-draft-cannot-be-unpublished-1100.png)
*“Untitled” (outlined) is still published after its draft was deleted for good; the row has no control, and the dialog's Unpublish button belongs to whichever draft is open.*

![The editor with a toast reading Draft deleted, Undo, outlined.](2026-12-23-full-review/ho-01-draft-deleted-toast-says-nothing-of-page-1100.png)
*Deleting the draft of a live page says only “Draft deleted · Undo”.*

Falls short of: Nielsen H3 User control and freedom; Nielsen H1 Visibility of system status; ISO 9241-110 controllability; Nielsen H5 Error prevention.

- **A: Give each row of “Your pages” its own Unpublish** (S). A row gets Unpublish (and Publish again for one taken down), calling the routes the dialog already uses, so any page can be taken down from the list whatever happened to its draft. **Recommended.**
- **B: Say so when the draft is deleted** (S). When a draft with a live page is deleted, the toast and the Recently deleted row say “its page stays public” with an Unpublish button beside Undo.
- **C: Take the page down with its draft** (M). Deleting a draft for good unpublishes its page (the address answers “gone”). Changes what the server serves as a side effect of a delete, so it is the owner's to choose.

#### HO-02 · P2 · interaction: When the only admin tries to delete the account, the confirmation closes and the reason is said out of sight

*Hosted: account.* Met at: look after the account: delete the account. Every result of an action in the account is written to one status line at the top of the Account tab, but the actions that produce most of them (Delete the account, Make an invitation link, Revoke, Sign out everywhere) sit a screen or more below it. The only admin types their name and presses Delete the account; the confirmation box vanishes and nothing visible changes, because “You’re the only admin, so the account stays: invite another admin first.” is 350 px above the visible part of the panel. The person cannot tell whether the account was deleted. “Revoked: that link no longer works” and “An invitation is ready” are lost the same way. The refusal also comes only after the name has been typed, although the page already knows the person is the only admin.

![The Account tab scrolled to Deleting the account and Invitations, with no message in view.](2026-12-23-full-review/ho-02-delete-refused-nothing-said-in-view-1100.png)
*Just after pressing Delete the account with the right name: the confirmation has closed and nothing on screen says the account was kept (the button that was pressed is outlined).*

![The top of the Account tab with the line You’re the only admin, so the account stays: invite another admin first, outlined.](2026-12-23-full-review/ho-02-delete-refused-message-at-top-1100.png)
*The reason is at the top of the panel, found only by scrolling back up.*

Falls short of: Nielsen H1 Visibility of system status; Nielsen H9 Help users recognise, diagnose and recover from errors; WCAG 2.2 3.3.1 Error Identification (A); GOV.UK Design System: error message beside the thing it is about; Nielsen H5 Error prevention.

- **A: Say each result where it was asked for** (S). Keep the confirmation open and put the refusal inside it; put the invitation and revoke lines beside their buttons. The top line keeps only sign-in and sign-out. **Recommended.**
- **B: Scroll the status line into view and move focus to it** (S). Leave one status line, but bring it into view and focus it whenever it changes.
- **C: Say it before the person starts** (S). For the only admin, replace the Delete the account… button with the sentence that says why it can't be done yet and what to do (invite another admin). Goes with A or B.

#### HO-03 · P2 · trust · needs the owner: A revoked invitation link stays in its box with a Copy button

*Hosted: invitations.* Met at: look after the account: invite someone, then think again. An admin makes a link, then revokes it from the list below. The row goes, but the link stays in the read-only box above with Copy beside it, and the “Revoked” line is out of sight at the top (HO-02). Copied and sent, that link answers “This invitation has been used, revoked or has expired” to the person invited. The list rows cannot be told apart either (“Invitation: waiting; expires 30 Dec 2026” for each), so with two waiting the admin cannot know which one Revoke will end. Option C stores a label with each invitation.

![The Invitations section showing an invitation link in a box with a Copy button, above a list that holds only a used invitation.](2026-12-23-full-review/ho-03-revoked-link-still-offered-1100.png)
*The only waiting invitation has just been revoked and is gone from the list, yet its link is still offered to copy (outlined).*

Falls short of: Nielsen H1 Visibility of system status; Nielsen H5 Error prevention; Nielsen H6 Recognition rather than recall; ISO 9241-110 self-descriptiveness.

- **A: Clear the box when its invitation is revoked** (S). Hide the link row when the invitation it shows is revoked, and say “Revoked” in the row's place.
- **B: Put Copy and Revoke on the same row** (M). Each waiting row carries its own made-at time, Copy (while this session still holds the link) and Revoke, and the separate box goes. The admin always acts on the link they can see. **Recommended.**
- **C: Let the admin label an invitation** (M). An optional “For” note (“Sam”) stored with the invitation and shown in its row. Stores something new on the server.

#### HO-04 · P2 · surface: On a phone, or a desktop zoomed to 200%, a published page's side notes can't be opened by keyboard or screen reader

*Hosted: published page.* Met at: read a published page: phone or zoomed: read a side note. Below 760 px (a phone, or a 1280 px window at 200% zoom) each side note is hidden behind its number. The number is an empty label 6 × 21 px for a checkbox that is display:none: it has no name, it is not a tab stop (Tab reaches three things on the page: @name, the colour switch and the link), and the note itself is display:none until the box is ticked, so assistive technology is given neither the control nor the text. A reader who zooms to read loses every note. The Chromium journey only clicks the number with a mouse; nothing checks the keyboard, the name or the size.

![A published page on a phone, with the superscript note number in the first paragraph outlined.](2026-12-23-full-review/ho-04-side-notes-not-reachable-390.png)
*At 390 px the note is behind the small raised 1 (outlined): 6 px wide, unnamed, and skipped by Tab.*

![A published page at 640 pixels wide with no margin note, the note number outlined.](2026-12-23-full-review/ho-04-side-notes-hidden-at-200-percent-zoom-640.png)
*The same at 200% zoom on a desktop (640 px): the margin note has gone and only the number is left.*

Falls short of: WCAG 2.2 2.1.1 Keyboard (A); WCAG 2.2 4.1.2 Name, Role, Value (A); WCAG 2.2 1.3.1 Info and Relationships (A); WCAG 2.2 1.4.10 Reflow (AA); WCAG 2.2 2.5.8 Target Size (Minimum) (AA).

- **A: Keep the toggle, make it a real control** (S). Hide the checkbox visually instead of display:none, give it a name (“Note 1”), show focus on the number, and pad the number to at least 24 px. **Recommended.**
- **B: Show notes in place on narrow screens** (S). Below 760 px set each note as an indented block after its paragraph, with no toggle: nothing to operate, nothing hidden.
- **C: Use details and summary** (M). Render each note as a details element at narrow widths; the browser supplies keyboard, name and state.

#### HO-05 · P3 · workflow · needs the owner: Signed out, nothing on the page says this Write_On has accounts: sign-in is the last tab of Settings

*Hosted: first arrival.* Met at: join from an invitation and sign in again: second device: find where to sign in. A writer who opens the hosted address on a second device sees the starter draft and a top bar identical to the offline page's. The way in is the gear, then Account, the ninth of nine tabs (on a phone: More, then Account); only step 7 of the tour mentions it. The signed-out view then says “Sign in with the passkey you made when you joined”, which tells a visitor without an invitation nothing about how to join. Until they find it, what they write stays on that device with a calm “Saved” beside it. Option C reverses a recorded decision (U10: no account control in the top bar).

![The hosted app's top bar and starter draft, with the settings gear outlined.](2026-12-23-full-review/ho-05-arrival-no-sign-in-1100.png)
*First arrival, signed out: the only way to the account is the gear (outlined).*

![Settings open at the Account tab, the last tab in the list, showing Sign in with a passkey.](2026-12-23-full-review/ho-05-sign-in-last-tab-1100.png)
*Sign-in is behind Account, the last of nine Settings tabs (outlined).*

Falls short of: Nielsen H6 Recognition rather than recall; Nielsen H1 Visibility of system status; ISO 9241-110 self-descriptiveness; Nielsen H10 Help and documentation.

- **A: Say it in the save status** (S). On the hosted app while signed out, the save popout's line reads “Saved on this device only · Sign in to sync” and opens the Account tab. No new control in the top bar. **Recommended.**
- **B: A first-run line for the hosted app** (S). The starter draft's first screen (or the tour's first card) on the hosted app carries “Have an account? Sign in”, and the signed-out view says accounts are by invitation.
- **C: A Sign in button in the top bar while signed out** (S). Shown only signed out on the hosted app, gone once signed in. Reverses slice U10's decision that the top bar holds no account control.

#### HO-06 · P3 · interaction: The first-run tour opens on top of the invitation's join form

*Hosted: sign-up.* Met at: join from an invitation and sign in again: first visit: open the invitation link. An invitation link is nearly always a first visit, so the tour of the controls starts at the same moment as Settings opens at “You’ve been invited”. The tour's first card (“Your draft”) covers the sentence that explains what to do, at 1100 px and at 390 px, and the two things compete: the person must skip or finish an eight-step tour of an editor they have not yet seen before they can read how to join.

![The Settings dialog's join form partly hidden behind a tour card titled Your draft.](2026-12-23-full-review/ho-06-tour-over-invitation-1100.png)
*Opening an invitation link at 1100 px: the tour card (outlined) covers the start of the join instructions.*

![A phone-width view where the tour card covers the top of the invitation form.](2026-12-23-full-review/ho-06-tour-over-invitation-390.png)
*At 390 px the card hides the first line of the instructions entirely.*

Falls short of: Nielsen H8 Aesthetic and minimalist design; ISO 9241-110 suitability for the user's tasks; Nielsen H3 User control and freedom.

- **A: Hold the tour until the invitation is dealt with** (S). With an invitation in the address, start the tour after the recovery codes are kept (or Settings is closed). **Recommended.**
- **B: Offer the tour as the last step of joining** (S). After “I’ve kept them”, a line “Take the one-minute tour” starts it; no automatic start on an invitation visit.

#### HO-07 · P3 · interaction: Sign-in and join errors are a plain line above the form: not at the field, not styled as an error, and they don't say what to do next

*Hosted: sign-in.* Met at: join from an invitation and sign in again: second device: sign in without the passkey. Pressing “Make a passkey and join” with no name writes “Give your name first.” above the paragraph, in the same ink and size as “Welcome, Hazel. Your passkey is made.”; the field is not marked (no aria-invalid, no link to the message) and focus stays on the button. Signing in on a device that holds no passkey ends in “The passkey was cancelled or timed out.”, which is true of the browser's sheet but leaves a person on a new laptop with no next step (the recovery code is folded away below). Enter in the name or recovery-code box does nothing, because neither is a form.

![The join form with Give your name first written above the introduction and the empty Your name field outlined.](2026-12-23-full-review/ho-07-name-error-not-at-field-1100.png)
*No name given: the message (outlined, top) is above the explanation, away from the empty field (outlined), which is not marked.*

![The signed-out Account tab with the line The passkey was cancelled or timed out outlined.](2026-12-23-full-review/ho-07-passkey-failed-message-1100.png)
*A device with no passkey: the line says what happened, not what to do; the recovery code is folded away.*

Falls short of: Nielsen H9 Help users recognise, diagnose and recover from errors; WCAG 2.2 3.3.3 Error Suggestion (AA); WCAG 2.2 1.3.1 Info and Relationships (A); GOV.UK Design System: error message under the field; ISO 9241-110 use error robustness.

- **A: Use the form pattern the app's own standard names** (S). Message under its field with aria-describedby and aria-invalid, focus moved to the field, an error colour and icon; make each a form so Enter submits.
- **B: Rewrite the passkey failure to lead somewhere** (S). “No passkey was used. If this device doesn’t have yours, sign in with a recovery code, then add a passkey here.” and open the recovery-code section with it.
- **C: Both** (S). A and B together; they touch the same few lines. **Recommended.**

#### HO-08 · P3 · workflow · needs the owner: A dead invitation link still shows the join form; a damaged one does nothing at all

*Hosted: sign-up.* Met at: join from an invitation and sign in again: first visit: open the invitation link. Opening a link that has been used, revoked or has expired shows “You’ve been invited to Write_On” and asks for a name; only after typing it and pressing the button does the person learn the invitation is dead. A link cut short in an email (“#invite=” with part of the token) opens the plain editor with no message and leaves the fragment in the address bar, so the person has no idea an invitation was involved. Option B adds a server route that answers whether a token is live.

![The join form shown for an invitation link that has already been used.](2026-12-23-full-review/ho-08-used-invitation-still-asks-1100.png)
*A link that was used an hour earlier: the page still says “You’ve been invited” and asks for a name (outlined).*

Falls short of: Nielsen H1 Visibility of system status; Nielsen H5 Error prevention; Nielsen H9 Help users recognise, diagnose and recover from errors.

- **A: Say a damaged link is damaged** (S). A fragment that starts #invite= but isn't a whole token opens the Account tab with “This invitation link is incomplete. Ask for it again.” **Recommended.**
- **B: Check the invitation on arrival** (M). Ask the server whether the token is live before showing the form, and show the dead-link message at once. Needs a new route that answers for a token, so it changes what the page sends.
- **C: Promise less in the opening line** (S). Until the server has accepted the token, the form says “Join Write_On with your invitation” rather than “You’ve been invited”.

#### HO-09 · P3 · interaction · needs the owner: Passkeys are listed as “Passkey 1”, “Passkey 2” with dates, so the writer can't tell which one they are removing

*Hosted: account.* Met at: look after the account: remove a lost device's passkey. After adding a second passkey the list reads “Passkey 1: made 23 Dec 2026; not used yet” and “Passkey 2: made 23 Dec 2026; not used yet”, each with Remove. Nothing says which is the laptop, the phone or the password manager, or which one signed in this session, and the confirmation (“The device that holds it won’t sign you in any more”) doesn't name it either. A writer clearing out a lost phone's passkey has to guess, and a wrong guess removes the one they are using. Every option stores something new with a passkey or a session.

![The Passkeys list with Passkey 1 and Passkey 2, each made 23 Dec 2026 and not used yet, each with a Remove button.](2026-12-23-full-review/ho-09-passkeys-unnamed-1100.png)
*Two passkeys made the same day (outlined): nothing distinguishes them but a number.*

Falls short of: Nielsen H6 Recognition rather than recall; Nielsen H5 Error prevention; Nielsen H2 Match between system and the real world.

- **A: Mark the one in use** (S). Label the passkey this session signed in with “this device, in use now” so the other is found by elimination. Needs the session to remember its credential.
- **B: Let the writer name each passkey** (M). A name asked for when one is added (“MacBook”, “1Password”), editable in the list. Stores a label with each passkey. **Recommended.**
- **C: Name it from what the browser reports** (M). Store the authenticator's kind and transports at registration and show “Built into this device” or “Security key or phone”.

#### HO-10 · P3 · interaction: The final “Delete the account” button is disabled without looking it or saying why

*Hosted: account.* Met at: look after the account: delete the account. In the confirmation the accent button stays disabled until the typed name matches exactly, capitals included (“hazel marsh” for “Hazel Marsh” does not count). Disabled, it keeps its full colour and a pointer cursor (opacity 1, same background), so clicking it simply does nothing, and no text says the name doesn't match yet. The name to type is not shown in the box; the label says “as it shows here”, and it shows at the top of the panel, out of sight.

![The delete-account confirmation with hazel marsh typed and a full-colour Delete the account button outlined.](2026-12-23-full-review/ho-10-delete-button-disabled-no-reason-1100.png)
*The name typed in lower case: the button (outlined) is disabled but looks ready, and nothing says why it does nothing.*

Falls short of: GOV.UK Design System: no disabled button without its reason; Nielsen H1 Visibility of system status; WCAG 2.2 3.3.2 Labels or Instructions (A); Nielsen H6 Recognition rather than recall.

- **A: Leave the button enabled and answer the click** (S). Pressing it with a wrong name puts “Type your name exactly as it shows: Hazel Marsh” under the field (the message exists already as confirm_required).
- **B: Show the name to type and the mismatch as it is typed** (S). The label reads “Type Hazel Marsh to confirm”, a line under the field says “Doesn’t match yet”, and the disabled button looks disabled. **Recommended.**
- **C: Compare without case** (S). Accept the name whatever its capitals; with A or B.

#### HO-11 · P3 · trust: The account-deletion text never says the writer's published pages and @name go too

*Hosted: account.* Met at: look after the account: delete the account. The section and its confirmation list what is deleted as “your account, your passkeys and every draft and version on the server”. Deleting also takes every published page, the index and the feed offline at once (their addresses answer 404 the moment the button is pressed), which for a writer with readers is the largest consequence and the one not mentioned. The line afterwards (“Your account is deleted, with its drafts on the server”) leaves it out as well. Whether the @name can then be claimed by someone else is not said anywhere.

![The Deleting the account section, its paragraph outlined.](2026-12-23-full-review/ho-11-delete-text-omits-pages-1100.png)
*The only description of what deletion removes (outlined): no mention of published pages, the index, the feed or the @name.*

Falls short of: Nielsen H5 Error prevention; ISO 9241-110 self-descriptiveness; Nielsen H1 Visibility of system status.

- **A: Name the pages in the text and the confirmation** (S). “…every draft and version on the server, and your 3 published pages, your index and its feed: their addresses stop working at once.” with the count from the list the page already has.
- **B: Offer the export in the same breath** (S). A plus “Export everything first” as a link inside the confirmation, since the export holds the pages and their images. **Recommended.**
- **C: Say what becomes of the @name** (S). Add whether the @name is kept back or freed; needs the owner to confirm the rule the server follows.

#### HO-12 · P3 · workflow: Publish… always opens on “Your blog (Ghost)”, even for a writer whose draft is already a Write_On page

*Hosted: publishing.* Met at: publish a piece as a Write_On page and look after it: every visit: open Publish for a published draft. On the hosted app the dialog has three tabs and opens on the first, Ghost's set-up form, every time: also when the open draft is live as a Write_On page, and for a writer who has an @name and has never connected a blog. Reaching the page's address, Publish again or Unpublish therefore costs an extra click on each visit, past a form asking for a Blog URL and an Admin API key. The button's tooltip (“Publish to your blog or LinkedIn”) doesn't mention the third place at all.

![The Publish dialog open on Your blog (Ghost), with post details and Ghost admin connection fields.](2026-12-23-full-review/ho-12-publish-opens-on-ghost-1100.png)
*Signed in on the hosted app: Publish… opens on Ghost's form (tab outlined); Write_On page is the third tab.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks; Nielsen H4 Consistency and standards.

- **A: Open where this draft is published** (S). If the open draft has a Write_On page, or the writer has an @name and no blog connection, open on Write_On page; otherwise as now. Name all three in the tooltip. **Recommended.**
- **B: Remember the last tab used** (S). Open on the tab last used on this device.
- **C: Put Write_On page first on the hosted app** (S). Signed in on the hosted app, its own destination leads the tab list.

#### HO-13 · P3 · workflow: Before the first Publish the dialog doesn't show the address or title the page will get

*Hosted: publishing.* Met at: publish a piece as a Write_On page and look after it: first visit: publish a draft. The first press of Publish claims the @name and makes the page public in one step, at an address made from the draft's title that the writer has not been shown. A draft whose first line is a paragraph rather than a heading goes out as “Untitled” at /@name/untitled; the writer finds out from the address row afterwards, and “Change this page’s address” appears only once the page is already public. Nothing can be checked before readers could see it.

![The Write_On page tab before publishing, with an @name typed and the line Not published outlined.](2026-12-23-full-review/ho-13-no-address-before-publish-1100.png)
*About to publish for the first time: the status line (outlined) says the draft will become public, but not where or under what title.*

![The same tab after publishing, showing the address ending in untitled.](2026-12-23-full-review/ho-13-untitled-address-after-publish-1100.png)
*One click later it is public as /@hazel/untitled (outlined).*

Falls short of: Nielsen H5 Error prevention; Nielsen H1 Visibility of system status; ISO 9241-110 self-descriptiveness.

- **A: Show the address before publishing, and let it be edited** (S). Under the @name: “Will be published at …/@hazel/what-a-damp-wall-is-telling-you” with the last part editable, using the same rule and messages as Change this page’s address. **Recommended.**
- **B: Stop an untitled page** (S). With no title, Publish says “Give the draft a title first: it becomes the page’s heading and address” instead of publishing “Untitled”.
- **C: A private preview first** (M). See HE-04: a look at the page as a reader will see it, before it is public.

#### HO-14 · P3 · surface: A reader who follows an unpublished or mistyped address gets the bare word “Gone” or “Not found”

*Hosted: published page.* Met at: read a published page: follow a link to a page that was taken down. The 410 and 404 answers for writers' pages are plain text: one word in the browser's default monospace, no title (the tab shows the address), no language, no heading, and no way on to the writer's index or anywhere else. The app tells the writer “its address answers ‘gone’ until you publish again”, but a reader arriving from a shared link can't tell a taken-down piece from a broken site. The measuring script reports structure.no-h1, structure.page-title and structure.lang on these pages; no journey looks at them beyond the status code.

![An empty white page with the single word Gone in the top left corner.](2026-12-23-full-review/ho-14-gone-page-bare-1100.png)
*An unpublished page as a reader meets it at 1100 px: the word “Gone” (outlined) and nothing else.*

![A phone-width white page with only the word Gone.](2026-12-23-full-review/ho-14-gone-page-bare-390.png)
*The same on a phone.*

![An empty white page with the words Not found in the top left corner.](2026-12-23-full-review/ho-14-not-found-page-bare-1100.png)
*A mistyped address: “Not found”.*

Falls short of: Nielsen H9 Help users recognise, diagnose and recover from errors; WCAG 2.2 2.4.2 Page Titled (A); WCAG 2.2 3.1.1 Language of Page (A); Nielsen H4 Consistency and standards.

- **A: A small page in the pages' own typography** (S). “This page has been taken down by its writer.” or “There’s no page at this address.”, with a title, lang and, when the writer's index is on, a link to it. Same no-script template as the pages. **Recommended.**
- **B: Send a taken-down page's readers to the index** (S). When the writer's index is on, the 410 page leads with “More from @hazel”. With A.

#### HO-15 · P3 · trust · needs the owner: “Ready… AI works on every device” is said of a key that was never tried

*Hosted: AI keys.* Met at: store an AI key on the account: save a key. Save to your account checks only the key's shape (8 to 1,000 characters, no spaces). Any such string, here “not-a-working-key-at-all”, is answered with a tick and “Ready: your Anthropic key is kept on your account, so AI works on every device you sign in on. Nothing else to do.” The key box then disappears, so the writer first learns the key is wrong when a Lab request fails later, on whichever device they are using. Option B makes the server call the AI provider when a key is saved.

![Settings, Suggestions and AI, with a tick and the line Ready: your Anthropic key is kept on your account, outlined.](2026-12-23-full-review/ho-15-ai-key-ready-untested-1100.png)
*A made-up key, saved: the panel says “Ready… AI works on every device” (outlined).*

Falls short of: Nielsen H1 Visibility of system status; ISO 9241-110 self-descriptiveness; Nielsen H9 Help users recognise, diagnose and recover from errors.

- **A: Say only what is known** (S). “Saved to your account. Not tried yet: Load models checks it.” until a call through the relay has succeeded; then “Ready”. **Recommended.**
- **B: Try the key on save** (M). After storing, the server lists the provider's models once with it and the line says “Ready” or “Anthropic refused this key”. Sends a request to the provider at save time, which nothing does today.
- **C: Keep the last failure in the panel** (S). When a relayed call is refused for the key, the panel shows “Anthropic refused this key on 23 Dec” with Replace key… beside it.

#### HO-16 · P3 · surface: At 200% zoom the Account tab is three lines tall, and the tab itself is off-screen in the tab strip

*Hosted: account.* At 640 × 400 px (a 1280 px laptop at 200%) the Settings header, the tab strip and the footer take 210 of the 400 px, leaving a 190 px window onto an account panel that is 1,020 px tall: about three lines at a time. Account is the last of nine tabs in a strip that scrolls sideways with no cue that there is more (the strip ends mid-word at “Sho”); the same is true at 390 px, where only four tabs show. Nothing overflows sideways, so the layout specs pass; the height left for the content is what they don't measure. Overlaps the Settings dialog in general; recorded here because the account is its tallest tab.

![The Settings dialog at 200 percent zoom, with a narrow band of the Account panel outlined between the tab strip and the Close button.](2026-12-23-full-review/ho-16-account-200-percent-zoom-640.png)
*640 × 400 px: the outlined band is all that shows of the account; the tab strip is cut at “Sho” with Account out of sight.*

Falls short of: WCAG 2.2 1.4.10 Reflow (AA); WCAG 2.2 1.4.4 Resize Text (AA); Nielsen H6 Recognition rather than recall.

- **A: Let the header and footer scroll with the content when the window is short** (S). Below about 500 px of height the dialog's header and Close row stop being fixed, which gives the panel the whole window. **Recommended.**
- **B: Show that the tab strip continues** (S). A fade and chevron at the strip's cut edge, and scroll the selected tab into view when Settings opens at Account.
- **C: Give the account its own place on small screens** (M). On phones and short windows, More › Account opens the account as a full-height sheet without the other eight tabs.

#### HO-17 · P4 · surface: Links in Publish › Write_On page come in three styles

*Hosted: publishing.* In one panel the page's address is set in ink, the index address and “RSS feed” in the browser's default blue (rgb(0, 0, 238) in the light theme, the browser's pale violet in the dark ones), and the addresses in “Your pages” in the app's accent. The index and feed links have simply been left unstyled. The contrast specs pass because browser blue is legible; nothing checks that links in one place look alike.

![The foot of the Write_On page tab with a blue index address and RSS feed link above orange page addresses.](2026-12-23-full-review/ho-17-three-link-styles-1100.png)
*Browser-blue index and feed links directly above accent-coloured page links (both outlined); the page's own address, higher up, is a third colour.*

Falls short of: Nielsen H4 Consistency and standards; Nielsen H8 Aesthetic and minimalist design.

- **A: One link style for the panel** (S). Give #pageAddressLink, #pageIndexLink and #pageFeedLink the accent link style the list already uses. **Recommended.**
- **B: Shorten what the links say** (S). With A, show addresses without the scheme and host repeated on every row (“@hazel/what-a-damp-wall…”), each still copying and opening the whole address.

### A drawing canvas: proposals

#### DR-01 · E · workflow · needs the owner: Which canvas to build on: Excalidraw, tldraw or our own

*Drawing: which engine.* Measured on 23 December 2026. tldraw 5.7 is out: its licence forbids production use without a key, the canvas disappears after about five seconds from file:// without one, and it tries to send the page's address to tldraw. Excalidraw 0.18 is MIT, runs with nothing fetched once its fonts are served locally, and its SVG can carry its own scene; but it needs React and a bundler, is 423 KB gzip to first open as a separate bundle (4.9 to 8.5 MB if put inside write_on.html, which is 4.2 MB today), and its canvases have no accessible names. rough.js with perfect-freehand (the hand-drawn look both use underneath) is 11 KB gzip, MIT, no React. Any choice is a new shipped dependency, and A relaxes "one file".

![Mock-up: the drawing place, in Write_On's colours and lettering whichever engine is underneath.](2026-12-23-full-review/dr-02-drawing-place-1280.png)
*Mock-up: the drawing place, in Write_On's colours and lettering whichever engine is underneath.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks.

- **A: Excalidraw as a bundle beside the page** (L). Loaded only when a drawing is opened, from the app's own files, in the desktop app, the hosted app and the iPad PWA. The bare write_on.html and the Scriptable build show drawings and say where they can be edited. Keeps "nothing from the network"; relaxes "one file". Adds React and esbuild to the build. **Recommended.**
- **B: Our own small canvas on rough.js and perfect-freehand** (L). Pen, box, ellipse, arrow, text, select and undo, written here as gated modules. In every build, in the one file. Several slices, and it will never have Excalidraw's depth (arrows that stay attached, alignment, libraries).
- **C: Excalidraw inside write_on.html** (L). Everything in the one file: the page more than doubles for everyone, drawing or not.

#### DR-02 · E · workflow: A figure drawn inside a piece

*Drawing: figures.* Mock-ups of the first use: Tools › Insert › Drawing… opens a drawing place; Done puts the figure in the text where an image would go, with a caption; "Edit drawing" reopens it. It exports as SVG in HTML and published pages and as PNG in Word and LaTeX.

![Mock-up: a figure in the text, selected, with where it is inserted from and how it is stored (1 to 4).](2026-12-23-full-review/dr-01-figure-in-a-piece-1280.png)
*Mock-up: a figure in the text, selected, with where it is inserted from and how it is stored (1 to 4).*

![Mock-up: the drawing place it opens (1 to 3).](2026-12-23-full-review/dr-02-drawing-place-1280.png)
*Mock-up: the drawing place it opens (1 to 3).*

Falls short of: Nielsen H7 Flexibility and efficiency of use; Nielsen H4 Consistency and standards.

- **A: A place of its own** (M). The draft steps aside for the canvas, as it does for Source; Esc or Done returns with the figure selected. Room to draw on a phone. **Recommended.**
- **B: A dialog over the page** (M). The canvas in a large dialog. Keeps the draft in view on a desktop; cramped on a phone.
- **C: Draw in the page** (L). The figure becomes editable where it sits. Most direct, and the hardest to make work with the caret, selection and touch scrolling.

#### DR-03 · E · workflow · needs the owner: A board for planning a piece

*Drawing: planning.* Mock-up of a fourth view, Board: each paragraph is a card under its heading; dragging a card reorders the draft; arrows, sketches and pinned notes stay on the board. Outline & reorder and Paragraph notes already do the reordering and the one-line notes, in a list.

![Mock-up: the Board view, with one paragraph moved and the change waiting to be applied.](2026-12-23-full-review/dr-03-planning-board-1280.png)
*Mock-up: the Board view, with one paragraph moved and the change waiting to be applied.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; design-review every-addition-costs.

- **A: Cards in Outline & reorder first** (M). Give the existing Outline a card layout in columns by heading, with drag to reorder. No canvas, no new dependency; see whether a free board is still wanted. **Recommended.**
- **B: The Board as drawn** (L). A free canvas of paragraph cards, arrows and notes on the engine chosen in DR-01, stored with the draft and left out of exports.
- **C: A blank board per draft** (M). An Excalidraw canvas kept with the draft, not tied to its paragraphs: a place to think, with nothing to keep in step.

#### DR-04 · E · workflow: Notes by hand on the page, with Apple Pencil

*Drawing: Pencil.* Mock-up for the iPad: in Review, the Pencil circles, underlines and writes in the margin; a finger still scrolls. Marks belong to their paragraph, show in Review only and are never exported. The Lab's "By hand" ink already draws in this manner, in the same three pens.

![Mock-up: Pencil notes on an upright iPad (1 and 2).](2026-12-23-full-review/dr-04-pencil-notes-ipad-820.png)
*Mock-up: Pencil notes on an upright iPad (1 and 2).*

Falls short of: Nielsen H7 Flexibility and efficiency of use; Nielsen H2 Match between system and the real world.

- **A: Our own ink, tied to paragraphs** (L). perfect-freehand strokes (2 KB) stored per paragraph in the draft, in the pens review ink already has. No canvas library needed. **Recommended.**
- **B: One sheet over the page** (M). A single transparent drawing over the whole page. Quicker to build; marks drift from their words when the text above changes.

#### DR-05 · E · workflow · needs the owner: How a drawing is kept in the draft

*Drawing: what is stored.* A draft is one Markdown file, and its images are data inside it (wo-img://). A drawing needs its picture and its editable scene. This changes what the app stores, and on the hosted app what it sends (a draft's images are capped at 24 MiB there).

![Mock-up: note 3 shows the figure as one image reference in the Markdown.](2026-12-23-full-review/dr-01-figure-in-a-piece-1280.png)
*Mock-up: note 3 shows the figure as one image reference in the Markdown.*

Falls short of: Nielsen H4 Consistency and standards; ISO 9241-110 conformity with user expectations.

- **A: One SVG that carries its scene** (M). Stored as an image like any other; the SVG holds the scene, so opening it for editing needs nothing else. Verified with Excalidraw: export, reload, elements restored. A PNG is made at export for Word and LaTeX. **Recommended.**
- **B: The scene as text in the Markdown** (M). A fenced block of scene JSON in the file, drawn when shown (as Obsidian's Excalidraw files do). Readable in a diff; long blocks of JSON in Source view.
- **C: A file beside the draft** (M). A separate .excalidraw file. Breaks "one file per draft" and the browser builds have nowhere to put it.

### Other enhancements: the page

#### EN-01 · E · workflow: Say when the drafts were last backed up, and ask the browser to keep them

*Enhancement: safety of drafts.* In a browser the drafts live in that browser's storage, which the browser may clear. The only backup is a button at the foot of the Library. Nothing says when it was last used, and the page does not ask for persistent storage.

![The only backup control today (outlined), with nothing about when it was last used.](2026-12-23-full-review/en-library-backup-1280.png)
*The only backup control today (outlined), with nothing about when it was last used.*

Falls short of: Nielsen H5 Error prevention; Nielsen H1 Visibility of system status.

- **A: A quiet line and a request** (S). "Last backed up 12 days ago" beside the button, a nudge after a set number of days with unsaved changes, and navigator.storage.persist() at first save. **Recommended.**
- **B: Back up to a folder you choose** (M). In browsers that allow it, pick a folder once and write the zip there each day the drafts change.

#### EN-02 · E · workflow: Save back to the same file in the browser

*Enhancement: files.* In a browser, Save downloads a new copy each time (draft.md, draft (1).md…). Chromium browsers can keep a handle to the opened file and write to it.

![The File menu (outlined): Save and Save as… download a copy in a browser.](2026-12-23-full-review/en-file-menu-1280.png)
*The File menu (outlined): Save and Save as… download a copy in a browser.*

Falls short of: Nielsen H4 Consistency and standards; Nielsen H1 Visibility of system status.

- **A: Use the file handle where the browser has one** (M). Open and Save through the File System Access API in Chromium and Edge; fall back to today's download elsewhere. Say in the nib which file is being saved. **Recommended.**
- **B: Name the download well** (S). Keep downloads, but reuse the opened file's name and say "Saved a copy to Downloads".

#### EN-03 · E · workflow: Open a Word document, and print or save a PDF offline

*Enhancement: files.* Open takes .md and .txt only, though the app writes .docx. PDF is offered only by the hosted app. A writer handed a Word file has to convert it elsewhere; one who wants paper has no Print in the File menu.

![The File menu (outlined): Open is Markdown only, and there is no Print.](2026-12-23-full-review/en-file-menu-1280.png)
*The File menu (outlined): Open is Markdown only, and there is no Print.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks.

- **A: Print… in the File menu** (S). A Print / Save as PDF entry using the existing print stylesheet, in every build.
- **B: Open .docx as well** (M). Read headings, paragraphs, lists, bold, italic, links and footnotes from a .docx into a draft, offline.
- **C: Both** (M). A and B. **Recommended.**

#### EN-04 · E · workflow · needs the owner: Tables and citations

*Enhancement: writing.* The page has headings, lists, quotes, code, maths, images and notes, but no tables and no citations. Both are in Pandoc Markdown, which the notes already follow, and both matter for the reports and papers the LaTeX and Tufte exports are aimed at.

![Insert offers an image and an equation (outlined); no table, no citation.](2026-12-23-full-review/en-insert-menu-1280.png)
*Insert offers an image and an equation (outlined); no table, no citation.*

Falls short of: Nielsen H7 Flexibility and efficiency of use.

- **A: Tables first** (M). Pipe tables shown as a grid, Tab between cells, exported to Word, LaTeX and HTML. **Recommended.**
- **B: Citations first** (M). [@key] with a .bib file kept with the draft, shown as (Author, year), exported as \cite and a reference list.
- **C: Both, tables then citations** (L). Two slices.

#### EN-05 · E · workflow: Read a reviewer's CriticMarkup back in

*Enhancement: review.* File exports the draft as CriticMarkup for a reviewer, but nothing opens the file that comes back. The reviewer's substitutions could arrive as takes, deletions as ghosts and comments as margin notes: the app's own three ideas.

![The File menu (outlined) exports CriticMarkup for review; nothing brings it back.](2026-12-23-full-review/en-file-menu-1280.png)
*The File menu (outlined) exports CriticMarkup for review; nothing brings it back.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; Nielsen H4 Consistency and standards.

- **A: Open CriticMarkup as takes, ghosts and notes** (M). Opening a .md with CriticMarkup offers "Bring in as review": each suggestion becomes a take marked with the reviewer, each deletion a ghost, each comment a margin note. **Recommended.**
- **B: Show it read-only beside the draft** (M). Open the reviewed file in the Time-Lapse compare view against the current draft.

#### EN-06 · E · workflow: Keep the line being written at a steady height in focus mode

*Enhancement: focus.* Focus mode hides the chrome but scrolls like any page, so a long session is written near the bottom edge of the window. Writing apps usually offer typewriter scrolling: the current line held about two-fifths down. Write_On has none.

![Focus mode today.](2026-12-23-full-review/en-focus-mode-1280.png)
*Focus mode today.*

Falls short of: Nielsen H7 Flexibility and efficiency of use; Nielsen H8 Aesthetic and minimalist design.

- **A: Typewriter scrolling in focus mode** (S). On in focus mode, with a switch in Settings › Writing; off when the system asks for reduced motion unless chosen. **Recommended.**
- **B: And dim the other paragraphs** (M). As A, with an option to fade all but the current paragraph or sentence.

### Other enhancements: the desktop app

#### EE-01 · E · workflow · needs the owner: File › Open Recent, and recent files on the Windows taskbar

*Desktop: files.* A writer who keeps drafts as .md files comes back to the same few. A short Open Recent list in the File menu, mirrored in the taskbar icon's jump list, would make the second day one click. It needs the single-instance and open-a-path work of EL-01 and EL-06. Stores file paths on the device.

No screenshot: An idea, not a fault: there is nothing on screen to show yet.

Falls short of: Nielsen H7 Flexibility and efficiency of use; Nielsen H6 Recognition rather than recall.

- **A: In the File menu** (M). Keep the last eight opened or saved paths; File › Open Recent lists them, with Clear. **Recommended.**
- **B: And on the taskbar** (M). As A, and hand them to Windows (app.addRecentDocument) for the jump list.

#### EE-02 · E · interaction · needs the owner: Show the draft's file in its folder from the save status

*Desktop: files.* The status names the file ("report.md") but not where it is, and two files can share a name. Clicking the name could show the full path, with "Show in folder" and "Copy path". Adds a new thing main will do for the page (reveal a file).

No screenshot: An idea, not a fault: there is nothing on screen to show yet.

Falls short of: Nielsen H1 Visibility of system status; Nielsen H6 Recognition rather than recall.

- **A: Path in the status popout** (S). Add the full path and a Show in folder button (shell.showItemInFolder for an approved path) to the nib's popout. **Recommended.**
- **B: Path in the window title too** (S). As A, and put the file name in the window title: "report.md — Quarterly report — Write_On".

#### EE-03 · E · trust · needs the owner: Notice when the file changes on disk

*Desktop: files.* Files kept in a synced folder or a git repository change behind the app. On focus, Write_On could compare the file with what it last read or wrote and offer "report.md changed outside Write_On": load it as a new draft, or keep mine. It fits the app's own idea: the other version becomes a take, not a conflict. Main would read a file again without a dialog.

No screenshot: An idea, not a fault: there is nothing on screen to show yet.

Falls short of: Nielsen H5 Error prevention; Nielsen H1 Visibility of system status.

- **A: Check on focus** (M). Compare modified time and content when the window regains focus; offer Load / Keep mine. **Recommended.**
- **B: Bring the difference in as takes** (L). Changed paragraphs arrive as paragraph takes to flip between.

#### EE-04 · E · interaction · needs the owner: Choose the spelling language

*Desktop: spellcheck.* The spellchecker takes the system's language (en-US on the test machine, with 57 available) and the app offers no choice, so someone on a US-English system writing British English, or writing in two languages, gets the wrong red underlines. Stores a preference; with EL-18, decides which dictionaries are fetched or shipped.

No screenshot: An idea, not a fault: there is nothing on screen to show yet.

Falls short of: Nielsen H7 Flexibility and efficiency of use; ISO 9241-110 suitability for the user's tasks.

- **A: A language list beside the Spellcheck switch** (S). Settings › Writing: pick one or more languages (session.setSpellCheckerLanguages), kept in window-prefs.json. **Recommended.**
- **B: Per draft** (M). As A, with a draft able to override it.

#### EE-05 · E · surface: Today's word goal on the taskbar icon

*Desktop: window.* Keep Writing already has a daily goal and a 2 px bar in the page. The desktop app could show the same progress on its taskbar icon (and the dock badge elsewhere), visible while writing in full screen or with the window behind others, and off unless the goal bar is on.

No screenshot: An idea, not a fault: there is nothing on screen to show yet.

Falls short of: Nielsen H1 Visibility of system status; ISO 9241-110 user engagement.

- **A: Progress on the icon** (S). Send the goal's fraction to the window's progress bar (setProgressBar) when the goal bar setting is on; clear it when the goal is met. **Recommended.**
- **B: And a quiet mark when the chain is kept** (S). As A, with a small overlay tick for the rest of the day once the goal is reached.

### Other enhancements: the hosted app

#### HE-01 · E · workflow: Say when a published page is behind its draft

*Hosted: publishing.* Not a fault: an idea. After an edit the tab still reads “Published 23 December 2026. It changes only when you publish again.”, which is accurate but leaves the writer to remember whether they have edited since. The page could say “Your draft has changed since” (the sync already knows each version), and the Library could mark drafts that are live.

![The Write_On page tab with the Published status line outlined.](2026-12-23-full-review/he-01-published-status-1100.png)
*Where it would go: the status line (outlined) under “A page of this draft”.*

Falls short of: Nielsen H1 Visibility of system status; Nielsen H6 Recognition rather than recall.

- **A: A line in the Publish tab** (S). “Published 23 December. The draft has changed since: Publish again to update the page.” when the draft's text differs from what was sent. **Recommended.**
- **B: A “Published” mark in the Library too** (M). A small mark on each live draft's row, hollow when the page is behind the draft, opening Publish at Write_On page.

#### HE-02 · E · workflow · needs the owner: Let a page carry the writer's name, not only the @name

*Hosted: published page.* Not a fault: an idea. A reader sees “@hazel · 23 December 2026” above a piece and an index whose only heading is “@hazel”; the name the writer gave when joining (“Hazel Marsh”) appears nowhere public, and there is nowhere to say one line about who is writing. A display name and an optional one-line description would make the index a home page and the byline a byline. Stores a new field with the account and publishes it.

![A published page at desktop width with the byline @hazel and date outlined.](2026-12-23-full-review/he-02-reader-byline-light-1100.png)
*Where it would go: the byline (outlined) reads only “@hazel”.*

![A writer's index page headed @hazel, listing one piece.](2026-12-23-full-review/he-02-index-handle-only-1100.png)
*The index's heading (outlined) is the @name alone.*

![The published page in its dark colours at desktop width.](2026-12-23-full-review/he-02-reader-byline-dark-1100.png)
*The same page for a reader whose device is set dark.*

![The published page in its dark colours at phone width.](2026-12-23-full-review/he-02-reader-byline-dark-390.png)
*And on a phone, dark.*

Falls short of: Nielsen H2 Match between system and the real world; ISO 9241-110 user engagement.

- **A: A display name for pages** (M). A “Name on your pages” field beside the typeface choice (empty: the @name, as now), shown in the byline, the index heading, the feed's title and the page's author metadata. **Recommended.**
- **B: Name plus one line about the writer** (M). A plus an optional sentence under the index heading and in the feed's description.

#### HE-03 · E · workflow: Give shared links a proper preview

*Hosted: published page.* Not a fault: an idea. A page's head holds a title and nothing else: no description, no author, no Open Graph tags, and no link to the writer's feed (the index has one, the pages don't). Pasted into a chat or a social post, the link shows as a bare address or title. The server already works out each page's opening line for the index and the feed; the same line would serve as the description.

![A published page at desktop width.](2026-12-23-full-review/he-03-reader-page-head-1100.png)
*The page a link preview would be made from: only its title is offered to the service making the preview.*

Falls short of: Nielsen H4 Consistency and standards; ISO 9241-110 conformity with user expectations.

- **A: Description, author and feed link in the head** (S). meta description and og:title, og:description, og:type=article, article:published_time, plus rel=alternate to the feed when the index is on. No script, no outside request. **Recommended.**
- **B: A preview image too** (M). og:image from the page's first image when it has one.

#### HE-04 · E · workflow · needs the owner: See the page as a reader will, before it is public

*Hosted: publishing.* Not a fault: an idea. Publish is the first moment the writer sees their piece in the page's typography, with its notes in the margin and their chosen typeface, and by then it is public. A private preview would let them catch a missing title, an oversized image or a note in the wrong place first, and would give the typeface choice something real to be judged on. Option A sends the draft to the server before the writer publishes; option B adds the pages' stylesheet to the built page.

![The foot of the Write_On page tab with the Publish again button outlined.](2026-12-23-full-review/he-04-no-preview-before-publish-1100.png)
*Where it would go: beside Publish / Publish again (outlined).*

Falls short of: Nielsen H5 Error prevention; Nielsen H3 User control and freedom.

- **A: A “Preview” button beside Publish** (M). Opens the page the server would make, for the signed-in writer only, at an address that answers no one else. Sends the draft's HTML to the server before publishing.
- **B: A preview built in the page itself** (M). Render the page's HTML and stylesheet into a sandboxed frame in the dialog, with nothing sent. Needs the page's stylesheet shipped in the app. **Recommended.**

#### HE-05 · E · workflow: Download or print the recovery codes, not only copy them

*Hosted: sign-up.* Not a fault: an idea. The ten codes are shown once with “Copy the codes” and “I’ve kept them”. A writer without a password manager has the clipboard and nothing else: one more copy elsewhere and the codes are gone. A text file to download (and a print view) gives them something that lasts, at the one moment it can be offered.

![The recovery codes view with ten codes, Copy the codes and I’ve kept them.](2026-12-23-full-review/he-05-recovery-codes-1100.png)
*Where it would go: beside “Copy the codes” (outlined).*

Falls short of: Nielsen H5 Error prevention; Nielsen H7 Flexibility and efficiency of use.

- **A: “Download as a text file” beside Copy** (S). A file named for the site and the writer, made in the page; nothing is stored or sent. **Recommended.**
- **B: Print as well** (S). A plus a print style that prints only the codes and where they are for.

#### HE-06 · E · workflow: Show what the account holds, and let the writer sync now

*Hosted: sync.* Not a fault: an idea. Sync status is in good shape: the nib turns red with “Offline: changes waiting” or “Signed out: not syncing”, and the account says “synced at 12:05”. What a cautious writer still can't see is what is on the server (how many drafts, how many pages) or ask for a sync before closing the laptop. One line and one button would answer “is my work safe there?” without opening anything else.

![The top of the Account tab with the line Signed in as Hazel Marsh, synced at 12:05, outlined.](2026-12-23-full-review/he-06-sync-line-1100.png)
*Where it would go: the “Signed in as … · synced at” line (outlined).*

Falls short of: Nielsen H1 Visibility of system status; Nielsen H3 User control and freedom.

- **A: “Sync now” and a count** (S). “Signed in as Hazel Marsh · 14 drafts on the server · synced at 12:05” with a Sync now button; the count comes from the list the sync already fetches. **Recommended.**
- **B: Say “On this device only” on drafts not yet sent** (M). A plus a quiet mark in the Library on any draft the server doesn't have yet.

## Ranked slices

Most valuable first. Each is one pull request unless its size says otherwise.

| # | Slice | Label | Findings |
|---:|---|---|---|
| 1 | The desktop app keeps one copy running and never loses the last words | design | EL-01, EL-07 |
| 2 | The desktop app tells the truth about the file | design | EL-02, EL-03, EL-04, EL-05 |
| 3 | Takes and Overflow do not damage or lose words | routine | ED-01, ED-02, ED-05 |
| 4 | A published page can always be taken down, and the account says what happened where it was asked | design | HO-01, HO-02, HO-03, HO-10, HO-11 |
| 5 | A published page's notes open by keyboard and screen reader | routine | HO-04, HO-14 |
| 6 | Typing stays quick in a long draft | routine | ED-03 |
| 7 | A new draft starts with its name | routine | ED-04 |
| 8 | The page for keyboard and screen reader: one stop, named handles, real headings, a real radio group | routine | ED-07, ED-08, ED-09 |
| 9 | Touch sizes on phone and tablet, and what the tablet bar shows | routine | ED-10, ED-11, ED-17, ED-12 |
| 10 | Publish says what it needs in a writer's words | routine | ED-06, ED-15 |
| 11 | One set of menus on the desktop, with the app's own Undo | design | EL-10, EL-11, EL-13, EL-16, EL-09 |
| 12 | The desktop window behaves like a desktop window | design | EL-06, EL-08, EL-12, EL-14, EL-15, EL-17, EL-18, EL-19 |
| 13 | Arriving at the hosted app: sign-in in sight, the invitation first, errors at the field | design | HO-05, HO-06, HO-07, HO-08, HO-09, HO-15, HO-16 |
| 14 | Publish opens where the draft was published, and shows the address first | routine | HO-12, HO-13, HO-17 |
| 15 | Top bar and right-click menu: larger words, fewer entries | routine | ED-13, ED-16 |
| 16 | Drawing: decide the engine and what is stored, then figures | design | DR-01, DR-05, DR-02 |
| 17 | Drawing: Pencil notes, then cards in the Outline | design | DR-04, DR-03 |

## The drawing canvas: what was measured

Measured on 23 December 2026 from the npm packages, built with esbuild and run in Chromium with the network blocked.

| | Excalidraw 0.18.1 | tldraw 5.7.0 | rough.js + perfect-freehand |
|---|---|---|---|
| Licence | MIT | tldraw licence: production use needs a key | MIT |
| Needs | React, a bundler | React, a bundler | nothing |
| As a separate bundle, first open | 423 KB gzip, plus 516 KB of fonts | 655 KB gzip, plus fonts and icons | 11 KB gzip |
| Inside `write_on.html` (4.2 MB today) | +4.9 MB trimmed, +8.5 MB whole | +6.6 MB | +32 KB |
| Offline | Yes, once its fonts are served from the app (by default it fetches them from a CDN) | Only with self-hosted assets and a key that covers `file:`; without one the canvas disappeared after about five seconds and it tried to send the page's address to tldraw | Yes |
| Under the hosted app's CSP | Ran and exported with no violation | Ran when self-hosted | Yes |
| Round trip | The exported SVG can carry its scene; reloading it restored the elements | The scene is separate JSON | Ours to define |
| Accessibility | 25 labelled controls; the canvases have no accessible name | Documents WCAG 2.2 AA, keyboard movement between shapes, a live region | Ours to build |

So tldraw is out for the offline page and the desktop app on its licence, not its size. Excalidraw is workable as a bundle beside the page. A canvas of our own is the only one that fits every build and the one-file rule, at the cost of building it. The decisions are DR-01 (engine), DR-02 (figures), DR-03 (board), DR-04 (Pencil) and DR-05 (storage); the mock-ups are with those findings.

Not verified: tldraw's prices (its site was unreachable here); Excalidraw's and tldraw's behaviour with Apple Pencil on an iPad; ES module chunks loaded from `file://`.

## What the scripts reported, and what was dropped

- `audit-page.mjs`: no high findings in any theme. Kept: small text in the top bar (ED-13), small touch targets (ED-10), placeholders as the only help (ED-15). Dropped as false alarms: "no visible main heading" (the draft's title is the heading; but see ED-09), "3 font families" (deliberate: serif page, sans chrome, mono code), loose line spacing of 1.72 (a reading page, by design), and "looks clickable but is not a button" on takes (they are reachable by Alt+[ and Alt+], and open from the keyboard).
- `audit-keyboard.mjs`: its first run met the first-run tour, which rightly holds focus; run again without it, every control was reached and every one showed focus. Kept from the order it recorded: ED-07 and ED-08.
- `lint-source.mjs`: 8 high, 24 medium, 700 low, almost all spacing and font sizes off a scale (138 distinct colours and 44 font sizes across the stylesheets). Not raised as a finding here: stream #189 (page and CSS) already holds that work.
