# What the Fizzy look was matched against

Read on 28 December 2026. Screenshots of Fizzy's own pages are not kept here: they are 37signals', and this repository is public. The `built-*.png` pictures beside this file are Write_On.

## Where

- The source, github.com/basecamp/fizzy, commit 3ef3edc, `app/assets/stylesheets`: `_global.css`, `base.css`, `buttons.css`, `inputs.css`, `cards.css`, `card-columns.css`, `popup.css`, `panels.css`, `header.css`.
- https://app.fizzy.do/session/new (the app's sign-in page), computed styles in Chromium at 1280 px, light and dark; looked at also at 384 px. The boards behind sign-in were not seen: their look is the source's.
- https://www.fizzy.do/ (the marketing site), the same way.

## The app

| What | Light | Dark |
|---|---|---|
| Face, everywhere | `"Adwaita Sans", -apple-system, BlinkMacSystemFont, "Segoe UI Variable Fizzy", "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"` | the same |
| Body | 19 px, 400, line height 26.125 px | the same |
| h1 | 34.2 px, 900 | the same |
| Canvas | `oklch(1 0 0)` | `oklch(0.2 0.0195 232.58)` |
| Ink | `oklch(0.26 0.05 264)` | `oklch(0.9602 0.0034 260)` |
| Button | pill, 600, 1 px `oklch(0.84 0.005 256)`, canvas fill, padding 9.5 × 20.9 px | 1 px `oklch(0.4 0.0148 260)` |
| Primary button | pill, `oklch(0.5702 0.1895 260.46)` with white words | `oklch(0.74 0.1293 256)` with black words |
| Panel | radius 19 px (1em), padding 38 px | the same |
| Focus ring | 2 px solid, the link blue, offset 1 px | 3 px measured on the focused button, offset 1 px |

From the source only: cards radius 0.2em under a 1 px ring at 5% black and three soft shadows (dark: a 1 px ring of `ink-lighter`); card titles 900; the card's board tag a filled block in the card's colour, 600, capitals; column names small capitals, 600; popups radius 0.5em, their rows 0.3em; inputs radius 0.5em with a 1 px `ink-medium` border.

## The marketing site (not the app)

| What | Value |
|---|---|
| Faces | Allo (body, 400), Scorekard (headings, 700), Cartridge (buttons, 600, capitals) |
| Body | 28.48 px, line height 42.72 px |
| h1 | 56.96 px, 700, letter spacing −0.85 px |
| Ground | `oklch(0.9789 0.0029 264.54)`; dark `oklch(0.2 0.0195 232.58)` |
| Button | radius 37.8 px, no border, a 1 px ring at 8.75% black and three soft shadows |

Licences, from each font file's own name table: Allo (Josh Puckett, from Inter) states SIL OFL 1.1 and was not taken because it is the site's face, not the app's. Cartridge and Scorekard (SimpleBits) state no licence and were not taken.
