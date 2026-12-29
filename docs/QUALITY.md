# Quality gates

drafti.ng holds its code to the gates MUAM uses (MUAM's `docs/QUALITY.md`), adapted to plain
JavaScript and `node:test` ([ADR 0001](adr/0001-adopt-muam-quality-gates.md)). The tools are
MUAM's, ported: `tools/crap.mjs` is MUAM's `frontend/tools/crap.mjs` without TypeScript.

## The gates

Per function:

- cyclomatic complexity ≤ 10 (ESLint's `complexity` rule);
- CRAP ≤ 15, where CRAP = c² × (1 − cov)³ + c, and cov is the function's combined line and
  branch coverage (covered statements plus covered branch outcomes, over their total). A nested
  function's body counts for it, not for the function around it.

Per module: at least 90 % line coverage and 90 % branch coverage.

## Which modules they hold

**Gated modules** are listed in `tools/gated-js.txt`, sorted, one per line
(`tools/gated.test.mjs` keeps it so). Every function and the module as a whole must be within
the gates. New modules start here. Today: `electron/navigation.js`, `electron/ipc-guard.js`, `electron/window-options.js`, `electron/launch.js`, `electron/spelling.js`, `electron/about.js`, `electron/recent-files.js`, `electron/disk-check.js`, `electron/app-menu.js`, `src/menu-bar.js`, `src/browser-files.js`, `src/critic-marks.js`, `src/critic-tags.js`, `src/critic-file.js`, `src/critic-tagged.js`, `src/critic-own.js`, `src/critic-plain.js`, `src/critic-place.js`, `src/critic-read.js`, `src/review-marks.js`, `src/review-ui.js`, `src/storage-policy.js`,
`src/windows.js`, `src/windows-ui.js`, `src/open-fields-ui.js`, `src/device-db.js`, `src/recovery-ui.js`, `src/damaged.js`, `src/damaged-ui.js`, `src/whose.js`, `src/whose-ui.js`, `src/toolbar.js`, `src/drafts.js`, `src/draft-lists.js`, `src/finish.js`, `src/overflow-bin.js`, `src/overflow-cards.js`, `src/typing-pause.js`, `src/backups.js`, `src/typewriter.js`, `src/folders.js`, `src/tags.js`, `src/commands.js`, `src/find.js`, `src/alternatives.js`, `src/settings-view.js`, `src/consistency.js`, `src/slips.js`, `src/phrase-lists.js`, `src/watch-list.js`, `src/brief.js`, `src/claims.js`, `src/experiments.js`, `src/estimates.js`, `src/readers.js`, `src/marketing-checks.js`, `src/jargon.js`, `src/channel-preview.js`, `src/channels.js`, `src/channels-ui.js`, `src/lab-plan-ui.js`, `src/prompt-cards.js`, `src/piece-kinds.js`, `src/strategy.js`, `src/shelves.js`, `src/problem-log.js`, `src/positioning.js`, `src/positioning-laws.js`, `src/ladder.js`, `src/skim.js`, `src/review-ink.js`, `src/show-words.js`, `src/shown-images.js`, `src/rhythm.js`, `src/readability.js`, `src/repeats.js`, `src/read-aloud.js`, `src/preflight.js`, `src/notes.js`, `src/lab-view.js`, `src/focus-view.js`, `src/line-nav.js`, `src/thesaurus.js`, `src/thesaurus-data.js`, `src/links.js`, `src/md-formats.js`, `src/emphasis.js`, `src/part-format.js`, `src/md-import.js`, `src/md-sections.js`, `src/view-mode.js`, `src/writing-log.js`, `src/writing-chain.js`, `src/account.js`, `src/sync.js`, `src/synced-lists.js`, `src/shelf-sync.js`, `src/history.js`, `src/source-text.js`, `src/snapshots.js`, `src/outline.js`, `src/feedback-only.js`, `src/readers-report.js`, `src/ai-keys.js`, `src/latex-bundle.js`, `src/tour.js`, `src/docx.js`, `src/latex.js`, `src/welcome.js`, `src/transport.js`, `src/ai-providers.js`, `src/offline-takes.js`, every module of the hosted app's server (`server/main.js`, `server/lib/*.js`, [ADR 0006](adr/0006-a-hosted-multi-user-write-on.md)) and the gate tools themselves. The baseline's scope covers `src/`, `electron/`, `server/` and `server/lib/`, so a module in any of them that is neither gated nor recorded fails.

**Legacy modules** are the modules that existed when the gates were adopted. They are far from
the gates (`src/app.js` alone has 92 functions over complexity 10), so they are held to a
ratchet instead, as MUAM holds its migrated code: `tools/quality-baseline.json` records, per
module, its line and branch coverage and how many of its functions are over each gate. A change
may raise coverage and lower those counts, never the reverse. `npm run baseline` checks;
`node tools/quality-baseline.mjs --update` records improvements and never loosens a floor.

The baseline also refuses a module it has not recorded: a new module goes on the gated list.
`--adopt` (record every module as it is) was used once, when the gates were adopted.

**Wiring**: `electron/main.js` and `electron/preload.js` run only inside Electron, where c8
can't measure them. Only their complexity count is held; the Electron journeys cover them.

The gates are a ratchet. To bring a legacy module within them: refactor it, test-first, until
`node tools/crap.mjs <module>` passes, then move it from the baseline to the gated list in the
same pull request. Each such pull request's body has a before/after table of complexity and
CRAP for the functions it touched (`npm run gates:table`, or `node tools/crap.mjs --table <module>`).

## Coverage of the app

`npm run coverage` runs the unit, tool and jsdom tests under c8. The jsdom tests normally open
the built `write_on.html`, where every script is inline and coverage can't be traced to a file.
Under coverage (`WRITE_ON_SOURCE_SCRIPTS=1`) `tests/helpers/app-dom.js` opens the same page built
without its inline script and runs each `src/*.js` under its own path, in the same order, so the
report maps to `src/`. Both ways run the same code, so the checks run the jsdom journeys once,
under coverage, and give the built page a short smoke set (`tests/built-page.smoke.test.js`): it
boots with every module the build names on `globalThis`, a draft is typed, saved and read back,
and the Lab and Settings open ([ADR 0007](adr/0007-run-each-check-once.md)).

The report is `coverage/coverage-final.json` (istanbul format); `npm run gates` and
`npm run baseline` read it, so run coverage first.

### How long it takes

The jsdom journeys are nearly all of it, and opening the page is most of a journey. Three things
keep that cheap, with the same page, tests and figures:

- `tests/helpers/app-dom.js` gives jsdom the stylesheet as text once the markup is parsed. Its HTML
  parser reads 600 KB of CSS a character at a time.
- `tests/helpers/selector-cache.js` lets jsdom keep every selector it has compiled. It keeps 1000,
  and the stylesheet has over 1600, so each `getComputedStyle` compiled them all again.
- `scripts/coverage.js` runs half as many files again as there are cores (six on four, in about
  4 GB), as a journey spends about a third of its time waiting for the app's own timers.

### Coverage in parts

`npm run coverage -- --part 2/3` runs one part of the test files and leaves what V8 recorded in
`coverage/part-2/`; `npm run coverage -- --merge` makes the one report from every part. CI runs the
parts as jobs side by side and `checks` merges and judges them; the proof runs the whole on one
machine. `scripts/coverage-parts.js` deals the files out by size, so a new test file is in a part
without being listed, and the merge is refused unless every file ran, and passed, in exactly one
part. The report is made from the same recordings either way, so what is judged is the same.

## Architecture

`tests/architecture.test.js`:

- the logic modules (`core.js`, `ai-providers.js`, `publishing.js`, `spellcheck.js`, `storage-policy.js`, `windows.js`, `toolbar.js`, `drafts.js`, `draft-lists.js`, `finish.js`, `overflow-bin.js`, `overflow-cards.js`, `typing-pause.js`, `backups.js`, `typewriter.js`, `folders.js`, `tags.js`,
  `device-db.js`, `commands.js`, `find.js`, `alternatives.js`, `settings-view.js`, `consistency.js`, `slips.js`, `phrase-lists.js`, `watch-list.js`, `brief.js`, `claims.js`, `experiments.js`, `estimates.js`, `readers.js`, `marketing-checks.js`, `jargon.js`, `channel-preview.js`, `channels.js`, `prompt-cards.js`, `piece-kinds.js`, `strategy.js`, `shelves.js`, `problem-log.js`, `positioning.js`, `positioning-laws.js`, `ladder.js`, `skim.js`, `review-ink.js`, `show-words.js`, `shown-images.js`, `rhythm.js`, `readability.js`, `repeats.js`, `read-aloud.js`, `preflight.js`, `notes.js`, `lab-view.js`, `focus-view.js`, `line-nav.js`, `thesaurus.js`, `thesaurus-data.js`, `md-formats.js`, `view-mode.js`, `writing-log.js`, `writing-chain.js`, `account.js`, `sync.js`, `whose.js`, `synced-lists.js`, `shelf-sync.js`, `history.js`, `source-text.js`, `snapshots.js`, `outline.js`, `feedback-only.js`, `readers-report.js`, `ai-keys.js`, `latex-bundle.js`, `tour.js`, `style-guides.js`, `electron/navigation.js`) use no browser globals, except the network
  transport, `transport.js` ([ADR 0040](adr/0040-the-network-edge-is-one-module.md)), and every module is classed as logic, UI or wiring;
- each UI part (`src/<place>-ui.js`, [ADR 0037](adr/0037-a-ui-part-per-place.md)) is classed as UI,
  registers `WriteOn…Ui = { install }`, loads before `app.js` and is installed by it with `appContext`;
- every `src/*.js` is in the build, and `app.js` loads last;
- the committed `write_on.html` is a fresh build of `src/`, and loads nothing from the network;
- the drawing bundle is apart ([ADR 0044](adr/0044-drawings-excalidraw-as-a-bundle-beside-the-page.md)): the page's modules, `electron/`, `server/` and the build of
  `write_on.html` import neither React, Excalidraw, esbuild nor `drawing-src/`, and `drawing-src/` imports only React, Excalidraw and
  its own files; `tests/drawing-bundle.test.js` holds the committed `drawing/` to a fresh build, shippable licences and no address on the network;
- the server stands alone (`server/test/architecture.test.js`): it requires only Node's built-ins, its own
  files and its own dependencies, and nothing outside `server/` requires it;
- the Electron window keeps `contextIsolation` on, `nodeIntegration` off, no sandbox or web
  security switched off, and its navigation limited (ADR 0003).

## The checks

| Command | Runs | Where |
|---|---|---|
| `npm run lint` | ESLint recommended rules on all code; complexity ≤ 10 on gated modules | CI, proof |
| `npm run coverage` | unit, tool and jsdom tests, source files, under V8's coverage, reported by c8 | CI (in parts), proof |
| `npm run gates` | `tools/crap.mjs` on the gated list | CI, proof |
| `npm run baseline` | `tools/quality-baseline.mjs` on every module | CI, proof |
| `npm run test:dom` | the smoke set on the built `write_on.html` (the journeys ran under coverage) | CI, proof |
| `npm run test:browser` | Chromium journeys: recovery store, phone and iPad layout, focus, menus, the page served by the server | CI, proof |
| `npm run test:electron` | Electron journeys: boot, frameless switch, navigation, one copy, handed files, the window's place, which windows it closes; what the window, the bridge and the fused executable refuse (ADR 0087) | CI, proof |
| `npm run test:package` | builds every distribution; checks them; Electron journeys on the packaged `app.asar` | proof |
| `npm run test:visual` | pixel checks in Chromium (needs `npm run setup:visual` for the spelling dictionary) | proof, optional |
| `node scripts/run-tests.js windows` | `Write_On.exe` and the browser launcher from their zips, on Windows itself; `windows.yml` also runs the package tests and Electron journeys there | the Windows workflow, not required |

`npm run check` is the first five; `npm run prove` is all of them.

Reviews of the code as a whole go in `docs/reviews/` (the first:
[2026-12-11-rev-04.md](reviews/2026-12-11-rev-04.md); the UI review's slices:
[2026-12-11-ui-slices.md](reviews/2026-12-11-ui-slices.md)).

## Order

Bring the legacy modules within the gates in this order, smallest risk first, one module (or a
coherent part of `app.js`) per pull request, with no change in behaviour:

1. `src/audio.js` (no function over complexity; coverage only).
2. `src/style-guides.js`, then `src/spellcheck.js`.
3. `src/publishing.js` (its transport is now gated `src/transport.js`).
4. `src/core.js`, by area: parser and serializer, stats, trims and offline takes (gated `src/offline-takes.js`; the Lab is gated `src/lab.js`), exporters (Word is gated `src/docx.js`, LaTeX `src/latex.js`); the AI adapters are gated `src/ai-providers.js`.
5. `src/app.js`, by place: storage and settings, the editor, alternatives, the Lab, Overflow,
   menus and modals, publishing. Each part that becomes its own module joins the gated list:
   a place a writer sees becomes a UI part, `src/<place>-ui.js` (ADR 0037).
6. `electron/main.js`: the IPC handlers into small modules with their own tests.
