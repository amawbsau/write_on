# A word is letters, numbers and marks in any script; a sentence can start with any capital

**Status: decided by the owner (question 4, 20 December 2026, #184) and Claude, 20 December 2026 (stream #187, `words` slice 2).**

`src/words.js` (slice 1) held the rule every count shares: a word was ASCII letters and digits, Latin-1 and Latin Extended-A/B letters, and apostrophes, joined by hyphens or underscores. Greek, Cyrillic and every other script counted no words, Vietnamese words split at their tone marks, and `×` and `÷` (inside U+00C0–U+024F) counted as letters. The owner's answer: a word is what a reader counts as one, whatever its apostrophe or script.

## Decisions

1. **A word is a run of Unicode letters (`\p{L}`), numbers (`\p{N}`) and marks (`\p{M}`), and straight or curly apostrophes, joined by hyphens or underscores.** A combining accent or a vowel sign stays in its word. `×` and `÷` are no longer letters, so `3×4` is two words.
2. **A script written without spaces (Chinese, Japanese, Thai) counts one word for each run between punctuation or spaces.** Counting its words needs a dictionary (`Intl.Segmenter`, whose answers differ between engines); that is not done here. A later slice can add it if writers in those scripts ask.
3. **A sentence can start with a capital or a decimal digit in any script** (`\p{Lu}`, `\p{Lt}`, `\p{Nd}`), as well as a quote or a bracket, so a Greek, Cyrillic or accented-Latin sentence (`Émile left.`) is a sentence of its own. A caseless script never starts a sentence by this rule: its sentences are as the word rule's runs, one per paragraph unless a capital or digit follows the stop.
4. **The writing log's stored days are not migrated.** Its counts are words added at the time of each edit; days written before this change keep the counts they had.

## Consequences

- Every count that reads `src/words.js` moves together: the editor's word count and reading time (core.js), the style guides' counts and sentences (style-guides.js) and the words written per day (writing-log.js). Latin text in A–Z, Latin-1 and Latin Extended-A/B counts as before.
- The gated counters still outside `words.js` (prompt-cards, feedback-only, positioning, strategy) keep their own rules until their slices move them.
- Undoing this is one line each in `src/words.js`; the cost is the counts a writer has seen.
