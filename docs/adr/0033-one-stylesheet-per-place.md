# The stylesheet is one file per place under `src/styles/`, joined in a fixed order

**Status: decided by Claude, 20 December 2026 (stream #189, slice `css-split`).**

`src/styles.css` had grown to 9,927 lines in the order slices added them. A place's rules (the top bar, the drawers, Midnight blue) were scattered through it, and each fix landed at the end, where it outranked the rule it meant to change.

## Decisions

1. **The stylesheet lives in `src/styles/`, one file per place**; a theme's own rules go under `src/styles/themes/`. There is no `src/styles.css`.
2. **`CSS_FILES` in `scripts/build-single-html.js` lists every file in cascade order**, and the build joins them with one newline each, after `fonts.css`, where `styles.css` used to go. A later file outranks an earlier one, so the order is part of the look; it is never alphabetical or discovered. Each file ends with one newline, so the page keeps one blank line between places. `tests/build-styles.test.js` fails when a file under `src/styles/` is missing from the list, or listed twice.
3. **`scripts/import-build.js` splits a built copy back along the same boundaries** (ADR 0004), finding each file by its first bytes as `src/` has them today, as it does for the scripts. A copy built from the single `styles.css` still imports, as long as the sections' openings haven't changed.
4. **The first cut moved nothing.** It cut `styles.css` at its existing section headings, in order, so the joined files are byte-identical to the old file and `write_on.html` did not change. Gathering a place's scattered rules into its file, and folding each override into the rule it overrides, are later slices, one place at a time, with the visual suite as the proof. Midnight blue comes last.

## Consequences

- A new place is a new file plus one entry in `CSS_FILES`, where it should sit in the cascade.
- Today several files are named for the slice section they were cut from (`takes-and-top-bar.css`, `lab-beside-page.css`), and a place's rules are still spread across files. As places are gathered, these files empty and are removed. The target is the places in stream #189: tokens, base, top bar, page, library, drawers, popovers, dialogs, phone, focus and themes.
- Undoing this means joining the files back into one, which the build already does. The cost of reversing is in the slices that gather rules after it, not in the layout.

**Amended 25 December 2026 ([ADR 0076](0076-paper-a-style-element-for-the-page-number-and-the-reference-list-drawn-at-printing.md)):** one rule is outside `src/styles/`: the page number's margin box, in a style element of its own in `src/template.html`, because a parser that cannot read it drops the sheet it is in.
