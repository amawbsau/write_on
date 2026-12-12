# Working in Write_On

Write_On is one offline writing app, shipped three ways from one source: the standalone page `write_on.html`, the Electron desktop app, and the iPad builds. Read `README.md` for what it does. Decisions that are hard to reverse are in `docs/adr/`: check them before changing architecture, and record a new one when you make such a decision.

The quality regime is MUAM's, adapted to plain JavaScript (`docs/adr/0001-adopt-muam-quality-gates.md`). The rules are here; the detail is in `docs/QUALITY.md` (the gates) and `docs/WORKFLOW.md` (slices, checks, the proof, CI).

## Where things live

| Path | Holds |
|---|---|
| `src/` | The app. `app.js` is the UI; `core.js`, `style-guides.js`, `publishing.js`, `spellcheck.js`, `storage-policy.js`, `toolbar.js`, `drafts.js`, `commands.js`, `find.js`, `alternatives.js`, `settings-view.js` and `line-nav.js` are logic, run and tested in Node; `audio.js` is Web Audio; `template.html`, `styles.css` and `fonts.css` are the page |
| `write_on.html` | **Build output** of `src/` (`npm run build:html`). Committed so it can be opened directly. Never edit it: edit `src/` and rebuild. A hand-edited copy is brought back with `scripts/import-build.js` (ADR 0004) |
| `server/` | The hosted Write_On (ADR 0006): its own `package.json` and lockfile, plain JavaScript on Node, tests in `server/test/`. It serves the committed `write_on.html`; nothing outside `server/` requires it |
| `electron/` | `main.js` and `preload.js` wire the page to Electron; `navigation.js` decides where the window may go (ADR 0003) |
| `scripts/` | Builds (`build-*.js`), the test runners, coverage, the proof (`prove.js`), `import-build.js` |
| `tools/` | The quality gates: `crap.mjs`, `quality-baseline.mjs`, the gated list `gated-js.txt`, the legacy floors `quality-baseline.json` |
| `tests/` | Unit tests, jsdom journeys, Chromium journeys, Electron journeys, package and visual suites (`scripts/test-lists.js` says which is which) |

## Standards

Clean Code, written test-first: a failing test before the fix or feature, then the code. Logic stays pure and in Node-testable modules; the browser, Electron, storage and the network sit at the edges (`tests/architecture.test.js` holds the boundaries).

| Tier | Gates |
|---|---|
| All code | ESLint (`npm run lint`), architecture tests pass, `write_on.html` is a fresh build |
| Gated modules (`tools/gated-js.txt`) | every function cyclomatic complexity ≤ 10 and CRAP ≤ 15; every module ≥ 90 % line and ≥ 90 % branch coverage |
| Legacy modules (`tools/quality-baseline.json`) | coverage floors only rise; the count of functions over complexity 10 or CRAP 15 only falls |
| UI and desktop | a journey for every user flow: jsdom for logic and wiring, Chromium for storage, layout and focus, Electron for the desktop app |

New modules start on the gated list; the baseline refuses any module it has not recorded. Bring a legacy module within the gates, then move it to the list in the same pull request. Once listed, a module stays within the gates.

## Workflow

- **A slice** is one pull request one session finishes and proves: about 400 changed lines outside tests. If it grows, land a working part and write the rest down as the next slice (`docs/WORKFLOW.md`).
- **Before writing code**, list the open pull requests. If one changes files your slice will change, stop and say which.
- **Decide what is easy to undo** yourself: take your recommendation, record it in the pull request, carry on. **Ask the owner** for anything hard to reverse, a change to what the app stores or sends, a new dependency the app ships, or spending money (`docs/WORKFLOW.md`, "Asking the owner").
- Open pull requests as drafts. One pull request per session; a slice starts from `main`, never stacked.

## Checks and pushing

CI should confirm, not discover. Run the checks before pushing; push only what has passed.

```bash
npm run check                   # lint, coverage, gates, legacy floors, jsdom journeys on the build
npm run test:browser            # Chromium journeys (storage, layout, focus)
npm run test:electron           # Electron journeys (needs a display; Linux uses xvfb-run)
npm run prove -- --body pr.md   # everything, the Windows package included; writes the proof block
```

- **The proof** is the merge gate: before marking a pull request ready, commit, run `npm run prove -- --body <file>` and put the block it writes into the pull request's body. The Proof check fails while it is missing, failing or of another tree; a new commit makes it stale.
- Never skip, disable or delete a test to get a green check. Never loosen a floor in `quality-baseline.json` or a gate in `tools/crap.mjs` without the owner's yes.
- After changing anything under `src/`, run `npm run build:html` and commit `write_on.html` with it (`tests/architecture.test.js` fails a stale build).

## Boundaries

- Credentials (AI keys, Ghost admin key, LinkedIn tokens) are session-only: never persist them, log them or put them in test fixtures. The one exception is the hosted app (ADR 0006): a signed-in user may store their AI keys on its server, encrypted, deletable, never logged and never sent back to the page. The offline page and the desktop app keep them session-only.
- The Electron window shows only the app's page; links open in the default browser (`electron/navigation.js`). Keep `contextIsolation` on and `nodeIntegration` off.
- The built page loads nothing from the network: no external scripts, styles or fonts. Served by the hosted app, it talks only to its own origin (`connect-src 'self'`, ADR 0006).
- Fonts are embedded under their licences (SIL OFL 1.1); add only fonts whose licence allows it.
