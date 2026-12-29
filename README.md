# Write_On

**Write_On** is a minimalist, offline-first writing studio built around **alternative control rather than version control**, clean **37signals-style** places and affordances, and one-click export to **Clean Markdown (`.md`)**, **Microsoft Word (`.docx`)**, and **LaTeX (`.tex`)**.

---

## Quick Start

### 1. Standalone Web App (Zero Dependencies)
Open `write_on.html` directly in any modern browser on Windows, macOS, or Linux (double-click or `File -> Open`). Drafts auto-save in browser storage, with a second recovery copy in IndexedDB: if the browser clears or fills localStorage, the newer copy is restored at the next start. If something stored is damaged and can't all be read (the drafts, the settings, the writing log), a copy of it is kept as it was found before anything is saved over it: you are told once, and Settings › Library & backup lists it, to save as a file or delete. It stays on your device.

### 2. Windows Desktop App (`.exe`)
A pre-packaged Windows x64 Electron build lives in:
- Unpacked folder: `dist/Write_On-win32-x64/Write_On.exe`
- Portable archive: `dist/Write_On-win32-x64.zip`

Copy the folder (or unzip the archive) onto a Windows PC and launch **`Write_On.exe`** for native File Open/Save/Export dialogs and CORS-free BYOK AI requests.

Write_On runs as one copy: starting it again brings its window forward. A `.md`, `.markdown` or `.txt` file handed to it ("Open with", a file dropped on `Write_On.exe`, `Write_On.exe chapter.md`) opens as File › Open would. The window comes back where and as large as it was left, and never opens larger than the screen. In full screen (F11), Esc closes what is open, and leaves full screen only when nothing was. Where the toolbar is the title bar (Windows, or with the frame hidden), the bar beside the title drags the window, and 120 px beside the window's buttons are always bare to take hold of. With the frame hidden (Settings › Appearance), Alt brings the menu.

The menu bar (Alt shows it on Windows) has the same commands, names and shortcuts as the page's own menus and palette (Settings › Shortcuts lists the shortcuts): File, Edit, View, Tools and Help, each with access keys, and a tick beside what is on. Edit › Undo and Redo are Write_On's own, as Ctrl+Z and Ctrl+Y are. Help has the tour, the tutorial draft, the shortcuts and About. Ctrl+= and Ctrl+- zoom in and out and Ctrl+0 returns to actual size; each says the level reached ("Zoom 125 %"), and all three are in the palette. With a daily goal and its bar turned on (Settings › Goals & habits), the day's progress also shows on the taskbar icon until the goal is met. Reload and Developer Tools are left out of the packaged app; `Write_On.exe --dev` brings them back ([ADR 0060](docs/adr/0060-one-menu-bar-from-the-command-registry.md)).

A draft opened from or saved to a file says where its words are: "Saved to report.md" once the file is written (Ctrl+S), and "Saved on this device · report.md not updated", with a ● before the window's title, while the file is behind. In a browser and on the iPad, where Write_On can't write the file it was opened from, it says "Saved on this device". A file that can't be opened, saved or exported is said in plain words, and the draft stays safe in the app. After a restart, Save asks once, on the file the draft came from. File › Open Recent lists the last eight files opened or saved (Clear Recent empties it), from the menu bar or the page's File menu (Open recent). The save status's popout says where the file is, with Show in folder; after a restart both that and the look for changes work for a draft whose file is still in Open Recent (it is read, never written without Save). Back at the window after the file changed somewhere else (a synced folder, a git pull), Write_On says so and offers Load or Keep mine: Load brings your draft up to date with the file when the draft had no changes of its own, and opens the file as a new draft beside yours when it had. Opening a file that is already a draft goes to that draft, and asks in the same way if the file has changed. Words typed just before closing are saved on the way out.

Spellcheck uses dictionaries that come with the app: English as written in the United States, the United Kingdom, Australia and Canada, chosen (one or more) beside the Spellcheck switch in Settings › Writing. A right-click on an underlined word offers its suggestions. Nothing is downloaded for it; their source and licences are in `dictionaries/LICENSES.txt`. Help › About Write_On says which version this is, where new versions are published and the licences of what the app ships; the version is at the foot of Settings too. API keys are never kept: a chosen provider's empty key box says so at each start.

