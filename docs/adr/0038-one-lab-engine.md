# One Lab engine: the Lab guide's lenses are views of analyzeLab

**Status: decided by the owner (question 1, 20 December 2026, #184) and Claude, 20 December 2026 (stream #187, `lab-engine`).**

The Lab's always-on findings (`Core.analyzeLab`) and the Lab guide's six optional lenses (`analyzeLabGuideLenses` in style-guides.js) were two engines running the same checks with different lists and words: long sentences at 25 and 35 words in both, a filler list of 45 in one and 22 in the other, the passive pattern pasted twice, and the repeated-word check called `echo` in one and `grammar` in the other. One sentence was "Winding" in the Lab and "Long" in the lens. The owner's answer: one engine, `analyzeLab` with every lens on.

## Decisions

1. **`Core.analyzeLab(doc, lensIds)` makes every check**, each finding of one kind with one name and one message: `repeatedWord`, `article`, `spaceBeforePunctuation`, `passive`, `expletive`, `adverb`, `longSentence`, `veryLongSentence`, `convoluted`, `overFormal`, `filler`. With no lens named it runs them all. `Core.LAB_LENSES` says which kinds each lens shows (grammar, weak, long, convoluted, tone, filler); `LONG_SENTENCE_WORDS` (25) and `VERY_LONG_SENTENCE_WORDS` (35) are its thresholds and `PASSIVE_RE` its one passive pattern, which the style guides read too.
2. **A lens is a view.** `Guides.analyzeLabGuideLenses(doc, ids)` is the engine's findings for the lenses on, shaped as page marks; `Guides.LAB_GUIDE_LENSES` is `Core.LAB_LENSES`. The weak lens now marks the passive words and the adverbs it finds, and the expletive opener's sentence, rather than every sentence with a passive in it.
3. **One filler list and one over-formal list, in src/phrase-lists.js** (`FILLER`, `OVER_FORMAL`, read with `entries`), not among the phrase lists' own `LISTS`. The filler list is the Lab's 45 and "arguably".
4. **The Lab's list of cards shows only the kinds it has a card for** (`src/lab-view.js` KINDS): long and very long sentences, passive, filler, repeated word, adverb. The kinds only the lenses showed before (a/an, a space before punctuation, an expletive opener, a convoluted sentence, an over-formal word) still only mark the page through their lens, and they don't hide another lens's card at the same words. Giving them cards is a later decision.
5. **The repeated-word kind is `repeatedWord`** ("A repeated word: “the the”."), not `echo`, which is Echo Radar's lens. The Lab's ignored findings are kept for the session only, so nothing stored changes.

## Consequences

- The Lab's cards are unchanged except for "arguably" (now filler, not an adverb) and the repeated word's description; the lenses' marks change as listed in the pull request that made this decision.
- core.js loads after articles.js and phrase-lists.js (`SOURCE_SCRIPTS`), which it requires.
- app.js still computes the Lab twice a render (once for the cards, once for the lens marks). Deriving the marks from `state.labReport` is lane D's to do; when the Lab moves out of core.js (`core-split`), `analyzeLab` and `LAB_LENSES` go with it.
