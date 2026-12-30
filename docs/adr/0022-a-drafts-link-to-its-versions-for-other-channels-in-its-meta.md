# One idea, many channels: a draft's link to its versions for other channels is a group and a channel in its meta

**Status: accepted, 15 December 2026.** The owner marked M2 (one idea, many channels) "do now" on 15 December 2026, and said yes the same day to storing what its card said it would store: the link between sibling drafts, in each draft's own data, sealed, synced, in backups and deleted with the draft, like the brief (stream #147, "Owner decisions"). Slice TS4 builds it.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): channel copies are gone: the Lab's Channels section, making and unlinking copies, the check across them and their previews (`src/channels.js`, `channels-ui.js`, `channel-preview.js` and `Drafts.copiedToSibling`). Every draft stays, the copies as ordinary drafts. `meta.sibling` is still carried, on the device, in sync and through Source view, read by nothing (`tests/cut-channels.e2e.test.js`, `tests/sync.test.js`).

## Context

A draft is stored whole in `writeon_docs_v1` (with the IndexedDB recovery copy, ADR 0002); the hosted app's sync sends its title, working Markdown and `meta`, less `LOCAL_ONLY` (`src/sync.js`), and the server keeps `meta` sealed as given (ADR 0006). The brief, the kind of piece and the plan checks are already fields in `meta` (#42 CM1, ADR 0019, ADR 0020); a draft's folder and tags are too (ADR 0013, ADR 0015). Channel previews (CM8, `src/channel-preview.js`) show where a draft is cut off in a LinkedIn feed, an inbox, a search result and a Ghost excerpt.

## Decisions

1. **Each version is a draft of its own.** "+ LinkedIn post", "+ Email", "+ Web page" or "+ Case study" in the Lab's Channels section copies the open draft (its working Markdown, images, brief, the checks' switch, kind of piece, folder and tags) into a new draft titled "<title> · <channel>" and opens it. The versions are then written separately; nothing is kept in step.
2. **The link is `meta.sibling`**, `{ group, channel }` (`src/channels.js`): `group` a string of at most 80 letters, digits, `-` and `_`, named after the first draft (`g-<id>`); `channel` one of `linkedin`, `email`, `web`, `casestudy`, or `''` for the original. The draft the first version was made from joins the group as the original. A draft with no link has no field. The author can change a draft's channel or unlink it ("Unlink this draft" removes the field); deleting a draft takes its link with it, and a deleted draft is left out of its group.
3. **It travels as meta.** It isn't in `LOCAL_ONLY`, so the sync sends it sealed, the server's backups hold it, and a Source round trip keeps it (`Channels.metaFields`). The server needs no change. Nothing else is stored: folders and tags (WH18, WH19) are copied to the new version, not shared.
4. **The check across the group only asks**, offline: a figure two versions give with no value in common, keyed by its unit and the word after it ("75% lower" here, "80% lower" there: "Which is right?"); a claim (CM2's superlatives, green and certification claims) only one version makes; calls to action that ask for different things. Each question has a button per version that opens it at the words.
5. **Shown only while the draft has the checks on**, for a marketing piece, a draft with no kind, or one already linked (a strategy or a decision memo isn't offered channels). Each version shows its channel's CM8 previews: a LinkedIn post its fold, an email its inbox row, a web page and a case study their search result and excerpt.

## Consequences

- Undoing this is easy: dropping `meta.sibling` leaves every version as an ordinary draft; nothing else reads it.
- An older copy of the app keeps the field when it saves (it sends `meta` as it has it) and shows the versions as separate drafts.
- Tested by `tests/channels.test.js` (the link, the group, the check), `tests/sync.test.js` (it travels) and `tests/channels.e2e.test.js` (the Channels section in jsdom: hidden with the checks off and for a strategy, a version made and stored, a figure that disagrees opened in its version, the channel changed, unlinked, Source).