On Windows the app looks like a Windows app: the toolbar is the title bar, under Windows' own caption buttons (snap layouts on hover), the chrome is in the system font and takes the system accent, and on Windows 11 the Mica backdrop shows through it. The **System** theme follows Windows' light or dark.

To rebuild from source:
```bash
npm ci
npm run build:html   # Regenerates standalone write_on.html from src/
npm run build:win    # Rebuilds write_on.html + Windows x64 Electron .exe and .zip
npm run build:all    # Also the Windows browser bundle and the iPad builds
```

`npm run serve:ipad` (after `npm run build:ipad`) serves the home-screen app to an iPad on the same network, so it listens on every address of the computer. It and `Start_Write_On_Browser.bat`, which only its own computer can reach, have a small relay for Ghost and LinkedIn that answers only Write_On's own page, opened at an address the server prints (or `localhost`), and connects only to public https addresses.

`write_on.html` is built from `src/`: edit `src/`, never the built file. A copy edited by hand is brought back with `node scripts/import-build.js <copy> --write`.

---

## Learn Write_On

- **A blank page first.** The first time Write_On opens (no drafts stored yet, on this device) it shows an empty draft with the caret in its title, in Write view: type, and the first line names the piece. A sample draft waits in the Library. One line at the foot of the window offers both ways in, "New here? Take the tour · Open the sample draft"; it goes at the first word you type, or by its ×. Typed past and never answered, it is offered at the next two openings as well; taking the tour, opening the sample from it or pressing × ends it for good (kept on this device only). Later, a draft reopens with the caret where you left off (Settings › Writing turns that off), and every theme starts in Write, where nothing is counted or marked, until you choose Edits or Review.
- **A quiet page while you write.** Nothing sits under the line being written: no hint line and no button (Enter makes a paragraph; a click on the empty page under the text types after it). After a couple of seconds of typing the toolbar fades to the draft's title and comes back when you move the mouse, pause, press Esc or open the palette, or, by touch, tap outside the text (Settings › Writing turns that off). Past the first screen the line you are writing keeps clear of the bottom edge. A line holds about 70 characters and follows the text size; Settings › Appearance has Narrow and Wide. Focus mode opens with no notice, shows only the page while you type and dims all but the paragraph you are in. Once there is something to read back, the foot of the draft says how long it is and offers Review, Read aloud and Outline: Review opens the Lab beside the page in one move, and the Lab's "Back to writing" closes it again ([ADR 0068](docs/adr/0068-the-quiet-page-a-resting-bar-line-length-and-review-in-one-move.md)).
- **The text size reaches everything you read.** Raising Settings › Appearance › Text size raises the toolbar's words and, with them, the menus, the popovers, Settings, Publish…, the Library and the Lab's and Overflow's cards: 1 px larger at 20 to 21 px of page text and 2 px at 22 to 23, never smaller. Spelling is checked as you type in Write, Edits and Review, in every theme; the Spellcheck switch in Settings › Writing turns it off.
- **A phone's two bars.** On a phone (640 px and narrower) the top bar is the logo, which is the save status, and the title. The bottom bar is Library, Overflow, Lab, Format and More, evenly spaced; the number of drafts is in the Library button's name for a screen reader. **Publish** is in More, always in view at the foot of its sheet.
- **A phone's Library is mostly drafts.** On a phone (640 px and narrower) the Library's head is one line (Library, the search, + New, a folder button, "•••" and ×), the three lists are a slim switch under it, and each draft is two lines: its title, then its words, the day it was last edited, its takes, "ghosts" and its tags. Recently deleted rows are as short, with Restore and Delete now behind "…". Back up all drafts, Restore from a backup… and when you last backed up are behind "•••", which carries a dot (and says "backup due" to a screen reader) once a backup is due; while a law a week is on, the week's law opens from there too. About nine drafts show at once where two did. Wider than a phone the Library is as it was.
- **The tour of the controls.** Taken from that line, or any time from Tools › Help, More › Help, Settings or the palette, a short tour points at each control in turn: the page and its pen nib, the three views and the Board, the Library (where your drafts are kept), the Lab, Overflow and Sources, Tools (More on a phone or tablet), then File, Publish… and Settings, and how to find any command. Each step names only what is there at that width. Skip tour (or Esc, or a click on the page) ends it. It works by touch and by keyboard, in every theme, offline, on every build; it never opens by itself. On the hosted app a new device counts as a first launch there until signing in brings your drafts, after which the tour is not offered again on it, and an invitation link is dealt with before anything is offered.
- **The tutorial draft, "Learn Write_On by doing".** An ordinary draft of practice text with five short lessons: takes, ghosting, Overflow, the Lab and publishing (ending in an export, so nothing is sent). Each says what to do on this device and how you'll know it worked. Opening it again opens the same draft; it is yours to change, ghost or delete. The Welcome draft stays as it is.
- **Where both are:** Tools › Help (More › Help on a phone), Settings › Writing's "Learn Write_On" row, the palette ("Help: tour of the controls", "Help: open the tutorial draft"), and the tour's last step, which opens the draft.

