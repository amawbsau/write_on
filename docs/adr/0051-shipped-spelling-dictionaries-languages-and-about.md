# The desktop app ships its spelling dictionaries, offers their languages, and says what it is

**Status: decided by the owner, 23 December 2026 (EL-18 B, EE-04 A, EL-12 A and EL-14 A on the decisions page of the full review; stream #259, slice D3). The details below that the owner's choices did not settle were decided by Claude in that slice, each marked "(D3)".** Amends [ADR 0003](0003-electron-window-shows-only-the-app.md) (what main reads and stores) and adds to [ADR 0043](0043-one-copy-handed-files-and-the-windows-place.md)'s `window-prefs.json`.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone, and with it the shipped dictionaries, the spelling languages, the version and where new versions are published (decisions on those no longer apply). About remains for the licences of what the page embeds, and so does the line under an empty key box.

## Context

The full review of 23 December 2026 (`docs/reviews/2026-12-23-full-review.md`) found four things about what the desktop app says and fetches:

- **EL-18.** With spellcheck on, Chromium's spellchecker asked Google's download servers (`redirector.gvt1.com`) for a Hunspell dictionary at every start. The page loads nothing from the network; its shell did.
- **EE-04.** The spellchecker took the system's language and offered no other.
- **EL-12.** Nothing said which version this is, or where a newer one is.
- **EL-14.** Settings spoke of "this tab" and "browser storage", and an empty key box after a restart did not say the key had been forgotten on purpose.

## Decisions

### 1. The dictionaries offered are shipped; nothing is fetched (EL-18 B)

`dictionaries/` holds one `.bdic` per language offered, `manifest.json` (each file's language, name, SHA-256, licence and source, the Electron they belong to) and `LICENSES.txt`. Before the app is ready, main copies them into the profile's `Dictionaries` folder, where Chromium's spellchecker looks before it would download (`electron/spelling.js`, `install`): a file of the same name and size is left alone. Main then tells the session to check only languages that are shipped, so a system in another language never causes a request either.

- **Why copy rather than point the session at them (D3):** Electron's only pointer is `setSpellCheckerDictionaryDownloadURL`, which still downloads, over the network stack, and can't read inside `app.asar`. A file already in the profile is what Chromium treats as "have it". The copy is about 450 KB a language, once.
- **Where they sit in the package (D3):** in `app.asar` beside the page, as the drawing bundle does ([ADR 0044](0044-drawings-excalidraw-as-a-bundle-beside-the-page.md)); `scripts/build-win.js` (`SHIPPED`) and `tests/package.test.js` list them, and the package test holds each to the committed file and refuses a dictionary the manifest does not list.
- **They belong to an Electron version.** Chromium names a dictionary by language and version (`en-GB-10-2.bdic`); another Chromium may look for another name and fetch it. `npm run build:dictionaries` (`scripts/build-dictionaries.js`) takes the files from the installed Electron's own `hunspell_dictionaries.zip`, checked against the release's `SHASUMS256.txt`. `tests/spelling.test.js` fails while the manifest names another Electron, and the Electron journey fails if anything is asked of the network at start.
- **macOS** checks spelling with the system's own speller, in the system's languages: the files are unused there and nothing was ever fetched. **Windows** uses its own speller for languages the system has installed and Hunspell for the rest; either way the file is in place. (From Electron's documentation; macOS was not run here. Windows was, on 26 December 2026, by `.github/workflows/windows.yml`: American English is checked by Windows' own speller, British English by the shipped dictionary, and nothing is fetched. The first words after a start can miss their check there, and are marked a moment after the next word.)

### 2. Which dictionaries, and their licences (D3)

Shipped: **English as written in the United States, the United Kingdom, Australia and Canada.** Write_On's own checks (style guides, readability, the thesaurus) are for English, so these are the languages it can stand behind today.

Each was established from its `README_en_*.txt` in Chromium's `chromium/deps/hunspell_dictionaries` at the commit this Electron's Chromium pins (`manifest.json`, `sourceCommit`), read on 23 December 2026:

| File | Source | Licence |
|---|---|---|
| `en-US`, `en-GB`, `en-AU`, `en-CA` (`-10-2.bdic`) | SCOWL 2020.12.07 (wordlist.sourceforge.net), built by its `make-hunspell-dict`; `en-GB` is the "-ise" list | SCOWL's own: "Permission to use, copy, modify, distribute and sell these word lists … is hereby granted without fee, provided that the above copyright notice appears in all copies" (Copyright 2000-2018 Kevin Atkinson), with the notices of the lists it draws on (public domain lists, WordNet, UKACD, Ispell's BSD-style licence), all of which allow redistribution with their notices kept. The words Chromium added (`.dic_delta`) are under its MPL 1.1 / GPL 2.0 / LGPL 2.1 tri-licence. |

`dictionaries/LICENSES.txt` carries each README whole and Chromium's `COPYING`, names the archive and the commit where the word lists (the source of the `.bdic` files) are kept, and ships with the files; About shows it. The files are Chromium's, unchanged.

**The rule for adding a language**, as for fonts (CLAUDE.md, "Boundaries"): read its README in that repository; ship it only if its licence allows redistribution, and with what the licence asks for. Several of Chromium's other dictionaries are GPL-only or have terms of their own: none is shipped until someone has read its README and recorded it here. A language is added by a line in `manifest.json` and `npm run build:dictionaries`.

### 3. The writer chooses the languages (EE-04 A)

Settings › Writing has a list of the shipped languages beside the Spellcheck switch, one or more ticked. Main applies them with `session.setSpellCheckerLanguages` and keeps them as `spellLanguages` in `window-prefs.json`. The bridge gains `spelling()` and `setSpellLanguages(codes)`; main keeps only codes that are shipped, whatever the page sends.

- **A new profile (D3)** starts with the system's language where it is shipped; else the same language's nearest (`en-NZ`, `en-IE` and the rest are checked as `en-GB`; bare `en` as `en-US`); else the first offered (`en-US`).
- **The last language can't be unticked (D3):** spelling is turned off by its switch. With the switch off the list is disabled.
- Opened in a browser or on the iPad the list does not show: the browser checks spelling in its own languages.

### 4. About Write_On (EL-12 A)

Help › About Write_On (a new Help menu) and a button at the foot of Settings open one dialog: the name; in the desktop app the version (also at the foot of Settings) and where new versions are published; the fonts in the page with the SIL Open Font License; and, in the desktop app, the licences of the drawing bundle and of the dictionaries, read by main from the shipped files (`electron/about.js`; the bridge gains `about()`).

- **It is the page's own dialog (D3)**, not Electron's About panel, which can't hold a licence. So it also opens where there is no menu, and the fonts are credited in the browser and on the iPad too.
- **Where new versions are published (D3):** `https://github.com/amawbsau/write_on/releases`. The link opens in the default browser, as every link does (ADR 0003). Write_On never looks there itself (EL-12 B was not chosen).
- **Amended 25 December 2026 (owner decision OQ-28 C, slice Q7): desktop releases are published nowhere yet, so the line leaves About.** That Releases page has none. `RELEASES` in `electron/about.js` is `''`, `about()` answers `releases: ''`, and the page draws "New versions are published at …" and its link only for an https address (`src/desktop-ui.js`, `showReleases`); the markup carries no address of its own. When the owner names a place, giving `RELEASES` that address puts the line and link back: one value. The version, the fonts' licences and the shipped files' licences stay. The Help menu and the foot of Settings never said it.
- **Amended 26 December 2026 (owner decision, issue #188): the Windows app is published on this repository's Releases page.** It replaces OQ-28 C. `RELEASES` is `https://github.com/amawbsau/write_on/releases` again, so About says it and links there. How a release is made and numbered: `docs/RELEASING.md`.

### 5. Words for where it runs, and the forgotten key (EL-14 A)

In the desktop app Settings says "Closing Write_On forgets API, Ghost and LinkedIn secrets" and that credentials "are kept in memory until you close Write_On and are never written to this device" (`src/storage-words.js`, `desktop`). Where keys are session-only (the desktop app, and the page opened as a file or on the iPad), a chosen provider's empty key box has under it "Write_On never keeps keys: type it again each time you start." The first `??` of a session that would have asked a provider but has no key says so once ("The AI was not asked: its key is not typed in.") with "Type the key", which opens Settings at the box. The takes that came are still the offline ones.

- On the hosted app, where an account may keep a key, the line does not show: the words there are that app's own (ADR 0006).
- Nothing about keys is stored: the session-only boundary is unchanged (EL-14 B was not chosen).

## Consequences

- The desktop app's package grows by about 1.8 MB of dictionaries and 175 KB of licence text, and each profile holds a copy of the dictionaries.
- **An Electron upgrade now includes `npm run build:dictionaries`** (it needs `github.com`, `raw.githubusercontent.com` and `chromium.googlesource.com`) and a read of the dictionaries' READMEs if the pinned commit moved.
- A writer whose language is not English gets English underlines until they turn Spellcheck off, where before Chromium would have fetched their language. That is the cost of fetching nothing; a language is added by decision 2's rule.
- `window-prefs.json` holds one more field, `spellLanguages`. A profile from before this has none and starts as a new one does. Chromium's own `Preferences` file in the profile also records the languages, as it always did.
- Dictionaries Chromium downloaded into a profile before this (for a language no longer asked for) stay there unused.
- What ADR 0003 allows main to read grows by its own shipped files under `dictionaries/` and `drawing/THIRD-PARTY-LICENSES.txt`; what it writes, by the copies in the profile's `Dictionaries` folder. The page names none of these paths.

## Amendment, 27 December 2026: the dictionaries' suggestions in the page's right-click menu (fq-08 A)

**Status: decided by the owner, 27 December 2026 (stream #259, slice K2); the detail decided by Claude and easy to undo.**

What the app did: the page's own right-click menu had a place for the dictionary's suggestions and main sent them, but the page stopped each right-click (`preventDefault`), and Chromium looks a word up only for one that is let go on. So `context-menu` never reached main from the draft, and the menu showed the page's own short list of slips (`src/spellcheck.js`), or nothing. The native menu (Shift and a right-click) had no word to offer for either.

- **In the desktop app the page lets a right-click in the draft go on.** Electron draws no menu of its own, so the page's is still the only one. Main sends the word and up to five suggestions as before, and the menu shows them first. Nothing is fetched, no channel is new, `electron/` is unchanged for this.
- **The caret goes back.** Chromium selects the misspelt word as it looks it up; with nothing selected before, the page puts the caret back where the pointer was, so Esc and a key do not type over the word.
- **The native menu is asked for once main has the word pointed at**, or it would offer the last word's suggestions.
- In a browser nothing changes: the page's menu stands in for the browser's, whose suggestions a page cannot read.
- Known limit: words typed in the first moment of a start, before Chromium has read the dictionary, are checked when their paragraph is next typed in.
