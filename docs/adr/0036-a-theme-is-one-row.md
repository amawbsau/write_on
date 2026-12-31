# A theme is one row in `SettingsView.THEMES`; dark rules key on `data-scheme`

**Status: decided by Claude, 20 December 2026 (stream #189, slice `themes`). Amended by [ADR 0073](0073-the-cream-theme-and-inter.md): a theme with rules of its own keeps its tokens with them in `src/styles/themes/`, and an id may follow the device between a light and a dark row. Amended by the cut ([CUT.md](../CUT.md), removal 16): Midnight blue is gone, and with it the behaviour flags and `themeHas`. A theme no longer offered is a row of `GONE_THEMES` instead: the theme it is drawn as, and the pairs it brought, so the next pick replaces them. Its stored id is left until then. Amended by [ADR 0095](0095-a-new-writer-starts-in-the-check-in-look.md) (removal 18): warm paper is gone too, `system` is the check-in look by the device and the default, `pairsOnChange` is `pairsOnPick`, and `:root` holds no colour. Amended by the cut ([CUT.md](../CUT.md), removal 19): the typeface and marker of a row are always the ones drawn; picking a theme stores its id and, between looks, its text size (`sizeOnPick`, for `pairsOnPick`).**

What a theme is was said in six places: `THEMES` in `src/settings-view.js`; `VALID_THEMES` and `THEME_COLORS` in `src/app.js`; the theme-change handler, which paired fonts by testing id strings; three `=== 'jason-midnight'` behaviour checks; `FIRST_RUN` in `src/view-mode.js`; and the stylesheet, which spelt "dark" as a list of three theme ids. Adding or tuning a theme meant finding every one, and nothing failed when one was missed.

## Decisions

1. **Each row of `THEMES` says what its theme brings**: `dark`; `pairs` (`font`, `fontSize`, `highlight`), the pairing it brings when chosen; `firstView`, the view it starts in before one is chosen; and Midnight blue's own behaviours as flags set `true` (`labAsMenu`, `previewWhileTyping`, `compactOnPhone`). The module derives the rest: `THEME_IDS` (System and the five, the stored ids), `scheme`, `pairsFor`, `pairsOnChange`, `firstView`, `browserColour` and `themeHas`. The app and `view-mode.js` read these and name no theme id.
2. **Changing theme brings the new pairing only when it differs from the old one** (`pairsOnChange`). This is the old handler's rule restated: Warm to Dark paper, or Gwilym light to dark, keeps the writer's font; System counts as the plain pairing.
3. **The browser's colour is the theme's paper**, Warm paper's for anything else. In all five they were already the same value, so the row carries no separate `browserColour`; a theme whose bar should differ from its paper would add one then.
4. **`applySettingsToDom` sets `data-scheme="dark|light"` on the root** beside `data-theme`, and the template starts it at `light` as it starts `data-theme`. A stylesheet rule meant for every dark theme is written `html[data-scheme="dark"]`, never as a list of dark theme ids. A rule for some dark themes but not all (the logo's quieter colour, which Midnight blue sets its own way) still names its themes.
5. **Nothing stored changes**: the theme ids and `Settings.DEFAULTS` are as they were.

## Consequences

- A new theme is one row in `THEMES` and its tokens in `src/styles/tokens.css`; the dark rules, the theme-colour meta, the pairing and the first view follow from the row.
- The selectors keep their specificity (`html:is(a, b, c)` and `html[data-scheme]` both count one attribute), so the look did not change: the visual suite, the Chromium journeys and a computed-style comparison across the five themes agree.
- A test or script that sets `data-theme` by hand, without going through the settings, gets no `data-scheme`; the dark-only rules then don't apply. Set both, or choose the theme through the settings.
