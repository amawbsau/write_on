# One word for one thing: take, snapshot, version, channel copy, ghost and blog, draft lists, review ink

**Status: decided by the owner (the words for copies, 20 December 2026, https://github.com/amawbsau/write_on/issues/184#issuecomment-7878387945) and by Claude (the rest), 20 December 2026 (stream #189, slice 5 `names`).** From the design review of 19 December, which the owner accepted whole. Nothing stored or sent changes.

**Amended 31 December 2026, by the cut** ([CUT.md](../CUT.md), removal 23): the Lab's hand-drawn findings are gone, so decision 5's ink has nothing to name, and `src/review-ink.js`, its stylesheet and the words "ink" and "Show the ink" with it. A margin note is still a Tufte note. `settings.reviewNotes` stays stored (decision 6), read by nothing.

## Context

Four words each named two or more things. "Version" was a take ("One version so far… Write another version"), a Time-Lapse snapshot ("Restore this version"), a copy on the server and a linked copy for another channel, in an app whose tagline is "Alternative control, not version control". "ghost" was ghosted text and the Ghost blog platform, sometimes in one function. "Shelf" was the Drafts sidebar's three lists and the proof shelf. "Margin note" was the Tufte note and the Lab's hand-drawn findings (`src/margin-notes.js`); Overflow's scratch notes were called margin notes in a comment too.

A writer who learnt "take" met "version" in the same popover; a session asked to "fix margin notes" had first to work out which feature.

## Decisions

1. **The words are in `docs/GLOSSARY.md`**, one row per thing: the word, what it means, what it is not, its names in code, and what is stored or sent under an older name. A new name is checked against it; a new thing gets a row.
2. **A take is a take; Time-Lapse keeps snapshots; only the server's copies are versions; a linked copy for a channel is a channel copy** (the owner's answer to question 3).
3. **ghost is ghosted text; the platform is Ghost in the page and `blog` in code** (`publishCurrentDraftToBlog`, `showBlogHelp`, `blogHelpPlaces`).
4. **Shelves are the proof shelf, customer words and swipe file; the Drafts sidebar has lists**: `src/draft-shelf.js` is `src/draft-lists.js` (`WriteOnDraftLists`, `listOf`), and `drafts-ui.js` says `showList`, `LIST_NAMES`, `state.draftsList`.
5. **A margin note is a Tufte note; the Lab's hand-drawn findings are its ink**: `src/margin-notes.js` is `src/review-ink.js` (`WriteOnReviewInk`), its stylesheet `src/styles/review-ink.css`; the page calls it "The Lab's ink, by hand" and "Show the ink".
6. **Stored names and anything sent stay as they are**: `settings.ghost`, `meta.ghostPost`, `settings.reviewNotes`, `meta.sibling`, `/api/shelves`, `/api/drafts/versions`. The glossary's last column lists them, so the old word there is expected.
7. **`tests/vocabulary.test.js` holds the page's words** for takes, Time-Lapse, channel copies and the ink, so "version" or "margin notes" don't creep back.

## Consequences

- A renamed module keeps its gates: its line in `tools/gated-js.txt` moves to its sorted place, and its tests are renamed with it.
- DOM hooks named for the old words (`data-shelf`, `#draftsShelves`, `#altOneVersion`, Publish Studio's `ghost…` ids, the `'ghost'` Publish tab key), the `wo-btn-ghost` button style and `src/publishing.js`'s Ghost functions are renamed in later slices of stream #189; the glossary lists them until then.
- Undoing it is easy: each rename is mechanical, and nothing stored changed.
