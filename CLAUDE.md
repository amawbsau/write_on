# Working in drafti.ng

drafti.ng is one offline writing app, shipped three ways from one source: the standalone page `write_on.html`, the Electron desktop app, and the iPad builds. Read `README.md` for what it does. Decisions that are hard to reverse are in `docs/adr/`: check them before changing architecture, and record a new one when you make such a decision.

The quality regime is MUAM's, adapted to plain JavaScript (`docs/adr/0001-adopt-muam-quality-gates.md`). The rules are here; the detail is in `docs/QUALITY.md` (the gates) and `docs/WORKFLOW.md` (streams, slices, the owner's questions, checks, the proof, merging).

## Where things live

| Path | Holds |
|---|---|
| `src/` | The app. `app.js` is the UI; `core.js`, `style-guides.js`, `publishing.js`, `spellcheck.js`, `storage-policy.js`, `windows.js`, `device-db.js`, `toolbar.js`, `drafts.js`, `finish.js`, `commands.js`, `menu-bar.js`, `find.js`, `alternatives.js`, `settings-view.js`, `drawings.js`, `board.js`, `tables.js`, `shown-images.js`, `citations.js`, `bibtex.js`, `references.js`, `line-nav.js`, `page-keys.js`, `focus-loop.js`, `source-cards.js`, `source-text.js`, `account-holds.js`, `readwise.js`, `arrival.js`, `damaged.js`, `whose.js`, `drops.js`, `clips.js`, `browser-files.js`, `critic-marks.js`, `critic-tags.js`, `critic-file.js`, `critic-tagged.js`, `critic-own.js`, `critic-plain.js`, `critic-place.js`, `critic-read.js`, `review-marks.js`, `word-places.js` and `boot.js` are logic, run and tested in Node; `<place>-ui.js` are UI parts app.js installs with its app context (`keep-writing-ui.js`, `starter-ui.js`, `account-ui.js`, `account-holds-ui.js`, `hosted-ui.js`, `drawing-ui.js`, `pages-ui.js`, `board-ui.js`, `table-ui.js`, `citation-ui.js`, `page-keys-ui.js`, `finish-ui.js`, `source-cards-ui.js`, `readwise-ui.js`, `arrival-ui.js`, `recovery-ui.js`, `damaged-ui.js`, `whose-ui.js`, `windows-ui.js`, `window-controls-ui.js`, `library-menu-ui.js`, `drop-ui.js`, `clip-ui.js`, `review-ui.js`, ADR 0037); `audio.js` is Web Audio; `template.html`, `styles/` (one stylesheet per place, joined in `CSS_FILES` order, ADR 0033) and `fonts.css` are the page |
| `drawing-src/`, `drawing/` | The drawing bundle (ADR 0044): `drawing-src/` is the bridge to Excalidraw and React, the only place they may be imported; `drawing/` is its **build output** (`npm run build:drawing`), committed, shipped beside the page by the desktop app, the hosted app and the iPad PWA. Never edit `drawing/`; rebuild it after changing `drawing-src/`, `scripts/build-drawing.js` or a pinned version |
| `dictionaries/` | The spelling dictionaries the desktop app ships (ADR 0051): Chromium's `.bdic` files for the languages offered, their `manifest.json` and `LICENSES.txt`, written by `npm run build:dictionaries` from the installed Electron's own archive. Never edit them; run it again after an Electron upgrade |
| `write_on.html` | **Build output** of `src/` and of one file of the server's, `server/lib/page-shell.js`, copied whole for the preview of a published page (ADR 0054) (`npm run build:html`). Committed so it can be opened directly. Never edit it: edit `src/` and rebuild. A hand-edited copy is brought back with `scripts/import-build.js` (ADR 0004) |
| `server/` | The hosted drafti.ng (ADR 0006): its own `package.json` and lockfile, plain JavaScript on Node, tests in `server/test/`. It serves the committed `write_on.html`; nothing outside `server/` requires it (the build reads `lib/page-shell.js` as text: rebuild after changing it) |
| `electron/` | `main.js` and `preload.js` wire the page to Electron; `navigation.js` decides where the window may go (ADR 0003); `bridge-calls.js` who may call main and with what, `net-request.js` sends the page's requests and `oauth-callback.js` takes LinkedIn's return (ADR 0087); `spelling.js` and `about.js` hold the rules for the shipped dictionaries and About (ADR 0051); `recent-files.js` and `disk-check.js` hold Open Recent's list and what main knows of this session's files (ADR 0057); `app-menu.js` draws the menu bar the page describes from the command registry, as data (ADR 0060) |
| `scripts/` | Builds (`build-*.js`), the test runners, coverage, the proof (`prove.js`), `import-build.js` |
| `tools/` | The quality gates: `crap.mjs`, `quality-baseline.mjs`, the gated list `gated-js.txt`, the legacy floors `quality-baseline.json` |
| `tests/` | Unit tests, jsdom journeys, Chromium journeys, Electron journeys, package and visual suites (`scripts/test-lists.js` says which is which) |

## Workflow

Work runs as slices on streams (`docs/WORKFLOW.md`, ADR 0005). A stream is a GitHub issue labelled `stream`; it holds the goal, its paths, what's done, the next slice and the owner's open questions.

> **Two-week rate (to 24 Dec 2026, ADR 0005).** Slices up to about 1,200 changed lines outside tests. Nothing else changes. On 24 December it returns to about 400 unless the owner extends it.

