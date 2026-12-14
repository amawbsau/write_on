# The offline thesaurus: Open English WordNet 2024, embedded in the page

**Status: accepted, 13 December 2026.** The owner's decisions of 13 December 2026 are recorded in issue #21 ("Owner decisions": "the owner's iPad feedback", item 3, and "the thesaurus is all of Open English WordNet"); slice U11b brings it. The review that measured the candidates is `docs/reviews/2026-12-13-owner-ipad-feedback/README.md` (branch `claude/review-owner-ipad-feedback`), item 3 and its follow-up.

## Context

Offline, ?? had only the hand-written list in `src/core.js`: 149 headwords, chosen for the welcome text. "Frequently" got nothing. The page loads nothing from the network (`CLAUDE.md`, "Boundaries"), so a thesaurus has to be in the page. That is the first third-party data the app ships, and it makes the page about half as large again.

## Decisions

1. **The source is Open English WordNet 2024** (CC BY 4.0, derived from Princeton WordNet under the WordNet 3.0 licence). The review compared it with Moby Thesaurus II (loose associations), LibreOffice's MyThes (an older WordNet with an unclear licence), Roget's 1911 (archaic, by category) and Wiktionary (share-alike, patchy); OEWN was the precise one with a clear licence.
2. **Every one-word headword is kept, with its plain synonyms** (the owner's choice of the whole list over the review's 30,000-word cut): a synonym is one or two lower-case words, each in common use by SUBTLEX-US; a headword keeps at most eight, grouped by part of speech. 34,590 headwords, 1.28 MB in the page, about 488 KB gzipped.
3. **The data is generated, not written**: `scripts/build-thesaurus.js` makes `src/thesaurus-data.js` from the release (checked by its SHA-256) and SUBTLEX-US's word list, which only chooses words and isn't shipped. Neither input is committed. The licence is, in `licences/open-english-wordnet.md`, and the credit with the WordNet 3.0 notice is in the page, under Settings › Suggestions & AI.
4. **The hand-written list still comes first**, then WordNet for the word; then the word's other one-word takes are pooled in, each with its hand-written words and then WordNet's (option 3A). The takes come after the word's own synonyms so their meanings don't drift ahead of it. A hint from the word before it (a determiner, "to", "very"; `-ly`) puts the matching part of speech first, so "the word" gets nouns before verbs.
5. **The lookup is its own gated module**, `src/thesaurus.js`: a form is found by its lemma (cities, buried, hoping) and the synonyms are given back in that form; a noun or verb with irregular forms is never inflected (the data marks it), so it offers no "runned".

## Consequences

- `write_on.html` grows from 2.32 MB to 3.62 MB, and the iPad and desktop builds by the same. The hosted app sends it gzipped.
- The data is parsed once, the first time ?? looks a word up.
- Replacing the source, or cutting it down, is a new run of the script and a new decision here.
- **14 December 2026, slice DR11 (issue #21, design review 2 finding 5):** the script now marks where each part of speech's first sense ends (a `;` in the group; no word added or dropped, 5.6 KB more). ?? still offers every sense; Echo Radar's "+ Take" chips offer only the hand-written list and the first sense of the word's part of speech in its sentence (`Thesaurus.firstSense`, `Core.suggestEchoTakes`), and no chip when none is left.
