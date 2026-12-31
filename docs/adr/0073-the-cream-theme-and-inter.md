# The cream theme, in two rows, and Inter shipped as one variable subset

**Status: decided by Claude, 25 December 2026 (stream #309, slice T2). The owner's yes to the theme and to shipping Inter is in the stream's issue ("Owner decisions", 3).** **Amended by the cut ([CUT.md](../CUT.md), removal 17): the Fizzy look of the 28 December amendment is gone, and no link may ask for `fizzy`. A stored `fizzy-light` or `fizzy-dark` is kept and drawn as `tock-light` or `tock-dark` until a theme is picked (`GONE_THEMES`, [ADR 0036](0036-a-theme-is-one-row.md)). The eased change of look stays.** **Amended by [ADR 0095](0095-a-new-writer-starts-in-the-check-in-look.md) (removal 18): this is the look a new writer starts in; "cream, matching the device" (decision 2) is offered, stored as `system`; the headings of decision 6 are the screen's only.** **Amended by the cut ([CUT.md](../CUT.md), removal 19): Inter and the squiggle are always this look's; a page font of the writer's own (decision 3) is no longer drawn.**

The owner's weekly check-in opens Write_On for a ninety-minute session (ADR 0072) and wants it to look like the same family as the check-in and Tock: cream paper, white cards, near-black ink, a yellow highlighter, Inter for everything. The planner's brief, its two trial pictures and Tock's colours are in `docs/briefs/2026-12-25-tock-session/`. The trial was a direction: its author said which Write_On role each colour took was a guess, and that the dark theme was not built.

## Decisions

1. **Two rows in `SettingsView.THEMES`, as the other themes are arranged**: `tock-light` ("Light, cream with highlighter") and `tock-dark` ("Dark, umber with highlighter"). A theme row is either light or dark (ADR 0036: `dark`, and the page's `data-scheme`), and a writer may want the dark row on a light device, so the pair is two rows, as Warm and Dark paper and the ivory and charcoal pair are. The names say the look, not the source, as the others do.
2. **`tock` names the pair and follows the device.** `resolveTheme('tock', prefersDark)` gives `tock-light` or `tock-dark`, by the same table that makes "System" Warm or Dark paper; `followsDevice(id)` says whether an id is one of these. `tock` is what a visit from the check-in asks for (`theme=tock`, ADR 0072) and is not a stored theme id: it is not in `THEME_IDS` and Settings offers no row for it. Offering "cream, matching the device" as a third row is a row and a test away if it is wanted.
3. **The pairing is the sans face at 19 px with the squiggle.** In this theme `--wo-font-sans` is Inter, so the chrome is Inter whatever the page's font, and the page is Inter while the font is "sans", which choosing the theme brings (ADR 0036, `pairsOnChange`). The writer's own choice of page font still holds in this theme. A visit that applies the theme without going through Settings must bring the pairing too (`pairsFor('tock')`), or the page keeps the stored font.
4. **Tock's colours, each given to a role.**

   | Role | Light | Dark | From |
   |---|---|---|---|
   | `--wo-bg`, `--wo-chrome` | `#faf6ee` | `#171512` | Tock's paper: the bar is part of the paper, as the check-in's is |
   | `--wo-sheet`, `--wo-popover-bg` | `#ffffff` | `#211e1a` | Tock's card |
   | `--wo-ink` | `#1d1a16` | `#f3eee4` | Tock's ink |
   | `--wo-ink-muted` | `#6f675c` | `#a39a8c` | Tock's muted |
   | `--wo-ink-soft` | `#5f584e` | `#b5ac9e` | derived: a step from muted towards the ink |
   | `--wo-border` | `#e6dfd2` | `#353028` | Tock's line |
   | `--wo-border-strong`, `--wo-chrome-hover` | `#cfc6b5`, `#f1eadc` | `#4d463b`, `#2b2721` | derived: the line and the paper, a step deeper |
   | `--wo-accent` and its fill, label and hover | the ink | the ink | Tock's primary is its ink; on a filled button the words are the paper |
   | `--wo-hl`, with `--wo-on-hl` on it | `#ffd75e`, `#1d1a16` | the same | Tock's highlight and its own ink, the same in light and dark |
   | `--wo-accent-wash`, `-strong` | the highlighter at 30 % and 48 % | at 10 % and 20 % | what is chosen or counted is washed with the highlighter; a tint of the ink would be grey |
   | goal bar, sprint bar | `#f2a600` | `#d28e05` | Tock's fourth series colour: ink makes them thin black lines, the highlighter is too pale at 2 px |
   | the take's squiggle | `#d28e05` | `#f2a600` | the same amber, the deeper one on white |
   | `--wo-danger` | `#b82b2c` | `#eb6263` | Tock's red (`#ec4647`, `#eb6263`): the light one deepened to 5.7:1 on the paper, since Tock's own is 3.5:1 as words |
   | `--wo-success` | `#007a14` | `#0aac23` | Tock's green (`#008a17`, `#0aac23`): the light one deepened to 5.1:1 |
   | spelling's line and wash, the danger wash | Tock's red, faded | the same | |
   | `--wo-shadow-sm` | none | none | cards are flat, with a border |
   | `--wo-shadow-lg` | kept, in the ink's colour | kept | a menu or a dialog floats over the page and needs lifting from it |

   The focus ring, a selected control, links and the active tab's line take the accent, so they are ink: the strongest ring the palette has (16:1 on the paper).
5. **The app's meaning for colours stays.** The Lab's marks, the lens colours, Review's pens and a citation's state keep the colours they have in every theme (they follow `data-scheme`, and say what kind of finding it is). Tock's category colours mean a category of time there, not a kind of finding here, so they are not used for findings.
6. **What tokens do not reach is in the theme's own stylesheet**, `src/styles/themes/tock.css`, with its tokens: headings on the page (h1 800 at −0.03em, h2 700 at −0.02em), section labels (12 px, 600, 0.8 px apart), the active view and the word read aloud on the highlighter, the two bars in amber, and the dark row's quiet logo. Rounder corners, pills and the highlighter mark on place names are slice T3.
7. **Inter is shipped as one variable face, subset and embedded.** `scripts/build-inter-font.js` takes Inter 4.001's variable TrueType (876,576 bytes; it checks the file's SHA-256), keeps the weights 400 to 800 and the optical-size axis (14 to 32, so headings take the display cut as Tock's do), the letters the other embedded faces cover (Latin, Latin-1 and the Welsh letters) and nine layout features, and writes it into `src/fonts.css` as one `@font-face` in woff2: 49,700 bytes, 66,268 as base64. The page grows by 74,596 bytes in all (4,836,019 to 4,910,615). The source font is not committed; the script says where it is from and can be run again (it needs Python's fontTools and brotli; the same source gives the same bytes). Inter has no italic in this file: an italic is the browser's slant.
8. **Inter's licence is carried as the other faces' is**: SIL OFL 1.1, the same licence text About already shows under "The fonts in the page", where Inter's copyright line now stands with the other three, so the standalone page, the desktop app, the hosted app and the iPad builds all carry it; and in the comment above its `@font-face`. Inter declares no Reserved Font Name, so the subset keeps the name.

## Amends ADR 0036

"A new theme is one row in `THEMES` and its tokens in `src/styles/tokens.css`" becomes: one row for each of its light and dark, and its tokens either in `tokens.css` or, when it has rules of its own, with them in `src/styles/themes/<name>.css` (added to `CSS_FILES`), as Midnight blue's rules and this theme are. An id that follows the device between two rows goes in `FOLLOWS` in `src/settings-view.js`. Nothing in `src/app.js` names a theme.

## Consequences

- Seven rows in Settings › Appearance (eight in the desktop app, with "Match the system").
- The theme's bar is the same width on every machine, since its face is embedded: with the title's 130 px floor, it has 108 px to spare at 741 px, 133 at 1,100 and 69 at 1,280, in Review with counts.
- The page listens for the device changing between light and dark only while the stored theme is "System" (`src/app.js`). A visit that shows `tock` gets the device's scheme as the page opens; following a change during the visit is for the slice that applies it (T1 or after), with `followsDevice`.
- `src/fonts.css` is now written by two scripts: `build-inter-font.js` replaces only its own block.

## Amendment (28 December 2026, stream #309, slice T8): a Fizzy look, and an eased change of look

The owner asked for "a theme to match fizzy.do" with "a smooth transition from one to the other".

### The Fizzy look (gone: the cut, removal 17)

- Two more rows, `fizzy-light` ("Light, Fizzy white with blue") and `fizzy-dark` ("Dark, Fizzy navy with blue"), and `fizzy`, which follows the device and which a link may ask for (`#theme=fizzy`, ADR 0072), never stored. What is stored gains only the two ids as values of the theme setting.
- The values were read from the stylesheets of github.com/basecamp/fizzy (`app/assets/stylesheets`, commit 3ef3edc, 28 December 2026): `_global.css` for the OKLCH colours of light and dark, type and the focus ring; `buttons.css`, `inputs.css`, `cards.css`, `card-columns.css`, `popup.css`, `panels.css` and `header.css` for shapes. They were checked the same day against computed styles on www.fizzy.do and on the sign-in page at app.fizzy.do, at 1280 and 384 px, light and dark (the values are in `docs/reviews/2026-12-28-fizzy-theme/matched-against.md`); the boards behind sign-in were not seen, so their look is the source's. They are written as Write_On's own tokens in `src/styles/themes/fizzy.css`. None of Fizzy's files, logo, icons or marks are in the app (its licence is O'Saasy).
- Where a value was changed for contrast: the link blue `#2d71e5` is `#1c61d4` (4.5:1 on a hovered row), muted ink `#70757d` is `#666b73`, and red and green are deepened in light.
- Fonts. The app asks for `"Adwaita Sans"` and then the device's own faces, so the theme asks for the same stack (with `"Segoe UI Variable Text"` where Fizzy defines an alias of its own), and titles are weight 900 as Fizzy's are. Nothing is embedded or fetched.
- Not taken: the marketing site's faces, which the app does not use. Read from each file's own name table on 28 December 2026: **Allo** (Josh Puckett, from Inter) says SIL OFL 1.1 and could be shipped if the site's look were wanted; **Cartridge** and **Scorekard** (SimpleBits) carry no licence text and are commercial faces, so were not copied. **Martian Mono** (OFL) is declared by the site and not used by this theme.
- A drawer's or dialog's title is drawn as a card's tag (a filled block, small capitals); smaller in the phone's Library head, so the search keeps its word.
- Not reached by tokens: the Board's canvas is the drawing bundle's own paper (`drawing-src/entry.js`, the same in every theme).

