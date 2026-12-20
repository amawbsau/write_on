# core.js's subjects move into modules that require it; the Lab is the first

**Status: decided by Claude, 20 December 2026 (stream #187, `core-split`, the Lab).**

core.js names seven subjects in its header: the document model and its Markdown, live stats, the Lab and trims, the .docx and LaTeX exporters, the offline dictionary and the AI provider adapters. Stream #187 moves each subject but the document into a gated module of its own. Which way those modules depend on core.js is decided once, here, so each later move follows it.

## Decisions

1. **A subject moved out of core.js requires core.js, never the other way.** The document model (`resolveCleanBlocks`, `stripMarkdownFormatting`, `nextId`, …) stays in core.js; a subject reads drafts through it. In the page, the subject's module loads after core.js (`SOURCE_SCRIPTS`); in Node it takes core.js with `sibling('WriteOnCore', './core.js')`. core.js never requires a subject at load: a Node cycle would hand one of them a half-built `{}` (learnt in `core-facade`).
2. **The Lab is `src/lab.js` (`WriteOnLab`), gated:** `analyzeLab`, `LAB_LENSES`, `LAB_CHECKS`, `LONG_SENTENCE_WORDS`, `VERY_LONG_SENTENCE_WORDS` and `PASSIVE_RE`, with the requires only the Lab needs (quotes.js, phrase-pattern.js, articles.js, phrase-lists.js), which core.js drops. style-guides.js takes the lenses, the passive pattern and the engine from lab.js. It loads core.js, lab.js, style-guides.js.
3. **Until app.js's call sites move, core.js keeps the subject's names app.js calls as forwards that look the module up at call time** (`Core.analyzeLab`), not at load. Constants app.js doesn't use leave core.js at once. Each forward is deleted in the slice that moves app.js's calls (lane D holds app.js).

## Consequences

- A subject's tests require its module, not core.js's re-export; one test proves each remaining forward answers like the module.
- The deterministic trims (`proposeOfflineTrims`, `applyTrimToVariant`) stay in core.js for now; they go with the offline takes (`offline-takes.js`).
- The Lab's findings are unchanged: the golden style-guide fixture and the Lab journeys pass as they were.