---

## Places & Keyboard Shortcuts

| Place / Action | Shortcut | Notes |
| :--- | :--- | :--- |
| **+ Take** | `Ctrl+/` | Wrap selected text or word at caret in `{opt1 \|\| opt2}`: a word's or phrase's takes. Straight after a take, it opens that take's list. Once a takes list closes, typing goes on straight after the take, or after the words you kept |
| **+ Paragraph take** | `Ctrl+Shift+/` | Stack full paragraph takes (`:::alt`) |
| **Paragraph actions** | `Alt+Enter` | Opens the menu of the paragraph the caret is in (its handle's menu: takes, ghost, sweep, type, delete); arrows walk it, Esc returns to the caret. The page is one Tab stop: the arrows move between paragraphs, Tab goes on to what follows |
| **Flip Takes Live** | `Alt+[` / `Alt+]` | Cycle takes in context (or hover + `↑`/`↓`) with tactile tick |
| **Keep the take** | `Ctrl+Enter` | Keep the take that is showing (Keep… in the takes, or Keep this take on its right-click menu) |
| **?? Suggestions** | Type `??` in alt popover | Pulls 3 variations offline (built-in rules) or via BYOK AI; each take remembers whether you, AI or the offline rules wrote it |
| **Ghost / Restore** | `Ctrl+Shift+G` | Dim selection or paragraph (`{~~...~~}` / `:::ghost`), excluded from counts & exports |
| **Side note / Margin note** | Palette or right-click | Add a numbered side note (`^[note]`) or a margin note (`[note]{.marginnote}`) at the caret or around the selection; shown in the right margin on a wide screen, inline on a narrow one; click one to edit it. Left out of the Lab, the checks and the counts |
| **Sweep to Overflow** | `Ctrl+Shift+O` | Move selection or block to the Overflow stash. Its other takes and ghosted text go with it, and come back with **Use** or Undo; the card shows the words that were showing and says when it holds more |
| **Overflow Drawer** | `Ctrl+Shift+D` | View, capture, copy, or insert stashed cards. A card's **Delete** shows "Card deleted · Undo", and the card waits 30 days under **Recently deleted** at the foot of Overflow (Restore, Delete now); deleted cards are in no saved file, export or count. The palette's **Overflow: new card and scratch notes** goes straight to the box for a new card and the draft's **Scratch notes** (word ideas, a rough outline). Undo in the page leaves alone notes and cards written since the change it takes back |
| **The Lab Drawer** | `Ctrl+Shift+L` | Spot winding sentences, filler, passive voice & test 10–50% trims (a trim dims its cuts on the page to walk through, never rewrites). A long sentence's card quotes it and lights that sentence; on a phone, choosing a card folds the Lab to that one card over the page, with Next and All. **Ghost these** says how many words it ghosted, with Undo; **Try a shorter take** opens a copy of the sentence to shorten, with Cancel. **Things to verify** lists the draft's numbers, dates, names, quotations and absolutes, each with a tick for checked (kept with the draft) and Show me |
| **Outline & reorder** | `Ctrl+Shift+X` | Tools: the draft's argument on the page, paragraph by paragraph, with reorder controls (the Spine view) |
| **Paragraph notes** | Tools | Beside the page: each paragraph's job, the questions worth asking and your one-line notes |
| **Read aloud** | `Ctrl+Shift+P` | Tools: hear the draft, sentence by sentence, or from the caret's paragraph |
| **Raw Source View** | `Ctrl+U` | Edit the single-file working `.md` format directly |
| **View: Write / Edits / Review** | `Ctrl+.` | Cycle how much markup shows: the text only; your takes and ghosts; everything, the Lab's and checks' findings included. Also the top bar's switch (from 1280 px), the same switch in the More sheet on a phone or tablet, the palette and Midnight blue's three dots. Hiding never removes anything |
| **Help: the tour and the tutorial draft** | Palette | Tools › Help (More › Help on a phone) and Settings › Writing: take the tour of the controls again, or open the tutorial draft (see Learn Write_On) |
| **Sources** | the bar's **Sources** | Source cards: passages from your reading, collected for this essay, in the panel Overflow opens in (two tabs; the arrows move between them). **+ New card** takes the passage, its source (one already here, or a new one: title, author, year, address), a page and a note of your own; cards are grouped by source, and each has Add to essay, Note and, under •••, Edit, Edit source… and Remove (with Undo). **Edit** beside a source's heading changes its title, author, year and address for all its cards (an organisation as author goes in braces: `{The Towpath Review}`); the reference made from it follows, unless you have changed that entry in References…. **Add to essay** puts the passage in as a quotation after the paragraph the caret is in, with its citation on the line below, and makes the source a reference of the draft if it is not one already (two cards from one book cite one entry); Undo takes it out, and a card whose quotation is in the essay says **✓ In the essay** (**Add to essay again** is then under •••). Cards are kept with the draft and synced with a hosted account; they are in no saved file, export, published piece or count (only a quotation you add is), and **Back up all drafts** puts them beside each draft as `<name>.sources.json`; **Restore from a backup…**, beside it at the Library's foot and in Settings › Library & backup, takes that `.zip` (or a draft's `.md` and its `.sources.json` chosen together) and brings each draft back as a new draft with its cards, replacing nothing, with Undo; a `.sources.json` chosen alone adds its cards to the open draft. Also **Sources** in the command palette and the desktop app's View menu |
| **Context Menu** | `Right-Click` | Only what fits where you clicked: on a take its own actions, on ghosted words theirs, on plain text + Take, Ghost, Overflow and the notes; then Cut, Copy and Paste. Formats are on the selection toolbar, the rest in the palette (`Shift+Right-Click` for the browser's or the system's own menu) |
| **Open / Save Working .md** | `Ctrl+O` / `Ctrl+S` | Preserves all takes, ghosts, and Overflow in one `.md` file. In Chrome or Edge on a computer, Save writes back to a file opened here, or chosen with Save as…, until the page is closed or reloaded; a file changed meanwhile is asked about first. Elsewhere Save downloads a copy ([ADR 0078](docs/adr/0078-save-back-to-the-same-file-in-a-browser.md)) |
| **Export Clean Markdown** | `Ctrl+Shift+E` | Exports settled active prose only |