### An eased change of look, in every theme

- When the theme shown changes on a page already drawn, the whole page crosses over as one picture: `src/look-ui.js` starts a view transition (`document.startViewTransition`) and sets the new theme inside it, and `src/styles/look-ease.css` gives the fade 200 ms. `wo-look-easing` is on `<html>` while it runs. Nothing moves. Its cost does not grow with the draft.
- The first build eased every element's colours with a transition on `*`. On a long draft it stuttered (a review measured frames of 476, 317 and 194 ms at 300 paragraphs, against 142 and 101 for the instant change), so it was replaced.
- While it runs the browser does not hit-test the page: a click or tap in that quarter second does nothing; keys work. Accepted as the price of a fade whose cost does not grow with the draft.
- The theme is set a frame after the choice, once the browser has pictured the old page. What needs it sooner asks `lookUi.shownTheme()`.
- None with reduced motion, on paper, at the first paint, in a hidden tab (and dropped if the tab is hidden during it), when the desktop app first says whether the system is dark, or in a browser with no view transitions: there the theme changes at once, as before.
- A journey that measures colours after changing the theme waits until the class is gone and no transition is left (`tests/helpers/look-settled.js`): some elements have short transitions of their own.

**Amended 31 December 2026 (the cut, removal 22; [CUT.md](../CUT.md)):** the goal bar is gone; the sprint bar stays amber.