- **A slice** is one pull request that one session finishes and proves: one stream, about 400 changed lines outside tests (about 1,200 at the two-week rate). If it grows, land a working part and write the rest into the stream's issue as the next slice.
- **Before writing code**, read the stream's issue and list the open pull requests. If one changes files your slice will change, stop and say which.
- **Slice sessions don't start other sessions.** The owner's orchestrating session may start slice sessions, each from its stream's issue.
- **Label the pull request** `slice:routine` (tests, gates and proof fully define "done") or `slice:design` (an ADR, a new place or behaviour, a change to what is stored or sent). A routine slice that fails its checks twice stops and asks for a design session.
- **Decide what is easy to undo**: take your recommendation, record it in the pull request, carry on. Wait for the owner only for anything hard to reverse, a change to what the app stores or sends, a new dependency the app ships, a looser gate or floor, or spending money.
- **Ask the owner** as a comment on your pull request in the form in `docs/WORKFLOW.md` ("Asking the owner"), add `needs-owner` and end your turn. A decision already recorded under "Owner decisions" in a stream's issue is answered: follow it without asking again.
- **A session ends when it hands its pull request on** (ADR 0018): with the code done and `npm run prove` passing, it writes the `## Handover` section of the description (`### Done`, `### What a user can now do`, `### Next slice` written so a fresh session can start from it alone, with what you learnt, and `### Open questions`), marks the pull request ready, sends the orchestrating session "<slice> ready: <url>", stops watching the pull request (`unsubscribe_pr_activity`) and ends its turn. It doesn't wait for CI or update the stream's issue: the orchestrator copies the handover there when it merges, and relays a CI failure back to the session.

## Standards

Clean Code, written test-first: a failing test before the fix or feature, then the code. Logic stays pure and in Node-testable modules; the browser, Electron, storage and the network sit at the edges (`tests/architecture.test.js` holds the boundaries).

| Tier | Gates |
|---|---|
| All code | ESLint (`npm run lint`), architecture tests pass, `write_on.html` is a fresh build |
| Gated modules (`tools/gated-js.txt`) | every function cyclomatic complexity ≤ 10 and CRAP ≤ 15; every module ≥ 90 % line and ≥ 90 % branch coverage |
| Legacy modules (`tools/quality-baseline.json`) | coverage floors only rise; the count of functions over complexity 10 or CRAP 15 only falls |
| UI and desktop | a journey for every user flow: jsdom for logic and wiring, Chromium for storage, layout and focus, Electron for the desktop app |

New modules start on the gated list; the baseline refuses any module it has not recorded. Bring a legacy module within the gates, then move it to the list in the same pull request. Once listed, a module stays within the gates.

## Boundaries

- Credentials (AI keys, Ghost admin key, LinkedIn tokens) are session-only: never persist them, log them or put them in test fixtures. The one exception is the hosted app (ADR 0006): a signed-in user may store their AI keys on its server, encrypted, deletable, never logged, and never sent back to the page: its AI calls then go through the server's relay; and, on the same terms, their Readwise access token, with which the server reads their Readwise library for them (ADR 0070). The offline page and the desktop app keep them session-only.
- The Electron window shows only the app's page; links open in the default browser (`electron/navigation.js`). Keep `contextIsolation` on and `nodeIntegration` off.
- The built page loads nothing from the network: no external scripts, styles or fonts. The one file it may ask for is the drawing bundle beside it, from the app's own files, when a drawing is opened (ADR 0044); the bundle itself can fetch nothing. Served by the hosted app, it talks only to its own origin (`connect-src 'self'`, ADR 0006).
- Fonts are embedded under their licences (SIL OFL 1.1); add only fonts whose licence allows it.
- The desktop app's spellchecker fetches nothing: it checks only the languages whose dictionaries are shipped (ADR 0051). Add a language only after reading its README in Chromium's dictionaries and recording a licence that allows shipping it.

## Checks and pushing

CI should confirm, not discover. Run the checks before pushing; push only what has passed, in batches (a milestone, the end of a block of work).

```bash
npm run check                   # lint, coverage, gates, legacy floors, jsdom journeys on the build
npm run test:browser            # Chromium journeys (storage, layout, focus)
npm run test:electron           # Electron journeys (needs a display; Linux uses xvfb-run)
npm run prove -- --body pr.md   # everything, the Windows package included; writes the proof block
```

- **The proof** is the merge gate: before marking a pull request ready, commit, run `npm run prove -- --body <file>` and put the block it writes into the pull request's body. It proves the head merged with `main` (ADR 0018) and names the head's tree. The Proof check fails while it is missing, failing or of another tree; a new commit makes it stale, a later `main` doesn't. A conflict with `main` is a failed `merge-main` row: merge `main`, resolve, commit and prove again.
- Never skip, disable or delete a test to get a green check. Never loosen a floor in `quality-baseline.json` or a gate in `tools/crap.mjs` without the owner's yes.
- After changing anything under `src/`, run `npm run build:html` and commit `write_on.html` with it (`tests/architecture.test.js` fails a stale build).
- Open pull requests as drafts; one pull request per session; a slice starts from `main`, never stacked.
- Never wait on a timed check-in. A session that has handed on is woken only by the orchestrator relaying a failure (or the owner answering a `needs-owner` question, which it stays subscribed for). If CI fails, reproduce it locally, fix it, push once, prove again and hand on again; re-run a job only after an infrastructure failure before any test ran, once.

## Merging

When the proof passes and its description says what it contains, what was tested and the handover, mark your pull request ready and send the owner's orchestrating session "<slice> ready: <url>" (ADR 0018). That session merges it when Checks, Proof and `land` pass on its head, after reviewing the diff (ADR 0005); `land` is advice, not a gate. Slice sessions don't merge, and the owner doesn't approve pull requests. The merging session reads these protected areas line by line before merging: `electron/main.js`, `electron/preload.js` and `electron/navigation.js` (ADR 0003), `.github/workflows/`, `tools/crap.mjs` and `tools/quality-baseline.json` (the gates and the floors), and `.claude/`. Never push directly to `main`. One feature per pull request.
