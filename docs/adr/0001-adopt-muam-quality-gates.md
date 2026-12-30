# Write_On adopts MUAM's quality gates, with a ratchet for the code that exists

**Status: proposed by Claude, 11 December 2026, for the owner to accept on the pull request that brings it.**

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the desktop app is gone, and with it the Electron journeys, the wiring tier for `electron/main.js` and `preload.js` and the Electron boundaries.

The owner asked for Write_On to use the quality control MUAM uses. Write_On is about 26,000 lines of plain JavaScript in one repository: a single-page app built into one HTML file, an Electron shell and iPad builds. Until now its tests ran with `node --test`, with no lint, no coverage, no complexity limit and no record of what a change had been checked against. Five of its suites failed on a clean checkout, and rev_04 arrived as a hand-edited build, not as source.

MUAM's regime (its `CLAUDE.md`, `docs/QUALITY.md`, `docs/WORKFLOW.md`) has four parts: per-function and per-module gates (complexity ≤ 10, CRAP ≤ 15, ≥ 90 % line and branch coverage), held by tools on a list of modules that only grows; floors for migrated code that only rise; journeys for every user flow; and a proof, run before merging, that names the tree it tested and that CI checks.

## Decisions

1. **The same gates, the same formula.** `tools/crap.mjs` is MUAM's `frontend/tools/crap.mjs`, without TypeScript: ESLint's complexity rule and c8's istanbul report in place of typescript-eslint and Vitest's. The thresholds are MUAM's.
2. **New modules meet the gates from the start** (`tools/gated-js.txt`). Today that is `src/storage-policy.js`, `electron/navigation.js` and the gate tools.
3. **Existing modules are held to a ratchet** (`tools/quality-baseline.json`): coverage floors that only rise, and counts of functions over each gate that only fall. This is MUAM's "migrated code" tier, with the complexity counts added because Write_On's modules are far from the gates (`src/app.js`: 92 of 597 functions over complexity 10). The baseline refuses an unrecorded module, so the ratchet can't be used to avoid the gates for new code.
4. **Coverage counts the app as it runs in jsdom.** The jsdom tests run each source file under its own path when measuring (`tests/helpers/app-dom.js`), so `src/app.js`'s coverage is real, not zero.
5. **Journeys in three places**: jsdom for logic and wiring (fast), Chromium for what jsdom lacks (IndexedDB, layout, focus), Electron for the desktop app, the packaged one included.
6. **A proof is the merge gate** (`scripts/prove.js`, `.github/workflows/proof.yml`): every check, the Windows package included, on a clean tree, recorded in the pull request; CI checks it with `main`'s copy of the checker. CI runs the faster checks again to confirm.
7. **Slices, test-first, the owner's questions, outside review**: MUAM's working agreement, adapted (`CLAUDE.md`, `docs/WORKFLOW.md`).

## Considered options

- **Gate every module now.** `src/app.js` would need weeks of refactoring before anything else could merge. MUAM faced the same with IED's migrated code and chose floors.
- **Coverage floors only, no complexity counts.** A change could then add complex functions to a legacy module freely. Counting them costs nothing extra; the same tool measures both.
- **Vitest, as MUAM's frontend uses.** It would mean rewriting 4,000 lines of `node:test` suites for no gain in what is checked; c8 gives the same V8 coverage in the same format.
- **TypeScript strict.** MUAM's frontend has it. Write_On's sources are ES5-style scripts concatenated into one page; converting them is a project of its own. ESLint's recommended rules catch the faults strict types would most often catch here (undefined names, duplicate keys, unused code); revisit once modules are split out.
- **Mutation testing.** MUAM runs it on its physics packages. Write_On has no module of that kind; revisit for the working `.md` parser in `core.js` once it is gated.

## Consequences

- Every pull request carries a proof, and CI checks it. A session spends a few minutes proving before marking a pull request ready.
- A change to a legacy module may not lower its coverage. Deleting covered code lowers it too: the fix is a test, never a looser floor. (The first such case, three duplicate spellcheck entries, was met with `tests/spellcheck.test.js`.)
- `docs/QUALITY.md`, "Order", lists the refactoring that moves modules onto the gated list.
- **Signs it needs changing:** sessions regularly stuck on a floor for changes that are clearly sound, or the gated list not growing over several months.