---

## Single-File Working `.md` Format

Write_On stores working state in plain, human-readable Markdown:
- Inline alternatives: `{first phrasing || >second active phrasing || third}`. A take can't hold a `{` or `}` without its pair, a `||`, or a `>` at its start: the takes list says so by the field, the draft keeps the last words it could store, and what was typed goes to Overflow if the list is closed
- Linked alternatives (More › Switch with other choices…): `{#1:he || >she}` and `{#1:his || >her}` switch together, by place, while they have the same number of takes. When the numbers differ (a take was removed from one, say), a choice switches only to the same words and otherwise stays as it is; removing a take never changes what the others show
- Inline ghosted text: `{~~dimmed words~~}`
- Paragraph alternatives: `:::alt` ... `---` ... `:::` (`:::alt [2]` when take 2 is active)
- Ghosted paragraphs: `:::ghost` ... `:::`
- Tufte notes, in Pandoc Markdown ([ADR 0008](docs/adr/0008-notes-in-pandoc-markdown.md)): `^[side note]`, `[margin note]{.marginnote}`, `[opening words]{.newthought}`, and `::: {.fullwidth}` ... `:::` for a full-width block
- Overflow stash: separated below `<!-- overflow -->` (cards separated by `<!-- card -->`; a single card has that line before it; a card that holds a paragraph's other takes or ghosted text starts with `<!-- kept whole -->`, [ADR 0075](docs/adr/0075-an-overflow-card-can-hold-a-whole-paragraph.md))
- Everything else is Markdown's own: `#` to `######` headings (six levels, [ADR 0032](docs/adr/0032-hard-line-breaks-and-headings-4-to-6.md)), `**bold**`, `*italic*`, `***both***` (nested as CommonMark nests them: `**bold *and italic* words**`), `~~struck~~`, `` `code` ``, ```` ```lang ```` fenced code blocks, `> quotes`, `- ` or `* ` bullets, `1. ` numbered items (a list keeps the number it starts at), items nested four spaces a level (Tab and Shift+Tab, three levels), `---` rules, `$maths$`, images and `[links](https://…)` ([ADR 0010](docs/adr/0010-markdown-formats-m2.md)). **Tables** are pipe tables ([ADR 0053](docs/adr/0053-tables-pipe-tables-as-a-block.md)): Tools › Insert › Table, or type a row of pipes (`| Name | Role |`) and press Enter; type in a cell, Tab and Shift+Tab move between cells (Tab in the last adds a row), Enter moves down; rows, columns and a column's alignment are in the block's menu (⋮). A table exports as a real table to Word, LaTeX, HTML, a published page and Ghost. **Citations** are Pandoc's ([ADR 0055](docs/adr/0055-citations-pandoc-syntax-and-bibtex-kept-with-the-draft.md)): put the draft's sources, as BibTeX, in Tools › References… (paste them, or add a `.bib` file; they are kept with the draft and in its `.md`), then cite one with Tools › Insert › Citation… or by typing `[@key]`, `[@key, p. 12]`, `[see @a; @b]`, `[-@key]` or, in running text, `@key`. A citation shows as (Author, year); click it for its reference, its key and locator, or to remove it; one whose key has no reference is underlined, and References… lists them. Markdown keeps the syntax and the BibTeX; LaTeX gets `\citep`/`\citet` and `references.bib` in a zip; Word, HTML, Ghost, a published page and LinkedIn get (Author, year) and a reference list in one author-date style. Also `\*` escapes, `<https://…>` links and code spans of any number of backticks; Markdown from elsewhere opens with its underlined headings, `1)` items, quotes of several paragraphs, `[^1]` footnotes (as side notes) and reference links (as links) ([ADR 0031](docs/adr/0031-markdown-from-elsewhere-escapes-and-standard-nesting.md)). A bare web address becomes a link once the space after it is typed; `Ctrl+Z` straight after takes back just the link. ```` ``` ```` and a language, then Enter, starts a code block; Enter on its empty last line leaves it. **Strikethrough** is on the selection toolbar and the right-click menu (not the touch toolbar). Shift+Enter breaks the line inside a paragraph or quote, stored as a backslash at the line's end (ADR 0032). Typing a block's prefix at the start of a paragraph makes it that block; pasted Markdown becomes its blocks. **Link** (`Ctrl+Shift+K`, the selection toolbar or the right-click menu) links the selected words, or the word at the caret; clicking a link shows its address to open, change or remove, and `Ctrl`/`Cmd`+click opens it. Only web, mail and phone addresses are linked on the page or in an export
- **Figures.** Tools › Insert › Drawing… (also the palette and the phone's More menu) opens a drawing place: the draft steps aside for a canvas of shapes, arrows, freehand and text. Done puts the figure in the text as an image with a caption; clicking it offers **Edit drawing**. The figure is stored in the draft as one SVG that carries its own scene, so it opens again anywhere. Word, LaTeX, published pages and posts sent to Ghost or LinkedIn get a PNG; HTML keeps the SVG. The canvas ships with the desktop app, the hosted app and the iPad home-screen app; the bare `write_on.html` shows figures and says where they are made ([ADR 0044](docs/adr/0044-drawings-excalidraw-as-a-bundle-beside-the-page.md), [ADR 0048](docs/adr/0048-figures-drawn-in-a-piece-in-a-place-of-their-own.md))
- **The Board.** **Board** in the view switch (also Tools › Board… and the palette) opens a free canvas for planning the piece: a column for each heading, a card for each paragraph, and your own arrows, sketches and notes around them. Move a card and the panel says what it would change; **Apply to the draft** reorders the paragraphs (Ctrl+Z in the draft, or Undo on the Board, puts them back). The same cards are a list in the panel, each with Move up, Move down and To column…, so the Board works by keyboard and with a screen reader. **New card** makes a card for a paragraph not written yet: Apply makes it an empty paragraph with the card's line as its note. The board is stored with the draft, follows it between signed-in devices, and is left out of every export, saved file and word count. It opens where the canvas ships (the desktop app, the hosted app, the iPad home-screen app); elsewhere Outline & reorder moves paragraphs and a stored board is kept as it is ([ADR 0052](docs/adr/0052-the-board-a-canvas-of-the-drafts-paragraphs.md))

---

## Exports

Under **File & Export**:
- **Clean Markdown (`.md`)** / **Copy Clean Markdown**
- **Microsoft Word (`.docx`)** — genuine OOXML package generated offline (headings, bold, italic, code, links, blockquotes, bullet & numbered lists)
- **LaTeX (`.tex`)** — clean, compilable `article` document with full special-character escaping; notes become footnotes
- **LaTeX, Tufte book** and **LaTeX, Tufte handout (`.tex`)** — `tufte-book` / `tufte-handout`, with `\sidenote`, `\marginnote`, `\newthought` and the `fullwidth` environment
- **HTML with margin notes (`.html`)** — one self-contained page, notes in the margin (behind a ⊕ toggle on a phone)

Notes go into Word as real footnotes and stay in Pandoc syntax in Markdown.

All clean exports automatically resolve active alternatives and omit ghosted text and Overflow cards.

**Print** (`Ctrl+P`, the palette's Print…): the piece as Write shows it, black on white whatever the theme, notes in the margin, a number at the foot of every page (a one-page piece has none) and, when the piece cites anything, its reference list at the end, as in Word and HTML. Printed from Source, it has what was just typed there.

- **CriticMarkup for review (`.md`)** — the draft with what is still open in it: each alternative as a substitution from the take not chosen to the take showing (`{~~old~>new~~}`), ghosted words as deletions (`{--words--}`), side, margin and paragraph notes as comments (`{>>note<<}`). Accepting every change gives the clean Markdown export. Each piece of your own has a short tag after it (`{>>wo:take 2/2 k3f9x2<<}`), so the file opened again untouched is the draft it was made from, with no notice ([ADR 0092](docs/adr/0092-the-export-tags-the-writers-own-pieces.md)). The file a reviewer sends back, opened or pasted, comes in the same way round: replaced and added words as takes, struck words ghosted, comments as margin notes, with **Take all** and **Refuse all** in the notice that says so (they settle the reviewer's marks and leave your tagged takes and ghosts as they were; in a file with no tags, such as an export from before there were any, your own are among them, and so they are, with a word that says so, where the file was changed in a way that leaves your draft in doubt); a mark that can't be put back exactly is left as typed, and counted there, and a change that would make something else of the text once saved is left for you to do by hand; **Close** only hides the notice, and **Reviewer’s marks** in the command palette (or the desktop app's Tools menu) brings it back; it is a new draft of its own, kept in no file, so saving it leaves the reviewer's file alone ([ADR 0079](docs/adr/0079-a-reviewers-criticmarkup-read-as-takes-ghosts-and-notes.md)).

---

## Themes & Typography

Open **Settings** (gear icon) to switch between:
- **Light, warm paper** / **Dark, warm paper**, with Charter/Georgia Serif or System Sans.
- **Dark, midnight blue:** a navy page (`#070A1E`) with peach ink (`#ECC8B7`) and a violet accent (`#7F79CF`), set in offline-embedded **IBM Plex Mono** (SIL OFL 1.1) at 20 px in a 65-character column; Overflow, the Lab and a word's takes open as 280 px sidebars over the page. A word's takes are a plain list of words and Overflow cards plain text; in focus mode the top left counts the words and characters (or the selection's), a dashed LAB sits at the foot, and small icons turn Write_On's marks on or off, show the Markdown, open the palette and Overflow, and save, open or post to LinkedIn. The sidebar headings are handwritten, in embedded **Caveat** (SIL OFL 1.1). In the takes list the author's takes have a square bullet and suggestions a small robot; clicking the count line also turns the marks on or off. In focus mode LAB opens the Lab as a menu above it, the lenses and then the trims as a row of takes; a take is typed in the takes list's last row, and the rarer actions on a take (Blind A/B, Stash unused takes, Switch with other choices…, Clear suggestions) are on its right-click menu. A take being typed shows on the page as it's typed and becomes a take on Return. Overflow shows only the cards; **· notes** on its hint line (or the palette) brings up the box for a new card and the scratch notes.
- **Light, ivory with red** (`#FFFFF8` & `#B22D2A`) and **Dark, charcoal with rose** (`#161614` & `#D17F7D`), in the Tufte manner, paired with offline-embedded **Alegreya Sans** + **Alegreya Sans SC** small-caps chrome (SIL OFL 1.1), `Source Sans 3`, or `Inter + mono meta`, and quiet **Quiet Dotted Underline** (default), **Paper-Tint Slip**, or **Tufte Superscript Only** alternative indicators.
- **Light, cream with highlighter** (`#FAF6EE`) and **Dark, umber with highlighter** (`#171512`): cream paper, white cards without shadows, ink for the controls and a yellow highlighter (`#FFD75E`) for what is chosen, set in offline-embedded **Inter** (SIL OFL 1.1) for the chrome and the page (ADR 0073).
- **Light, Fizzy white with blue** (`#FFFFFF` & `#1C61D4`) and **Dark, Fizzy navy with blue** (`#0D181D` & `#72ADFB`): Write_On beside a Fizzy board, with navy ink, one blue, nearly square cards, pill buttons and place names as a card's tag, in the same system faces as Fizzy's app (ADR 0073). A link ending `#theme=fizzy` shows the pair for that visit. A change from one theme to another crosses over in about a fifth of a second, and not at all with reduced motion.

---

## Keep Writing

Settings › Writing has a **daily word goal**, off until you set one. Write_On counts the words you add each day, in any draft (a paste counts; cutting never takes words back off), by your local date, and keeps that log on this device only. Switch on a 2 px **progress bar** across the top of the page and, if you like, a short **confetti** shower when the goal is reached (once a day; never when the system asks for reduced motion).

Turn on the **chain calendar** there too, and open it from the word count or the Tools menu. Each month shows a full mark on days you met your goal and a light mark on days you wrote anything. A day is judged against the goal it had, and the log keeps each day's goal with its words. Rest days (Saturday and Sunday unless you change them) are shown and never break the chain. One or two **freeze days** a month carry it over a missed day. Count the chain by day, or as **N days a week**; the calendar shows the current chain and the longest.

---

## Optional BYOK AI Configuration

Open **Settings** (gear icon) to optionally configure **Anthropic (Claude)**, **OpenAI**, **Google Gemini**, **Azure OpenAI** (your own resource's endpoint, a deployment and an API version; the endpoint must be `https://<name>.openai.azure.com` or `https://<name>.cognitiveservices.azure.com`), or **Local Ollama** (`http://localhost:11434`) for `??` phrasing suggestions and Lab AI trims. Credentials are **session-only**: API keys, the Ghost Admin key and LinkedIn tokens are kept in memory for the open tab and never written to storage (**Forget credentials now** clears them at once). **Overflow cards and ghosted text are never transmitted**.

---

## Development and quality control

Write_On uses the quality regime of MUAM, adapted to plain JavaScript: test-first slices, per-function complexity and CRAP gates, coverage floors that only rise, journeys in jsdom, Chromium and Electron, and a proof before merging.

- [`CLAUDE.md`](CLAUDE.md): the working agreement (agents other than Claude: [`AGENTS.md`](AGENTS.md))
- [`docs/QUALITY.md`](docs/QUALITY.md): the gates, and the modules they hold
- [`docs/WORKFLOW.md`](docs/WORKFLOW.md): slices, checks, the proof, CI
- [`docs/adr/`](docs/adr/): decisions

```bash
npm run check          # lint, coverage, gates, coverage floors, jsdom journeys
npm run test:browser   # Chromium journeys
npm run test:electron  # Electron journeys
npm run prove          # everything, the Windows package included, with a proof block
```

---

## Licence

Write_On's own code has no licence for reuse at present: all rights reserved. The third-party parts keep their own licences, named in [`licences/`](licences/), [`drawing/THIRD-PARTY-LICENSES.txt`](drawing/THIRD-PARTY-LICENSES.txt), [`dictionaries/LICENSES.txt`](dictionaries/LICENSES.txt), in the app (the fonts in About, the phrase lists and synonyms in the Lab) and, for npm packages, in their lockfile entries and the packages themselves.
