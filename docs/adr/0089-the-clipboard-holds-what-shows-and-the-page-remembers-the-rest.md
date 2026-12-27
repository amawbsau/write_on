# The clipboard holds what shows, and the page remembers the rest

**Status: decided by Claude, 27 December 2026 (stream #188, `cut-keeps`).** Nothing new is stored or sent, and the working `.md` is unchanged.

## Context

Words cut or copied on the page went on the clipboard as the words that show. That is right for other apps, but pasted back in the draft they had lost their takes, notes, links, ghosted words, citations, equations and pictures. A paragraph moved with Ctrl+X and Ctrl+V lost work without a word; dragged, the same paragraph kept everything.

The clipboard is no place for what doesn't show. Unused takes, ghosted words and notes are the writer's own, and any app or web page they paste into can read every form of what the clipboard holds, a custom type included.

It was already leaking. Where a browser copied part of a paragraph itself, the HTML it wrote carried the page's attributes, and in them each take's other options, the ghosted words and the notes.

## Decisions

1. **The clipboard is given only what shows.** The plain text the keys copy is what it was, to the letter; the right-click menu now copies the same, where it had added ghosted words out of sight and a take's count. Where the words hold a take, ghosted text or a note, the page writes the HTML itself (`shownHtml` in `src/word-places.js`): the words, links and pictures as they look, and none of the page's attributes. That holds for a finished draft too. Other words are still copied by the browser.
2. **What was cut or copied is kept in the page's memory, as it was written** (`kept` in `src/clip-ui.js`), never in the browser's storage, the draft or the app's state. It ends with a reload, with a copy made anywhere else in the page, and when the drafts become another person's (ADR 0086).
3. **It is tied to the clipboard's own words.** A paste has what was kept only if the clipboard's text is still those words; spaces and line ends are compared loosely, because browsers and systems write them their own way. A picture, or a note's mark, with no words round it is known by the clipboard's HTML instead. So a later copy in another app wins. Another window, or the page after a reload, gets the words that show, as before.
4. **The keys, the right-click menu and the desktop's Edit menu do the same.** "Paste as plain text" (Ctrl+Shift+V) gives the words alone.
5. **A cut takes pieces whole**, as a drag does: a selection that reaches into a take or a picture takes all of it. It is one undo step, and Undo gives everything back even where no paste could. A copy of some of the words inside one take is just those words.
6. **Whole paragraphs stay whole.** Several selected paragraphs keep their kind, their other takes and their ghosting, with ids of their own each time they are pasted. They go in before, after or between the words at the caret and don't join them, as a paragraph with other takes couldn't. Text from elsewhere still joins as it did.
7. **Each place gets what it can hold.** A cell, an Overflow note and Source take the Markdown; a heading and a list's item take it on one line. Code, the title and other plain fields take the words that show. When words that were cut go there and held more, a message says so, and they can still be pasted in a paragraph.
8. **Linked takes** pasted into a paragraph that already uses their number get one of their own, so they don't flip with the others. Put back where they were cut from, they stay linked. **A picture** goes to another draft with its data.

## Considered

- *A custom clipboard type, or a mark in the HTML.* It would work across windows, but every page the writer pastes into could read it.
- *Keeping it in the browser's storage, for other windows.* Cut words would then outlive the draft they were deleted from.
- *Marking the clipboard so the page knows its own copy for certain.* That changes what other apps get. The words are enough: if they match, what was kept is those words.

## Consequences

- The same words copied later in another app paste as the ones kept, takes included. They read the same.
- A citation pasted in another draft needs its reference there; until then it shows as one with no reference, as a typed one does.
- Words dragged out of the page to another app still carry the browser's own HTML, attributes included. That is the next thing to close.
- Tested by `tests/cut-keeps.journey.test.js` (Chromium's keys, menu and clipboard), `tests/clip-ui.e2e.test.js` (the seldom paths, and made-up cuts that must lose nothing) and `tests/clips.test.js`.
