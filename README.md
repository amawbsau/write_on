# Write_On

**Write_On** is a minimalist, offline-first writing studio inspired by Jason Fried's personal writing tool — built around **alternative control rather than version control**, clean **37signals-style** places and affordances, and one-click export to **Clean Markdown (`.md`)**, **Microsoft Word (`.docx`)**, and **LaTeX (`.tex`)**.

---

## Quick Start

### 1. Standalone Web App (Zero Dependencies)
Open `write_on.html` directly in any modern browser on Windows, macOS, or Linux (double-click or `File -> Open`). Drafts auto-save locally in browser storage.

### 2. Windows Desktop App (`.exe`)
A pre-packaged Windows x64 Electron build lives in:
- Unpacked folder: `dist/Write_On-win32-x64/Write_On.exe`
- Portable archive: `dist/Write_On-win32-x64.zip`

Copy the folder (or unzip the archive) onto a Windows PC and launch **`Write_On.exe`** for native File Open/Save/Export dialogs and CORS-free BYOK AI requests.

To rebuild from source:
```bash
npm install
npm run build:html   # Regenerates standalone write_on.html
npm run build:win    # Rebuilds write_on.html + Windows x64 Electron .exe and .zip
```

---

## Places & Keyboard Shortcuts

| Place / Action | Shortcut | Notes |
| :--- | :--- | :--- |
| **Inline Alternative** | `Ctrl+/` | Wrap selected text or word at caret in `{opt1 \|\| opt2}` |
| **Paragraph Alternative** | `Ctrl+Shift+/` | Stack full paragraph takes (`:::alt`) |
| **Flip Options Live** | `Alt+[` / `Alt+]` | Cycle alternatives in context (or hover + `↑`/`↓`) with tactile tick |
| **Settle Phrasing** | `Ctrl+Enter` | Flatten an open alternative stack to the chosen option |
| **?? Suggestions** | Type `??` in alt popover | Pulls 3 variations offline (built-in rules) or via BYOK AI |
| **Ghost / Restore** | `Ctrl+Shift+G` | Dim selection or paragraph (`{~~...~~}` / `:::ghost`), excluded from counts & exports |
| **Sweep to Overflow** | `Ctrl+Shift+O` | Move selection or block to the Overflow stash |
| **Overflow Drawer** | `Ctrl+Shift+D` | View, capture, copy, or insert stashed cards |
| **The Lab Drawer** | `Ctrl+Shift+L` | Spot winding sentences, filler, passive voice & test 10–50% trims |
| **Raw Source View** | `Ctrl+U` | Edit the single-file working `.md` format directly |
| **Context Menu** | `Right-Click` | Write_On options + standard Undo/Redo/Cut/Copy/Paste + expandable Browser & System Menu (`Shift+Right-Click` for direct native menu) |
| **Open / Save Working .md** | `Ctrl+O` / `Ctrl+S` | Preserves all alternatives, ghosts, and Overflow in one `.md` file |
| **Export Clean Markdown** | `Ctrl+Shift+E` | Exports settled active prose only |

---

## Single-File Working `.md` Format

Write_On stores working state in plain, human-readable Markdown:
- Inline alternatives: `{first phrasing || >second active phrasing || third}`
- Inline ghosted text: `{~~dimmed words~~}`
- Paragraph alternatives: `:::alt` ... `---` ... `:::` (`:::alt [2]` when take 2 is active)
- Ghosted paragraphs: `:::ghost` ... `:::`
- Overflow stash: separated below `<!-- overflow -->` (cards separated by `<!-- card -->`)

---

## Exports

Under **File & Export**:
- **Clean Markdown (`.md`)** / **Copy Clean Markdown**
- **Microsoft Word (`.docx`)** — genuine OOXML package generated offline (headings, bold, italic, code, blockquotes, bullet & numbered lists)
- **LaTeX (`.tex`)** — clean, compilable `article` document with full special-character escaping

All clean exports automatically resolve active alternatives and omit ghosted text and Overflow cards.

---

## Themes & Typography

Open **Settings** (gear icon) to switch between:
- **37signals Editorial:** `Warm Paper` / `Dark Paper` with Charter/Georgia Serif or System Sans.
- **`gwilym.blog` (Marginalia Tufte Style):** `Marginalia Ivory` (`#FFFFF8` & `#B22D2A` Red Tile) and `Marginalia Dark` (`#161614` & `#D17F7D`), paired with offline-embedded **Alegreya Sans** + **Alegreya Sans SC** small-caps chrome (SIL OFL 1.1), `Source Sans 3`, or `Inter + Mono Meta`, and quiet **Quiet Dotted Underline** (default), **Paper-Tint Slip**, or **Tufte Superscript Only** alternative indicators.

---

## Optional BYOK AI Configuration

Open **Settings** (gear icon) to optionally configure **Anthropic (Claude)**, **OpenAI**, **Google Gemini**, or **Local Ollama** (`http://localhost:11434`) for `??` phrasing suggestions and Lab AI trims. API keys are stored locally in `localStorage`; **Overflow cards and ghosted text are never transmitted**.
