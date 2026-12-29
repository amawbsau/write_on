# Usability reviews of Write_On

What the `usability-review` skill (the owner's `design-review` plugin) needs to know about this project. Written with the review of 29 December 2026; change it when the app's areas or core job change.

## Areas

A review can be asked for one area or for the whole app. A finding's id starts with its area's letters, then a number, and is never reused.

| Letters | Area |
|---|---|
| PG | The page and its bar: writing, the views, focus mode, the save status |
| LB | The Library: drafts, folders, search, Finished, Recently deleted, backup |
| LA | The Lab and reviewing: findings, takes, ghosts, Overflow, read aloud |
| PB | Publish and export: copy, files, the blog, LinkedIn, a Write_On page |
| SE | Settings |
| AC | Account and the hosted app: joining, signing in, sync, published pages as a reader sees them |
| PH | Phone and iPad: what touch and a narrow screen change |
| WD | Words: labels, messages, names |
| DK | The desktop app (Electron): files, menus, the window |

Ids already used by earlier reviews, never to be used again: `ED`, `EL`, `EE`, `EN`, `HO`, `HE`, `DR` (23 December 2026), `FW` (24 December), `OQ` (25 December), `fq` (27 December).

## The core job

**Open the app, write a piece, know it is kept, find it again, and get it out.**

1. First visit: from a first launch (no stored drafts), name the piece, write about 130 words in four paragraphs, open the save status, Publish… › Copy the text, Mark as finished.
2. Second visit: reload, open the Library, search for a word from the body of the piece, open it again.

Use a real short essay, never placeholder text. Time it with the plugin's `flow-cost.mjs`; the flow file of the 29 December review is in its report. On the hosted app the way out is Publish… › Write_On page, and the second visit includes reading the page as a reader.

## Running the app for a review

- `npm run build:html`, then serve `write_on.html` with its policy as the journeys do (`scripts/page-policy.js`'s `byHash`, as in `tests/helpers/chromium.js`).
- A real first launch is the default. `window.__WRITE_ON_SAMPLE_FIRST__ = true` before the page boots opens the sample draft in Review instead.
- The hosted app: `require('server/main.js').start({ PORT, WRITE_ON_ORIGIN, WRITE_ON_DATA_DIR })` with a scratch data directory; `server/invite.js` prints an invitation; sign in with Chromium's virtual authenticator (`WebAuthn.addVirtualAuthenticator`, as `tests/server-auth.journey.test.js` does).
- The live site (https://drafti.ng) is looked at signed out only. No accounts are made there and nothing is changed.
- The plugin's browser scripts must run from a folder outside this repository: the repository's Playwright expects a newer Chromium than the cloud image has, and the scripts launch without a path. The journeys themselves use `WRITE_ON_CHROMIUM`.
- Sizes: 1366 px desktop, 820 px iPad by touch, 390 px phone by touch; one in-between width (1100 px).
- Nothing private appears in a picture: invented names and the reviewer's own text only.

## What the project's own tests already check

Do not repeat these by hand; cite a failure if there is one.

- Contrast in every theme: `tests/contrast.journey.test.js`.
- Text sizes following the text-size setting: `tests/text-size.test.js`.
- Touch targets on a phone (44 px rows, nothing under 24 px): `tests/december-p6.journey.test.js`.
- No request leaves the page: `tests/helpers/chromium.js` collects every refusal.
- Layout at the largest text size, per place: `tests/december-f6.journey.test.js`.

## Interface rules agreed so far

From the owner's decisions in stream #259:

1. Write is where every theme starts; nothing is counted or marked until Edits or Review is chosen.
2. Wherever Review is entered outside focus mode the Lab opens; focus mode is the page alone.
3. A status says what is true and where: "Saved on this device", never a file's name the app cannot write.
4. An error sits under its field, says what to do next, and is announced.
5. Nothing is deleted without Undo or a 30-day list.

## Where reviews are kept

`docs/reviews/<yyyy>-<mm>-<dd>-<name>.md`, with `summary.json` and the pictures in a folder of the same name. A review merges as a pull request of documents only; the proof is still its gate.
