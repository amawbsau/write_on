# Each check runs once: Checks once per head, the jsdom journeys once, a smoke set on the build

**Status: accepted, 13 December 2026.** The owner's decision is recorded in issue #55 ("Faster checks, same gates", "Owner decisions", 13 December 2026); slice Q1 brings it.

## Context

The owner asked that the checks not prove too much at the cost of development velocity, while keeping every gate (ADR 0001). Measured on pull requests #43–#53, a slice took about 26 minutes from start to merge, and two things ran twice on code that had not changed:

- **Checks ran twice on each pull request's head.** `.github/workflows/checks.yml` listened for `ready_for_review` as well as `opened`, `synchronize` and `reopened`. A slice marks its pull request ready only once Checks has passed on that head, so the event re-ran the same 4.3 minutes on the same tree, and the merge waited for it.
- **The jsdom journeys ran twice in each place** (CI and the proof): once on the source files under coverage (`npm run coverage`, about 90 s) and again on the built `write_on.html` (`npm run test:dom`, about 72 s). Both runs execute the same code in the same order (`tests/helpers/app-dom.js`); only the packaging differs.

## Decisions

1. **Checks runs once per pull request head**: `pull_request` types `opened`, `synchronize`, `reopened`, and `push` to `main`. `proof.yml` is unchanged: it takes about ten seconds and must run on `edited`, when the proof block is pasted.
2. **Every jsdom journey runs once, under coverage, on the source files.** Coverage still includes every journey; the gates and floors read the same report.
3. **The built page gets a smoke set** (`tests/built-page.smoke.test.js`, the `SMOKE` list in `scripts/test-lists.js`), which `npm run test:dom` runs, and so the proof's `dom` step and CI's step on the built page. It checks what only the build can break: the page opens with its scripts and fonts inline, every module `scripts/build-single-html.js` names sets its `WriteOn…` global, KaTeX is bundled, a draft is typed, saved and read back after a reload, and the Lab and Settings open. It runs in about 3 s.
4. **No journey depends on behaviour only the built page has.** The source-mode page is the same template, styles and inlined fonts with the script left out; the source files then run in the build's order. The template carries no CSP meta (the hosted app's policy is a response header, ADR 0006), and the boot script is `src/app.js` itself. So no journey stays in the smoke set for that reason.
5. **What stays**: every gate and floor (`tools/crap.mjs`, `tools/quality-baseline.json` untouched), the architecture test that fails a stale build, the Chromium and Electron journeys, the proof and its tree check, and the deploy smoke job.

## Consequences

- A pull request's Checks finishes once per head, about 4.3 minutes less wait before merging, and each check run is about 70 s shorter.
- A fault that only a build could introduce, and that the smoke set does not exercise, would now be found by the Chromium or Electron journeys (which open the built page) rather than by the jsdom journeys. The smoke set is the place to add a check if one such fault is ever found.
- `tests/test-lists.test.js` holds the arrangement: every listed file exists, every jsdom journey is covered, the smoke set is not a second run of the journeys, `npm run test:dom` runs the smoke set, and Checks does not listen for `ready_for_review`.
