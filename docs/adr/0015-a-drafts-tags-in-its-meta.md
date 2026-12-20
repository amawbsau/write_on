# Tags: a draft's tags are a list in its meta, synced as meta; a `.md` export carries them as front matter

**Status: accepted, 14 December 2026.** The owner's brief "Tags and folders" (#91 item 1, confirmed 13 December 2026, scheduled 14 December as slices WH18 and WH19 in #22) approves storing a draft's tags in `doc.meta`, offering the tags already used, filtering the Drafts list by tag chips with the search box, and carrying tags as `.md` front matter `tags: [a, b]` on export and import. Folders came first (ADR 0013); slice WH19 brings tags.

## Context

A draft is stored whole in `writeon_docs_v1` (with the IndexedDB recovery copy, ADR 0002); the hosted app's sync sends its title, working Markdown and `meta`, less `LOCAL_ONLY` (`src/sync.js`), and the server keeps `meta` as given (ADR 0006). A draft's folder is `meta.folder` and the list of folders a setting (ADR 0013). Finished and Recently deleted are `meta.finished` and `meta.deletedAt` (ADR 0012).

## Decisions

1. **A draft's tags are `meta.tags`, a list of strings** (`src/tags.js`). Absent means none; removing the last tag removes the field. A tag typed is trimmed, made one line, loses a leading `#`, commas and square brackets, and is at most 40 characters. Tags compare without regard to case: a draft holds each once, and a tag typed that another draft already uses takes that spelling.
2. **The tags travel as meta.** `tags` is not in `LOCAL_ONLY`, so the sync sends it and another device takes it with the draft; the server needs no change. A Source round trip keeps it (`Tags.metaFields`, beside `Folders.metaFields`).
3. **No setting.** The tags offered and the chips shown are the tags drafts use (every draft not in Recently deleted), so there is no empty tag and nothing that stays on one device. The chips chosen to filter the list are kept for the session only.
4. **Tags are separate from folders and from the lists of ADR 0012.** Finishing, deleting, restoring, moving back or filing leaves `meta.tags` alone. The chips filter Drafts, Finished and Recently deleted alike, together with the search box: a draft shows when it matches the search and has every chosen tag; a folder holding a match opens.
5. **Deleting a tag never deletes a draft.** A chip's × takes the tag off every draft (Recently deleted ones too), with Undo for a few seconds.
6. **A `.md` export starts with front matter when the draft has tags**: `---`, `tags: [a, b]`, `---` and a blank line. A tag YAML would misread (a `:`, a quote, `true`, a leading digit) is written in double quotes. This covers Export Markdown, Share Markdown and each file in "Back up all drafts". Opening a `.md` file reads `tags:` from leading front matter (`[a, b]`, `a, b` or a YAML list) and takes those lines out; the block goes when tags were all it held, and any other keys stay in the text as before. A draft with no tags exports exactly as before. **The working `.md` (Save, Save as) carries no front matter**: its format is unchanged, so saving a file that was opened with front matter writes it without (the tags stay with the draft). Nothing else goes in front matter.

## Consequences

- Undoing this is easy: dropping `meta.tags` and the front matter leaves drafts as they were; nothing else reads them.
- An older copy of the app on another device ignores the tags and keeps the field when it saves (it sends `meta` as it has it). An older copy opening an exported `.md` with tags shows the front matter as a rule and a paragraph, as it would any file's front matter.
- Renaming a tag isn't offered yet: delete it and add the new name on each draft. It can come later as one step.
- Tested by `tests/tags.test.js` (the rules and the front matter round trip), `tests/sync.test.js` (tags travel), `tests/tags.e2e.test.js` (the row and the page, the chips with the search, Undo, Finished, export and import, the backup, Source) and `tests/tags.journey.test.js` (Chromium: across a reload, suggestions, 44 px targets on a phone).

## Amendment, 20 December 2026: Copy Clean Markdown stays body-only

The owner decided (PR #192, design review item 9) that **Copy Clean Markdown carries no front matter**: a copy is for pasting as prose into another editor or an email, not a file. Export, Share and Backup keep the `tags:` block (§6).
