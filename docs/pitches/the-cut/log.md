# The cut: the record of the sittings (29 December 2026)

The owner's answers in their words, and what the dig found. The pitch is pitch.md.

## Answers
- **The owner (29 Dec, sitting 1):** the app is for "writing and thinking": where I think on the page and then write it up. For the owner and a few invited people (stream #420).
- **The owner:** appetite for the cut is two Bigs: two weeks of sessions, about 6 hours of the owner's, room for the harder cuts on the server.
- **The owner:** superscript and subscript wanted "both, often": units and formulae daily, ordinals and marks now and then.
- **The owner:** terms and notes: mid-sentence in a report, a term the reader needs defined or a claim that needs a reference, without stopping.
- **Owner's rules (issue #420):** tag main first; one pull request per feature removed, titled "cut: …"; a line each in docs/CUT.md; stored data left in place; no hiding switch.

## Notes
- Marks: 0 of 56 at the first two reads (29 Dec).
- "Writing and thinking" may keep some workbook thinking tools: wait for the marks on those rows; do not ask.
- Dig, workbook: the brief's switch (meta.clearWriting) gates eleven Lab lenses, by-hand ink, Publish previews, Skim's questions, AI readers. claims.js and marketing-checks.js are used by kept code (Things to verify, Skim). Shelves record: a save omitting the three shelves empties them on the server; deleting the laws list would delete notes then sync the loss. So a "PR 0" first: carry the six lists raw. Order: 0, channels, plan checks, log/card/ladders, laws, shelves, ideas/starter, kinds, brief last. The zip backup holds only .md and sources: shelves have no way out offline once the UI goes.
- Dig, wanted pieces: one inline tokeniser (inline-runs.js), four writers; server allowlist already admits sup/sub; Find holds its own regex copy and would throw. A glossary setting (jargonGlossary) and a TK/TODO check before export already exist. Write view hides ghosts by CSS plus JS guards. Level-3 bullet is "▪" from a JS array and Word; HTML and published pages use browser defaults.
- Later pitch (storage and sync), not shaped: with shelves and goals data retired only the drafts' sync and the AI choice remain.
- **The owner (29 Dec, sitting 1b), way in for colleagues:** "It can't be the browser option as the only choice, as they need to be able to keep information inside the company IT system. It could be a standalone html page, and we could drop a lot of the other features like syncing of files with the server etc."
- **The owner, themes:** wants a separate page showing each theme, to switch between them and then choose.
- **The owner, polishes:** only the third-level bullet for now.
- **The owner, terms and notes, where the marks hide:** does not know; wants a few mock-ups.
- Dig, other cuts (29 Dec): two accounts on one browser must stay (removing it would upload one person's drafts to another's account). The hosted app cannot send to Ghost or LinkedIn itself (connect-src 'self', no relay): only the desktop app, launcher, PWA and Scriptable can. Proof runs main's prove.js: cutting the electron or package step takes two pull requests. Board needs drawing-ui, not the reverse; figures need exportDoc/rasterise kept for Word, LaTeX and pages. Source-cards-ui runs Overflow's panel. Today's ink holds Time-Lapse's start-of-day helpers. Goals record is replaced whole: chain fields must stay in FIELDS on page and server. Removed theme falls back to light but keeps the old theme's font. Arrival depends on tock. Published typefaces are read out of write_on.html's fonts. Subdomain links need a redirect left. ~270 test files open on the sample draft through two helpers: move it to a fixture. Portable desktop today is a zip to unpack, drafts in %APPDATA%. Open PRs #418 (tour) and #419 touch write_on.html.
- **The owner (29 Dec, sitting 1c):** colleagues get the standalone page; cut the Windows desktop app. Known cost: the hosted app cannot post to Ghost or LinkedIn itself, so with the desktop app and launcher gone those become copy and paste.
- **The owner:** keep my account and draft sync on drafti.ng; extras go with their features; dropping sync altogether is weighed in the later storage pitch.
- Pages made for the owner: themes chooser https://claude.ai/artifact/Lk5xXUUfcDJTF7dUZSKRG8 (slug 9fe1abf5-913b-4671-bd79-30abdf60d4ed, db doc choices/themes: keep[], note); terms and notes mock-ups https://claude.ai/artifact/WfpyiBYVtHUTC2dWCvyysc (slug f044da0b-ea26-4e05-a193-49c3d52b3487, db doc choices/where: pick a|b|c, note).
- **The owner (29 Dec, sitting 2), themes:** keep "the one that is styled the same way as check-in, and the visual enhancements that came with it" and "the one that is styled as Gwilym.blog, with alegraya font", each with a light and a dark theme. So four stay (tock-light, tock-dark, gwilym-light, gwilym-dark) as two looks; warm paper light and dark, Midnight blue and both Fizzy themes are cut. Inter and Alegreya Sans stay; Plex Mono goes unless published pages' typefaces keep it.
- **Taken by default (themes):** the check-in look becomes the look a new writer starts in, following the device's light or dark; a stored cut theme maps to the check-in look of the same lightness and takes that look's typeface; the check-in link keeps opening in the check-in look, and "fizzy" leaves its allowed words. Warm paper's tokens are the base the others are built on, so that cut is "no longer offered, base rules folded into the two looks", not a file deleted.
- The theme page's pictures set only the colours, not the typeface each theme brings (the owner noticed the fonts did not change). The app itself applies the typeface when a theme is chosen in Settings.
- **The owner's marks (29 Dec, 51 of 56 in the inventory's database; desktop, themes, hosted, whose settled earlier; position left unmarked, taken as cut by default):**
  - Cut: kinds, plans, shelves, channels, board, ink, chain, criticin, subdomains, ipad, **pages (marked Cut outright, against my "keep a page by link")**.
  - Keep: every suggested keep; thesaurus; phone; **drawing, cards, readwise (kept against my suggestion)**; latex with the note "Keep, it's unlikely my external machine will have latex on it, similarly the iPad probably won't" (so the PDF worker stays); ai, aiask, phrases marked Keep (read as the part suggested; second AI provider not named).
  - brief: "Agreed with your proposal." timelapse: "Agreed with your suggestion". plain: "Agreed, the page stays, the launcher and relay go."
  - prompts: "Keep some form of starter ideas. We might rework it. I have found them useful, including resurfacing previous ideas."
  - laws: "I'd like to keep the 22 rules available, maybe as cards that come in the prompts, and be able to read them somewhere. The rest can be cut."
  - goal: "Keep sprints and the link from check-in. Record the activity. The 2px bar and confetti could go."
  - ghost: "Would like to keep the ability to post in the web app, can go from the offline/standalone web page that colleagues will use." (Checked: the hosted app has never been able to post; blogHelpPlaces in publishing.js, connect-src 'self'. Keeping it is new work: a server relay.)
  - measures: "Keep repeated words, show the rhythm bars and readability gauge again with their rationale, for a final decision."
  - type: "Agree to fixing them, please show the markers so that we can agree which one(s) get kept. Line length and ghost visibility to become fixed, but please show them in a mock-up to agree them before fixing."
  - tour: "Cut, providing the app loads with a sample draft that showcases all the features."
  - quiet: "Keep, then review under the polish section, to see which elements are worth refining."
  - outline: Not sure. Scope review: keep Outline and reorder (the only way left to move paragraphs once the Board goes); cut Skim (a second view of the same thing; its questions hang on the brief's switch). Unmeasured.
- Page for the nine last answers: https://claude.ai/artifact/SW18pxusm6hXcULgVxfFZD, slug ce811e76-672f-4a7e-95e8-719237fed964; db doc choices/last: a{marker,line,ghost,rhythm,readability,ai,post,pages,outline}, note.
- **The owner (29 Dec, last-things page, db doc choices/last):** marker: each look keeps its own (squiggle in the check-in look, dotted in the blog look). Line length: medium, fixed. Ghost visibility: keep the slider in Settings. Rhythm bars: keep. Readability gauge: keep. AI providers: keep all five. Posting: build it for Ghost only, as its own small pitch after the cut; LinkedIn stays copy and paste. Published pages: "I have published nothing that matters: cut everything". Outline: keep Outline and reorder, cut Skim.
- **The owner (29 Dec):** "Bet on the cut". The other three pitches are not yet bet on.
- **The owner (29 Dec):** agreed the list of briefs and asked for the pitches to be committed to a branch (claude/the-cut-pitches).
- **The owner (29 Dec):** "Bet on superscript, terms and notes, come back to me to shape the polish list once the rest is done, and I've used the revised app".
- **The owner (29 Dec):** agreed both short lists of briefs (superscript and subscript; terms and notes).
