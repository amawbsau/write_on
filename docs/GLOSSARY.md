# Write_On's words

One word for one thing, in the page, the code and the docs ([ADR 0041](adr/0041-one-word-for-one-thing.md)). Before naming something new, look here; if a word below already means something else, pick another. Stored names and anything sent keep their old spelling (the last column): renaming them would change what the app stores or sends.

| Word | Means | Not | In code | Stored or sent as (unchanged) |
|---|---|---|---|---|
| **take** | One of a paragraph's or a word's alternatives ("One take so far… Write another take"). The app's tagline, "Alternative control, not version control", is the contrast. | version, variant (in UI text) | `blk.variants`, `src/alternatives.js` | `variants` in the working file |
| **snapshot** | A Time-Lapse moment of a draft, kept on this device; a named one starts a revision pass ("Restore this snapshot") | version | `src/snapshots.js`, `recordHistorySnapshot` | the snapshot store |
| **version** | A copy of a draft that the hosted app's server keeps with every sync ("Versions on the server", "Restore as a new version"). Only this. | snapshot, take | `src/history.js`, `hosted-ui.js` | `/api/drafts/versions`, `/api/drafts/version` |
| **channel copy** | A linked draft made from another for one channel: LinkedIn, an email, a web page, a case study (ADR 0022) | linked version, sibling (in UI text) | `src/channels.js`, `Drafts.copiedToSibling` | `meta.sibling` |
| **ghost**, **ghosted text** | Words kept in the draft but faded and left out of counts and exports | anything about the blog platform | `.wo-ghost`, `ghostId`, `toggleGhostBlock` | `{~~…~~}` in the working file, `settings.ghostOpacity` |
| **Ghost** (capital G), **blog** in code | The Ghost blogging platform Publish Studio sends to. The page says "Ghost" or the blog's own name; code uses the `blog` prefix | ghost (lower case) | `publishCurrentDraftToBlog`, `showBlogHelp`, `blogHelpPlaces` | `settings.ghost`, `meta.ghostPost`, element ids `ghost…` |
| **draft lists** | Drafts, Finished and Recently deleted: the three lists the Drafts sidebar switches between | shelf | `src/draft-lists.js` (`WriteOnDraftLists`, `listOf`), `drafts-ui.js` (`showList`, `LIST_NAMES`), `state.draftsList` | `meta.finished`, `meta.deletedAt`; the DOM's `data-shelf` and `#draftsShelves` until renamed |
| **shelves** | The proof shelf, customer words and swipe file (and the lists that sync with them), kept for every draft | the draft lists | `src/shelves.js`, `src/shelf-sync.js` | `settings.proofShelf`…, `/api/shelves` |
| **margin note** | A Tufte note in the right margin, unnumbered (`[note]{.marginnote}`); a **side note** is the numbered one | the Lab's ink | `src/notes.js` | `{.marginnote}` in the working file |
| **review ink**, **the ink** | The Lab's findings drawn by hand on the page in Review: questions, circles, underlines and arrows in a pen colour | margin notes | `src/review-ink.js` (`WriteOnReviewInk`), `src/styles/review-ink.css`, `#handInk` | `settings.reviewNotes`, `settings.reviewPen` |
| **scratch notes** | Overflow's free-text box for the draft | margin notes | `#overflowScratchpad` | the draft's scratchpad |

Still to rename (stream #189): the DOM hooks named for the old words (`data-shelf`, `.wo-drafts-shelf`, `#draftsShelves`, `#altOneVersion`, the `ghost…` element ids of Publish Studio, the `'ghost'` Publish tab key), the `wo-btn-ghost` button style (a third "ghost": a quiet button), and the Ghost functions in `src/publishing.js` (`publishToGhost`, `ghostHelpPlaces`, `testGhostConnection`).
