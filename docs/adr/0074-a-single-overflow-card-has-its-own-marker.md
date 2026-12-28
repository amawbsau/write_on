# A single Overflow card has its own marker in the working .md

**Status: accepted by the owner, 25 December 2026 (stream #188, `one-card`).** How drafts stored before it are compared was decided by Claude and is easy to undo.

## Context

In the working `.md`, Overflow cards sit under `<!-- overflow -->` with `<!-- card -->` between them. With one card there was nothing between, so no marker. A section with no marker is read as files made by hand are: a card for each paragraph. A single card with a blank line in it therefore came back as several cards after Save and Open, a trip through Source, a channel copy or a sync to another device.

## Decisions

1. **When Overflow holds exactly one card, a `<!-- card -->` line is written before it**, whatever the card holds. With no card, or two or more, the file is written as before, byte for byte.
2. **The readers don't change.** An empty piece before the first marker was already passed over, by this app and by the one before #320 (`src/md-sections.js`), so an older app reads the new files too.
3. **A file with no marker reads as before**: a card for each paragraph. It can't say which was meant.
4. **What is only compared leaves that marker out.** Three things tell whether a draft changed by comparing its working Markdown: the sync's sum (kept in `writeon_sync_v1`), a file's `meta.fileMark` (ADR 0043), and "last edited" with the writing log. They use `serializeWorkingMarkdown(doc, { forComparing: true })`, which gives the text as older apps wrote it. Otherwise every draft with one card would count as changed after the update: sent again as a new version, kept twice when another device had changed it too, and shown as not in its file.

## Consequences

- A draft already saved or synced gets the marker when it is next edited, or saved to its file. Until then its stored copy still reads as a card for each paragraph elsewhere, as it did.
- Anything new that keeps or sends the text uses the plain call; anything new that only compares it uses `forComparing`. Dropping `forComparing` later would bring back the false changes once.
- On the hosted app, comparing a version saved before this with the draft now shows the marker as an added line.
- Tested by `tests/md-sections.test.js` (the format, both readers, made-up drafts), `tests/sync.e2e.test.js`, `tests/file-ui.e2e.test.js` and `tests/writing-log.e2e.test.js`.

## Amended, 28 December 2026: a paragraph that says only `##` (stream #188, `empty-heading`)

A heading with no words is read as that heading at every level, whether or not the space after its `##` is still there, as CommonMark reads it. So that a paragraph (or a take of one) that says only `#` to `######` isn't taken for one, it is written `\##`, the escape the reader already knew (ADR 0031), and read back without the backslash; an older app shows it as `##`. `forComparing` leaves that backslash out too, for the reason in decision 4.

In a file saved before, `##` alone on its line could be either. It is read as a heading: that is what a file left by the fault, or trimmed by another editor, holds far more often, and what other Markdown apps show. Among takes that don't all have the same marks it is words, as a heading's takes all have them.

A list item's takes are read the same way, with nothing new written: where they all begin with the same mark (`-`, or one number), a mark alone is a take with no words. As `-` or `1.` can also be a paragraph's words, that holds only where the space after the mark is still there in one of the takes; else they stay words.

A quotation's takes had each lost only their first line's `>`, so one with a line break in it gained a `>` at every opening. Each line's own `>` now goes, and nothing else: what is written hasn't changed, and a `>` the writer typed, or one gained before this, stays.

**Overflow's whole cards stay as they were, written and read** (`asBefore` in `Core.readBlocks` and `writeBlocks`). A card under `<!-- kept whole -->` is known by being exactly what would be written for what it holds, so any change to that would show the raw mark on cards already kept, and in an older app. What such a card can't hold as Markdown, a heading with an empty take among them, it holds as JSON, as before.

**A stored text that is read again to be compared** is read both ways, as now and as 1.0.0 did (`asBefore` in `parseWorkingMarkdown`), and is the same words if either reading is the draft's: a file opened again that a draft here is kept in, and a backup's draft that may still be here. Everything else that tells whether a draft changed compares or fingerprints `forComparing`, whose text is 1.0.0's.
