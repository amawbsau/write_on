# `src/` is the source; a hand-edited build is imported back, not kept

**Status: decided by Claude, 11 December 2026.**

`write_on.html` is built from `src/` and committed so it can be opened without a build. Rev_04 was made by editing a built copy: its changes to the template, styles, `core.js` and `app.js` existed nowhere in `src/`, so the next `npm run build:html` would have discarded them.

## Decisions

1. **Edits go into `src/`.** `write_on.html` is a build output; `tests/architecture.test.js` fails when it isn't a fresh build.
2. **A hand-edited copy is brought back with `scripts/import-build.js`**, which splits it along the current source files' boundaries, writes the files that changed and checks that a fresh build reproduces the copy. Labels that Office or Edge add on save (`MSRAI_Label_…`) are not part of the app and are left out.
3. **A copy built from older sources is merged with git**, not laid over newer sources: imported onto the commit it was built from, then merged. The script refuses the copy and gives the steps.

## Consequences

- Rev_04 was imported this way (commit "Import rev_04 (11 Dec 2026) into src/"), byte for byte.
- Revisions can still be made on a built copy where that is easier, as long as they come back through the script before the next build.
