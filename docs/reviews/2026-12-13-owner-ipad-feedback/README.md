# The owner's iPad feedback of 13 December 2026: review and options

A design review for the "UI and polish" stream (#21). The app is unchanged. Each mock-up is CSS and DOM injected into the built `write_on.html` with Playwright, in Chromium at 1180 × 820 (2×). The iPad was emulated with Safari's user agent, `platform` set to `MacIntel` and touch points, so ⌘ labels show. The draft is the starter "Settling Into the Right Words", with the owner's second paragraph: `{Usually || >Frequently || Often} you hesitate over a single {word || turn of phrase || beat}, …`.

U10 already covers the faint count line, the one-line save status and Return in a take, so they are left out here. Every decision recorded in #21 and #22 stands, including "offline synonyms stay" and "nothing removed without asking".

The **now** shots are `now-*.png`. The options are `option-<item><letter>-*.png`, in light unless the name ends in `-midnight`.

Midnight blue at 1180 px shows the takes as its own sidebar: tabs, a plain list and "return adds · esc closes". It has no header, pager, More menu or key line, so items 4, 5a and 5b apply only to the popover (every other theme, and Midnight under 961 px). Items 1 and 3 apply to both.

---

## 1. Paragraph takes aren't readable

**What happens.** Clicking the **Paragraph** tab calls `openBlockAltPopover` (`src/app.js`). When the paragraph has only one version, it **pushes a copy of it** (`blk.variants.push(blk.variants[0])`) and saves. So "Paragraph · 2 takes" means two identical copies. Each copy shows in a `<textarea>` as its raw working Markdown, with the inline takes' `{a || >b || c}` markup. That is why the owner sees no solutions: there are none, just the same paragraph twice. Opening the tab also changes the draft. The page now has a `1/2` paragraph badge, and the Keep button reads `Keep "{Usually || >Frequently…"` (`now-takes-paragraph-light.png`, `-midnight.png`).

**Where it comes from.** Paragraph takes (`:::alt` blocks) were in the app before the slices. Slice 7 kept "Word, Sentence and Paragraph as tabs". 15d added who wrote each take, and U7 made the multi-line rows a grid. Nobody has changed what a paragraph take displays.

**Found alongside.** The **Sentence** tab also rewrites the draft just by being opened: `switchAltGranularityTab('sentence')` commits a new sentence-level alternative. At 820 px tall the paragraph popover runs past the bottom of the window, so its key line is cut off.

**Others.** Google Docs' suggestions and Word's Track Changes show a second version as marked differences in readable text, never as markup. Grammarly shows each change as "old → new". Ulysses and iA Writer keep markup out of any view meant for reading.

**Common to every option:** opening the tab no longer copies the paragraph. With one version, the tab shows it once and offers "Write another version", which starts as an editable copy (`option-1-paragraph-first-open-light.png`).

| Option | What changes | Cost | Removed or hidden |
|---|---|---|---|
| **A (recommended)** Read view | Each take reads as it will print: the inline choices show their showing word, dotted. Words that differ from the showing take are marked, and cut words are struck. **Edit** opens the current textarea, so the markup is still there for anyone who wants it. `option-1a-paragraph-read-light.png`, `-midnight.png` | about 300 lines, including a small gated word-diff module | Nothing: the raw textarea opens on Edit instead of showing at once |
| B Changes only | The showing take in full; each other take as its list of changes ("Frequently → Often · hesitate → stall · truly cut"). Tap one to read it whole. `option-1b-…` | about 350 | Nothing |
| C Markup as pills | The text stays as it is, but each `{…}` becomes a pill "Usually · **Frequently** · Often". `option-1c-…` | about 150 | Nothing; but two takes still read alike, and it doesn't answer "no solutions" |

## 2. File and Publish… are too strong

**What it is.** Slice 3 (mockup 1) set the top bar's order and made File the one outline button and **Publish… the one accent button, at the far right**. Midnight draws Publish… as a dashed accent outline. On the iPad, every other control in the bar (Lab, Overflow, Source, Tools) is a quiet ghost button (`now-topbar-*.png`).

**Others.** Ulysses, Bear and iA Writer put export and publish behind a quiet share or export icon. Google Docs' strong Share button is for collaborators, which Write_On doesn't have. Apple's guidelines keep a filled button for the screen's primary action, and on a writing page that is writing.

| Option | What changes | Cost | Removed or hidden |
|---|---|---|---|
| **A (recommended)** Quiet text | File becomes a ghost like Tools. Publish… becomes a ghost in the accent's ink, with no fill, outline or dash, in every theme. `option-2a-topbar-quiet-light.png`, `-midnight.png` | about 40 lines of CSS, plus the visual baselines | Nothing |
| B Publish inside File | File as in A; "Publish to your blog or LinkedIn…" becomes File's last item, and the button leaves the bar. `option-2b-…` | about 60 | **Hides the top-level button: needs the owner's yes** (the palette and the phone's bar keep it) |
| C Icon | File as in A; Publish becomes an upload icon beside the gear, named in its tooltip and aria-label. `option-2c-…` | about 50 | Nothing, but the word "Publish" is only in the tooltip |

## 3. No offline synonyms for "Frequently"

**Why.** The offline dictionary is `OFFLINE_ALT_DICT` in `src/core.js`: **149 hand-written headwords, 6.6 KB**, chosen for the welcome text and a few writing words. `lookupOfflineWordSynonyms` adds plural, `-ly` and `-ed` rules. "Frequently" goes through the `-ly` rule to "frequent", which isn't listed. The other takes are never consulted, although "often" is listed (`routinely, regularly, time and again`). Across the starter's 140 content words, the dictionary has something for **51**. WH6 (#54) kept it, by the owner's decision in #22.

**Found alongside.** The add box's placeholder still says "or ?? to ask for one" when ?? has nothing to offer. The ?? button is rightly hidden, so the placeholder goes against #22's rule that nothing unavailable is shown. The toast also covers the popover's foot (`now-synonyms-*.png`).

**Openly licensed thesauruses** (sizes measured here unless marked; the page loads nothing from the network, so the data would be embedded):

| Source | Licence | What it is | Adds to `write_on.html` (now 2.29 MB) |
|---|---|---|---|
| **Open English WordNet 2024** | CC BY 4.0 (credit in the licence notes) | Maintained successor of Princeton WordNet; synonym sets by sense and part of speech | **Common-word subset**: 3,041 headwords (the app's 3,588-word spelling list), up to 8 synonyms each, **≈153 KB** (65 KB gzipped), covers **88/140**. **All single words**: 43,699 headwords, **≈1.6 MB** (590 KB gzipped), covers 123/140 |
| Princeton WordNet 3.0/3.1 | WordNet licence (BSD-like, keep the notice) | Same data, older; it also has sense-frequency counts to rank senses | about the same as above (not downloadable here: the host is blocked) |
| Moby Thesaurus II (Grady Ward) | Public domain | 30,260 roots and 2.5 M entries of *related* words, not strict synonyms, so noisy | 24 MB in full (published figure); a common-word subset capped at 8 would be about 150–200 KB, but less precise |
| OpenThesaurus | LGPL / CC BY-SA | **German only**: no English data | — |
| LibreOffice's English thesaurus (MyThes) | WordNet licence | WordNet 2.x repackaged | ≈ 11 MB in full; no gain over OEWN |
| Roget's 1911 | Public domain | Archaic categories | not recommended |

WordNet ranks senses badly for writers when parts of speech mix. For example, "word" gives "intelligence, news" first. So the hand-written list should still come first, then WordNet in the word's own part of speech, with multi-word and rare entries filtered out.

| Option | What changes | Cost | Removed or hidden |
|---|---|---|---|
| **A (recommended)** Common-word WordNet + pooled takes | A generated data module of the OEWN common-word subset (about 150 KB), a build script that makes it from the release, the hand-written list consulted first, and a word's other takes pooled in ("Frequently" also gets what "Usually" and "Often" have). Suggestions arrive as rows "suggested offline", as today. `option-3a-synonyms-rows-light.png`, `-midnight.png` | about 200 lines of code; the data is generated (about 150 KB, written a few hundred entries a line so it isn't 3,000 lines) | Nothing |
| B Full WordNet | As A with all 44k single words: rare words get synonyms too | as A, with the page **+70 %** (2.3 → 3.9 MB) | Nothing |
| C Thesaurus chips | As A for the data, but ?? shows the synonyms as chips grouped by sense ("like frequently", "like usually"), and a tap adds one as a take. `option-3b-…` | about 300 | Nothing |

**Owner's question:** may the app ship Open English WordNet data (CC BY 4.0, credited in the licence notes) at about 150 KB? This is a new dependency the app ships.

## 4. The ⌘↩ keycap

**Why.** `Commands.keyLabel` writes Return as `↩` (U+21A9, `MAC_KEYS` in `src/commands.js`). U+21A9 has an emoji form, and iPadOS Safari draws it as a blue emoji keycap unless the text-style selector U+FE0E follows it. Chromium draws it as text, so the bug can only be confirmed on the iPad. The same label is used in the right-click menu (`ctxSettleAltBtn`), in Settings' Shortcuts and in every tooltip that names Return.

**Others.** Apple's menus draw ↩ as text in the system font. iPadOS shows shortcuts only when ⌘ is held on a hardware keyboard. Prose writes it out as "Command-Return".

| Option | What changes | Cost | Removed or hidden |
|---|---|---|---|
| **A (recommended)** Text glyph | `MAC_KEYS.Enter = '↩︎'`, plus `font-variant-emoji: text` on `kbd`. Wherever WebKit still ignores that, draw the arrow as a small inline SVG in the key's ink. `option-4a-keys-drawn-light.png` shows the drawn form | about 20 lines plus a unit test | Nothing |
| B Words | The line reads "Arrow keys try each take · Command-Return keeps it · Esc closes". `option-4b-…` | about 15 | Nothing |
| C Only with a keyboard | The key line shows only after a key has been pressed in the session; by touch it isn't drawn, as M1 already hides key hints by touch. `option-4c-…` | about 25 | **Hides the hint by touch: needs the owner's yes** |

## 5. The popover's header, More menu, and trying a take in place

### (a) "Word · 3 takes" and "‹ 1 / 3 ›"

These are the names slice 7 gave the popover ("Word · 3 takes"), and the older stepper. Both repeat what the list already shows: the active tab says Word, the rows count themselves, and the showing take is marked. ↑/↓, the radios and Alt+[ / Alt+] all step through the takes. Neither Apple's pickers nor Word's thesaurus pane show a count.

| Option | What changes | Cost | Removed or hidden |
|---|---|---|---|
| **A (recommended)** No header | The title line goes; × moves to the tabs' row. `option-5a1-header-gone-light.png` | about 30 | **Removes the count and the pager buttons: needs the owner's yes** (↑/↓, the radios and Alt+[ ] stay) |
| B Quiet header | The title goes; "2 of 3" in small grey beside × in the tabs' row, with no buttons. `option-5a2-…` | about 35 | **Removes the pager buttons: needs the owner's yes** |

### (b) More ▾: "Link chord" and "Stash unused"

- **Link chord** ties this choice to other choices in the draft, so switching one switches them all. For example, a character's name is written as `{Anna || Hannah}` in three places, and choosing Hannah once changes all three (`linkInlineChords`). "Chord" is a music metaphor, and the menu doesn't explain it. Once linked, it reads "Unlink #1".
- **Stash unused** keeps the take that's showing and moves the others to Overflow, so they aren't lost.
- Found alongside: the menu opens over the Add button (`now-more-light.png`). In the Paragraph tab only "Stash unused" shows.

| Option | What changes | Cost | Removed or hidden |
|---|---|---|---|
| **A (recommended)** Plain names, each explained | "Switch with other choices…" and "Keep this, set the others aside", each with a one-line note under it, and the menu placed so it doesn't cover Add. `option-5b1-more-explained-light.png` | about 30 | Nothing |
| B Out of the menu | The same two actions as quiet text links under the buttons, with no More. `option-5b2-…` | about 30 | Nothing |

### (c) ↑↓ swaps the take into the page and the line jumps

↑/↓ try each take in place, so you hear it in the sentence (slice 7, from the app's first design). Takes of different lengths reflow the rest of the paragraph.

**Others.** Grammarly and Word's Editor preview a suggestion in their card and change the text only when it's accepted. Apple's text replacement previews in a bubble.

| Option | What changes | Cost | Removed or hidden |
|---|---|---|---|
| **A (recommended)** Hold the line | While the popover is open, the alternative's span on the page keeps the width of its longest take. Shorter takes leave a small underlined gap, so nothing after it moves. The width is released on Keep or close. `option-5c1-fixed-slot-light.png` (Often in Frequently's room) | about 60 | Nothing: trying in place still happens |
| B Try in the list | ↑/↓ move a "trying" mark through the list, and that row shows its whole sentence; the page changes on Return or a tap. `option-5c2-…` | about 80 | Changes ↑/↓'s behaviour: **the owner's choice** |
| C Proof line | The page holds still; a card above the paragraph shows the sentence with the take being tried. `option-5c3-…` | about 90 | As B |

---

## Also seen on these screens

- **Midnight at 1180:** the takes sidebar covers the start of each page line (`now-takes-word-midnight.png`). U9 fixed this for the Lab; the same rule should apply to the takes.
- **Light theme:** the add box has a doubled focus ring, the accent ring plus the outline (`now-takes-word-light.png`). U10 fixes the box only in Midnight.
- **Sentence tab:** opening it rewrites the draft (see item 1).

## Size and slicing

Estimated changed lines outside tests, at the recommendations: item 1 about 300, item 2 about 40, item 4 about 20, item 5 about 120, item 3 about 200 plus generated data. That comes to about 680 lines of code, within one 1,200-line slice. Even so, I recommend **two slices**:

- **U11a, the takes popover and the top bar** (items 1, 2, 4, 5): about 480 lines.
- **U11b, the offline thesaurus** (item 3): about 200 lines, plus the data and its build script. It waits on the owner's yes to shipping WordNet data, and it changes the page's size baseline.

Both touch `src/app.js` and `src/styles.css`. U11a also touches the takes rows, which U10 is changing, so it should start after U10 merges.
