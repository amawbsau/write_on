# A UI part per place: `src/<place>-ui.js`, installed by app.js with one app context

**Status: decided by Claude, 20 December 2026 (stream #188, slice 7 `app-split`, step 1).** From the design review of 19 December, which the owner accepted whole. Nothing stored or sent changes.

**Amended 31 December 2026 (the cut, removal 21; [CUT.md](../CUT.md)):** Keep writing's chain calendar, milestones and weekly recap are gone, with `writing-chain.js` and `milestones.js`, and the app context's `setChainOptions`. The part and these rules stand.

## Context

`src/app.js` is one closure of about 19,300 lines and 1,000 functions, with a state bag of about 150 keys. Its banner comments already name its places (Keep writing, Starter, the Drafts list, Alternatives, Overflow, the Lab, Publish Studio, the hosted app), but a reader finds a place only by searching, and no place can be held to the gates on its own: app.js is a legacy module with 92 functions over complexity 10. Every ADR since 0006 adds "a block in `src/app.js`", so it only grows.

The logic side has a paved road: one gated, Node-tested module per feature (ADR 0001). The UI side had none. The Keep-writing block already read the right way: all its rules in gated modules (`writing-log.js`, `writing-chain.js`, `sprints.js`, `milestones.js`), app.js only drawing and wiring.

## Decisions

1. **A place a writer sees is a UI part**: `src/<place>-ui.js`, a browser script that registers one global, `WriteOn<Place>Ui = { install: install }`, and nothing else. It reads the logic modules it uses from `globalThis` when it loads, as app.js does.
2. **`install(app)` wires the part to the app context and returns what app.js still calls** (for Keep writing: `renderEntryPoints`, `syncSettingsFields`, `bind`, `liftNudge`). The part's own state that nothing else reads (the month the calendar shows, the sprint's and the nudge's timers) lives in `install`'s closure, not in `state`. Settings and anything stored stay in `state`, where saving and sync find them.
3. **The app context is one object app.js builds once, `appContext`**, right after its own helpers: `state`, `el`, `showToast`, `saveSettings`, `scheduleSave`, `activeDoc`, `modal` (`open`, `close`, `closePopovers`) and `log` (the writing log's `load`, `save` and the `shown` log with other devices'). A member a part needs from something app.js still owns (Keep writing's `noteDraftEdit`, `draftTitle`, `setChainOptions`) is added by name, and leaves when its owner moves into a part. The context holds app.js's own functions, not copies, so a part calls exactly what app.js did.
4. **app.js still loads last** and calls each `install` where the block used to be, once, before `init` runs: `var keepWriting = globalThis.WriteOnKeepWritingUi.install(appContext);`. Each part goes into `SOURCE_SCRIPTS` just before `app.js`, after every logic module.
5. **A new part starts on the gated list** (`tools/gated-js.txt`): every function complexity ≤ 10 and CRAP ≤ 15, the module ≥ 90 % line and branch coverage from the jsdom journeys, which run each source file under its own path. A part is moved first when its functions are already small; a function over a gate is split as it moves, and nothing else is rewritten.
6. **`tests/architecture.test.js` classes every `src/*-ui.js` as UI** (it may use the page), and checks that each registers `WriteOn…Ui = { install: install }`, loads before app.js, and is installed by app.js with `appContext`. app.js still loads last.

## Consequences

- A reader finds a place by its file name; a place is gated on its own, and app.js's legacy counts fall as each part leaves.
- Moving a part changes no behaviour: its journeys (jsdom and Chromium) pass unchanged, and the page's markup and stylesheet don't move.
- Undoing it is easy: a part's body can be pasted back into app.js and its `install` call dropped.
- The order of the remaining places, one per slice: the rest of Keep writing (goal bar, confetti, milestones and the weekly recap, where you left off), the Starter and a law a week, the hosted-app blocks, the Drafts list with folders and tags, then the Lab's places. The stream (#188) carries it.

**Amended 31 December 2026 (the cut, removal 22; [CUT.md](../CUT.md)):** the goal bar and the confetti are gone from the Keep-writing part, which keeps sprints, the nudge and where you left off.
