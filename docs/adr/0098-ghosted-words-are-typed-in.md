# Ghosted words are typed in like any others

**Status: accepted, 2 January 2027 (stream #420). The owner's decisions of 1 January 2027: "I think people should be able to type within a ghosted section, and for what they type to remain ghosted, providing it's within that section"; and, of a press on one, "Place the cursor and show the menu." What the edges, the keys and a paste do was left to the slice and is decided here. Nothing in the `.md` changes: a ghost is still `{~~words~~}`, read as [ADR 0008](0008-notes-in-pandoc-markdown.md) says.**

A ghost was one piece the caret stepped over, its words written back from an attribute. It is now ordinary editable text in Edits and Review. In Write it is still one piece, out of sight and out of reach.

## Decisions

1. **The start and the end of a ghost are two places each, inside and beside.** They are at the same spot on the screen, so the look tells them apart: while the caret is inside, the ghosted words stand on a light tint with a line under them.
   - Left and Right go across an edge one place at a time: up to it, in (or out), then on.
   - A press on a ghosted letter is inside, a press beside one is not.
   - Typing goes on where it was. Typed up to the end of a ghost, the next letter is ghosted too; one press of Right leaves it.
   - Any other move (Home, End, by word, Up, Down) lands where the browser puts it, and the tint says which side that is.
2. **A letter goes where the caret is, in every browser and with an input method.** A browser takes the two places for one and types on the side it likes, so a zero-width space holds the caret on its side while it is at an edge (`src/ghost-places.js`). It is never stored, and it goes once the caret has.
3. **Backspace and Delete act on the letter beside the caret, whichever side of an edge it is on, and the caret goes to that letter's side.** Just after a ghost, Backspace takes its last letter and the caret is inside.
4. **Letters typed over a selection go where its first letter was:** ghosted if that was, ordinary if not. A selection that takes a whole ghost and more after it is not within it, so what is typed there is ordinary. What is left of a ghost it ran into stays ghosted.
5. **A ghost with no letters left goes.** The space left over goes when the caret leaves that spot, not before: until then a word can be typed between the two.
6. **Two ghosts come to touch by an edit are one.** Two that touch in an older draft stay two until such an edit, and a word an input method began between them and took back is not one.
7. **Enter inside parts the paragraph, and both halves stay ghosted.** At a ghost's very end the new paragraph is ordinary. Backspace at the start of the second half makes one of them again. Where one would read otherwise than the two (bold that ends in a sign, with a letter straight after it), they stay two side by side, which looks the same.
8. **What is pasted inside is ghosted.** Words of the page's own keep their bold, links, takes and notes. Of several paragraphs, the first and last join the words either side and any between are ghosted whole (`:::ghost`). Words cut or copied out of a ghost are ghosted where they are pasted. A drop lands beside a ghost, as before.
9. **No letters typed or pasted inside can break the mark** (`src/ghosts.js`). The mark has no escape of its own and ends at the first `~~}`; but the words in it are Markdown, where a backslash before a sign gives the sign. So `~~}` is stored as `\~\~}`, `||` as `\|\|`, `~>` as `\~\>` and `^[` as `\^\[`, and after a line break so is whatever would begin an item, a heading or code. They show, and read back, as typed. Where bold would leave a backslash showing (it ends in a sign, with a letter straight after it), the letters are kept and the bold goes. So no take and no side note can be made by typing inside a ghost. Bold, links, notes to develop and terms can, as in any paragraph. (One case is left: a `^` typed straight before a link makes a side note of the link's words, in a ghost as in any paragraph. No backslash can part those two.)
   - A `}` or `]` typed inside could close a `{` or `^[` typed before the ghost. The paragraph is read back as it is stored, and where a ghost would be lost that `{` or `[` is stored as a letter.
10. **A ghost that isn't edited is written byte for byte as it was,** whatever is typed beside it.
11. **A take or a note inside a ghost stays one piece there,** with the caret beside it. A note shows as a small mark (※), where it used to show nothing, so that it isn't deleted unseen. To change either, restore the ghost.
12. **The menu** (Restore, To Overflow, Delete) opens on a press only, not when the caret arrives by a key. It stands by the caret's line, never over it: below by mouse, above by touch. It doesn't take the focus, and it goes with the first key pressed. The right-click menu has the three too. The preview of the words and the × are gone, as the words are there on the page.
13. **Undo and Redo put the caret back with the words, in every paragraph,** when it was in the page. Before, both left it nowhere, so nothing could be typed after an Undo without a press. The browser's own Undo (the iPad's three-finger swipe, its keyboard's button) is the app's too: left to itself it goes by where letters were, and would take the wrong ones once a hold has moved them. Nothing of this is stored.
14. **A paragraph ghosted whole** (`:::ghost`) could be typed in already, and what was typed stayed ghosted. Its caret faded with its words; it no longer does.

## Consequences

- Ghosted words are now spell-checked by the browser and get curly quotes and dashes as they are typed, as the rest of a paragraph does.
- Bold, a link, a take or a ghost asked for on part of a ghost still acts on the whole of it, or is refused, as before. So does a sweep to Overflow.
- A new piece of the page that holds letters to type in, as a ghost now does, must ask `Places.lockedRound`, not `Places.pieceRound`, where it means "a place no letter can go".
- **Found and fixed on the way:** a letter typed in the space that Write hides beside a ghost was hidden in Write until the page was drawn again; the caret after a paste could land inside a take just pasted, where a letter typed was lost; and a line break put in just after an escaped sign (`\*`) was lost.
- Proven in Chromium only. WebKit was not available: the iPad is the owner's to try.
