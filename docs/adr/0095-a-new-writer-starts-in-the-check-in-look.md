# A new writer starts in the check-in look, by the device's light or dark

**Status: accepted, 31 December 2026 (stream #420, the cut, removal 18). The owner chose the two looks that stay on 29 December (`docs/pitches/the-cut/log.md`); where a new writer starts and where a cut theme's writers land were taken by default there. What Settings shows is decided by Claude and easy to undo. Amends [ADR 0036](0036-a-theme-is-one-row.md) and [ADR 0073](0073-the-cream-theme-and-inter.md). Amended by the cut ([CUT.md](../CUT.md), removal 19): decisions 3 and 4 are over. Each look is drawn in its own typeface and marker, a stored `font` or `highlight` is read by nothing, and picking a theme writes neither; what a cut theme still gives way with is Midnight blue's 20 px.**

Two looks stay, each light and dark: the check-in's (`tock-light`, `tock-dark`) and gwilym.blog's (`gwilym-light`, `gwilym-dark`). Warm paper was the look every writer started in and the colours the others were built over.

## Decisions

1. **The default is `theme: 'system'`, `font: 'sans'`** (`Settings.DEFAULTS`). `system` names the two check-in rows and follows the device between them, also while the app is open. It is stored rather than `tock`, which has never been a stored id: every build since `system` was offered can read it, so a stale tab or an older `write_on.html` still follows the device (in warm paper).
2. **A gone theme is drawn as the check-in look of its own lightness, whatever the device, until the writer picks a theme.** Its stored id stays until then.

   | Stored | Drawn as | The face, size and marker it had brought |
   |---|---|---|
   | `light` | `tock-light` | serif, 19, squiggle |
   | `dark` | `tock-dark` | serif, 19, squiggle |
   | `jason-midnight` | `tock-dark` | mono, 20, squiggle |
   | `fizzy-light` | `tock-light` | sans, 19, squiggle |
   | `fizzy-dark` | `tock-dark` | sans, 19, squiggle |

   A stored `light` may be a choice or the old default; the two can't be told apart, so it counts as chosen and a dark device never turns it dark. A theme id no build knows is drawn as the default.
3. **The gone theme's own face gives way to the look's; any other face was chosen and stays.** Picking the look already shown therefore changes nothing on the page but a size or marker still at the gone theme's value (`pairsOnPick`); picking the other look brings that look's three, as ever. Choosing the very face the gone theme had brought (serif over a stored `light`) can't be told from never choosing, so that choice also stores the look being shown.
4. **A stored `system` keeps the face stored with it.** From now on `system` with a serif is a choice a new writer can make. Only the desktop app, which is cut, ever offered `system` before, and nothing reads its profile.
5. **Settings shows one group of five:** "Match the device, cream or umber", then the four themes. A second control (a look, then light, dark or device) would be two groups for the same five results and would add "ivory by the device", which no one asked for. Its swatch is half the light paper and half the dark. It is ticked for a new writer. A writer with a gone theme sees none ticked, as since removal 16, so every theme, the one shown included, can be picked.
6. **The base has no colours.** `:root` in `tokens.css` keeps what every look rests on (faces, sizes, layers, corners); each look sets every colour itself, and `tests/looks-complete.test.js` holds that. gwilym.blog's took `--wo-success` from the base and now has the same value of its own.
7. **The page starts in the look before its script runs:** the template's root is `tock-light` in sans, and the loading note goes by the device in the check-in's two papers (`boot.css`).
8. **The check-in look's heading weight and tracking are the screen's only,** so paper is the same in both looks for the same typeface ([ADR 0065](0065-the-end-of-a-piece-and-the-tab-publish-opens-on.md)). gwilym.blog's headings are not the same case: their weight belongs to the typeface Alegreya Sans (`base.css`), in any theme, and paper prints the writer's typeface.

## Consequences

- Most existing writers see the change: their page turns from warm paper and a serif to cream and Inter. One pick in Settings gives any other look; the serif is still in the list until removal 19.
- A medium line holds about 61 characters in Inter, not the 70 Settings says: the column is set in ems and was counted in the serif. The look is drawn as it was, so this is left for removal 19, which fixes the line length.
- Nothing new is stored or sent. Themes are not synced, so each device decides for itself.
- Removal 19 takes the typeface and marker choices, and with them decisions 3 and 4.

![Settings › Appearance for a new writer, on a phone and on a desktop](../reviews/2026-12-31-two-looks/settings.png)
