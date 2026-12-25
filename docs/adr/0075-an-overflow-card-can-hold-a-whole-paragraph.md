# An Overflow card can hold a whole paragraph, told by a mark on its first line

**Status: accepted, 25 December 2026 (stream #188, `sweep-whole`).** The owner decided that a paragraph sent to Overflow takes its other takes and ghosted text with it, "and restore them when it's restored, or on undo". How a card holds them, and what Edit, Copy and a drag show, was left to the slice and is decided here.

## Context

A card is one text (`{ id, text, createdAt }`). It is stored with the draft, written to the working `.md` under `<!-- overflow -->`, and synced, copied to a channel and backed up as that text. Sending a paragraph to Overflow wrote only the words showing: its other takes, its words' other takes and its ghosted text were gone once Undo was. Several paragraphs became one card, which Use put back as one paragraph.

A card's text is also whatever a writer typed or an older app wrote: blank lines, `|`, braces, `:::alt`. Those cards must look and behave as they did, so a card can't be read as paragraphs because it looks like some.

## Decisions

1. **A card stays one text.** When the words showing are all there is to the paragraph, the card is those words, byte for byte what it always was.
2. **Otherwise its first line is a mark, `<!-- kept whole -->`**, and under it the paragraph, or paragraphs, stand as the working `.md` writes them: `:::alt [2]`, `{a || >b}`, `{~~ghosted~~}`, `:::ghost`, full width, a code block's language, a list item's level and number.
3. **What that way of writing can't give back exactly is in the mark, as JSON**, on one line: `<!-- kept whole [{"type":"p","variants":["1986. A good year."]}] -->`. These are rare: a paragraph that reads as another kind (a number and a full stop first), a line starting `:::` after a hard break, or text holding one of the file's own marker comments. `>` is escaped, so nothing in it ends the comment.
4. **A card is whole only if its text is exactly what the app would write for the paragraphs in it** (`wholeOf` in `src/overflow-cards.js`). Anything else, a mark damaged by hand included, is plain words, shown and used as before, so no words are ever hidden.
5. **The card shows the words that were showing**, and under them one quiet line when it holds more: "With 2 other takes and ghosted text". If no words were showing, it shows the first take that has some, or the ghosted words. The mark is never shown in the drawer.
6. **Edit shows everything the card holds, as the working `.md` writes it, without the mark.** Editing only the words showing would have to guess where a change belongs among takes and ghosted text, or lose them. Leaving the box without a change changes nothing. A changed text is read as an opened file is, so the takes stay as long as their marks do.
7. **Copy, and a drag to another app, give the words the card shows.** A drag into the page and Use give the paragraphs back, with new ids.
8. **Part of a paragraph** becomes a paragraph of its own with the takes and ghosted text it covers; part of a code block stays code. A take the selection reaches into goes with it, and is no longer left on the page as well. A paragraph covered to both ends goes whole, however it is sent (the block menu, the right-click menu, the selection toolbar, the keys). In Write, where ghosted text is out of sight, a paragraph with only ghosted text left over goes whole too.

## Considered

- **A field on the card** (`card.whole`): the working `.md` has nowhere to keep it, so Save and Open, sync and a backup would lose it, or the file's format would change around the cards.
- **A card for each take:** nothing would put them back together.
- **JSON for every whole card:** simpler, but the file is for people to read, and Source and Edit would show JSON.

## Consequences

- The file's format is unchanged but for what a card's text holds. An older app shows a marked card's text as it stands, the mark and the takes' marks included; it loses no words. One older than ADR 0074 can still split a single card that holds several paragraphs at its blank lines.
- Spaces at the start or end of a take are not kept, as in a saved file.
- Anything new that shows or counts a card's words reads `WriteOnOverflowCards.shown(card.text)`, not `card.text`; the Starter and Recently deleted do. Anything that keeps or sends a card uses its text as it is.
- The text `<!-- kept whole -->` can't change without reading the old one too.
- Tested by `tests/overflow-cards.test.js` (every kind of block, made-up paragraphs through sweep, save, open and Use, and made-up cards from before), `tests/sweep-whole.e2e.test.js` (every way to sweep, Undo, Edit, Copy, drag, Delete, Source) and `tests/sweep-whole.journey.test.js` (Chromium, across a reload, every theme).
