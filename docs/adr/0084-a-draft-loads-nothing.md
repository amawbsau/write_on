# A draft loads nothing

**Status: decided by Claude, 26 December 2026 (stream #188, `draft-loads-nothing`), carrying out the rule in `CLAUDE.md` that the built page loads nothing from the network. Amends [ADR 0044](0044-drawings-excalidraw-as-a-bundle-beside-the-page.md).** Nothing stored, saved, exported or sent changes. Decision 5 amended 27 December 2026.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the browser launcher ("browser edition", `.bat`) and the local relay are gone, and the app no longer posts to a blog. So are the iPad home-screen and Scriptable builds: nothing gives the policy `manifest-src` or `'self'` for icons, and the built page's policy no longer has `manifest-src`. The desktop app is gone; what is said of it below no longer applies.

## Context

The page's own files ask for nothing, but a draft could name a picture at any address, and the offline page and the desktop app drew it from there. The hosted app's policy already refused that, so one draft looked different in the three. A draft is a file that people send each other: opening one should show what is in it and do nothing else, and it should look the same with no network.

## Decisions

1. **A picture is drawn only from data of an image type.** `src/shown-images.js` holds the one rule. The page, the takes, table cells, the references, the page preview, drawings and the Board all ask it, and paper prints what the page shows. Any other address (the web, a file, a path, another kind of data) is shown as words in the picture's place: "Picture on the web, not loaded here: …" or "Picture outside this draft, not loaded here: …", with the address as text, cut at 200 characters, and the caption. `blob:` addresses aren't drawn from a draft either: the app makes none for one, and one that was written into a file leads nowhere.
2. **What is stored and exported keeps the address.** HTML, Markdown and Ghost exports still write the picture at its address, for the page they become part of. `renderHtmlRuns` is the exports'; `renderScreenRuns` is the same for the app's own screen.
3. **The page carries its own Content-Security-Policy**, written by the build (`scripts/page-policy.js`), so the page opened as a file, the desktop app and the iPad builds are held to it. On the hosted app its header applies too, and a thing must pass both.

   | Directive | Allows | Why |
   |---|---|---|
   | `default-src` | `'none'` | Frames, sound, film, plug-ins and anything not named below |
   | `script-src` | `'self'`, the script's hash (`'unsafe-inline'` in the committed page: decision 5), `file:` | The page's one script is inline; the drawing bundle is a script beside it |
   | `style-src` | `'unsafe-inline'` | The page's stylesheet, KaTeX's and the canvas's styles are inline |
   | `img-src` | `data:`, `blob:` | A picture put into a drawing is made smaller through a `blob:` |
   | `font-src` | `data:` | Every typeface is embedded |
   | `worker-src` | `'self'`, `blob:` | The iPad app's offline worker; the canvas's, for a large picture |
   | `manifest-src` | `'self'` | The iPad app's manifest |
   | `connect-src` | `https:`, `http:` | Below |
   | `form-action`, `base-uri` | `'none'` | No form leaves the page |

   The iPad home-screen build adds `'self'` to `img-src`, for the icons beside it: a browser may hold icons to it, which couldn't be tried on an iPad here.
4. **`connect-src` stays open.** The writer chooses where the page calls: a Ghost blog at its own address, Ollama on this computer or another on the network (often `http:`), an Azure resource, a relay. A policy is fixed when the page is built and can't follow a setting. Only the app's own script can call, only its transport (`src/transport.js`) does, and nothing in a draft reaches it. Only web addresses are named, which cover the app's own server and the relay, so the page asks for no file in any shape; `'self'` is left out because it would allow one.
5. **The page's script is allowed by its hash, written where the page is shipped or served from** (amended 27 December 2026, `script-by-hash`; until then `'unsafe-inline'` allowed any). A page people are given runs the script it came with and scripts beside it, and refuses any other: a script element, an event handler or a `javascript:` address put into the page.
   - **The committed `write_on.html` has no hash.** When two branches have each changed `src/`, git merges their scripts and leaves one branch's hash, or a conflict, and a page with the wrong hash doesn't start. So the committed page, opened from the repository, still says `'unsafe-inline'`.
   - **The builds write it** (`byHash` in `scripts/page-policy.js`): the desktop app, the browser edition, the home-screen app and the page beside it, and the Scriptable copy. A build stops if the page hasn't one policy and one script. `scripts/release.js` compares the packed page with the commit's, hashed the same way. The headers of `scripts/serve-ipad.js` and the `.bat` stay as they were: the page must pass both.
   - **The hosted app works it out from the bytes it serves** (`pagePolicy` in `server/lib/headers.js`), for the app's page only; every other response, published pages included, keeps its own policy. The page is read once, at start, and its header is made from those bytes, so a file changed under a running server changes neither. A copy kept by the browser is asked about at each visit: if it is the page served, the 304 carries the same hash (a browser puts a 304's headers in place of those it kept); if not, page and header come new together.
   - **A copy edited by hand** (ADR 0004) runs once `'unsafe-inline'` stands in place of the hash, which a comment beside the policy says. `scripts/import-build.js` takes such a copy, edited, with its hash or without its policy, and `src/` keeps the policy.
   - The hash is of the script's text as a browser reads it, the white space inside its tags included and every line ended by one `\n`. Whatever stands between the hosted app and the browser must pass the page on unchanged.
6. **The policy stands between `</head>` and `<body>`**, where the browser reads it into the head. The Scriptable copy already on people's iPads puts a script of its own before the first `</head>`; since the script is allowed only by hash, a policy above that one would stop it, and with it the drafts kept in iCloud, for anyone who replaced only `write_on.html`.
7. **A drawing or a board shows no other page.** As a scene is read, `iframe`, `embeddable` and `magicframe` elements and picture files that aren't data are left out; everything else is kept, and a shape that was in one or tied to one is let go. The bundle never puts up a frame, so one pasted or dropped onto the canvas shows nothing either, and isn't stored. A message that passes says that something was left out. Opening and Cancel write nothing; Done, or a change to the board, stores the scene as seen.
8. **A shape's link opens as the draft's own links do**: through `Links.safeHref` and the app's way of opening an address outside it. Before, a click did nothing.
9. **Licences.** About gives KaTeX's (MIT), which the page has always carried without its notice. `drawing/THIRD-PARTY-LICENSES.txt` gives Excalidraw's and Radix's, whose packages declare MIT and ship no copy; the build takes the copyright line from their repositories. Every typeface was already credited, as were the phrase lists, the thesaurus and the dictionaries.

## Consequences

- A writer who kept pictures at web addresses sees words where the desktop app showed the picture. To see one, they save it and add it with Image…. No screen asks for a picture's address, so none needed new words.
- A new thing the page loads needs its line in `scripts/page-policy.js`. Every Chromium journey fails if a policy refuses anything (`tests/helpers/chromium.js`).
- A browser reads `frame-ancestors` only from a header, so it isn't in the page's policy.
- Tested by `tests/shown-images.test.js`, `tests/page-policy.test.js` and `tests/draft-loads-nothing.journey.test.js` (a server that must hear nothing, with every form of address in every place), and in Electron.
- An inline event handler or a second inline script in the template would not run in what ships. Every Chromium journey opens the page as it ships (`tests/helpers/chromium.js`), and `tests/script-by-hash.journey.test.js` tries other scripts in each shape, the hosted app's upgrades and the copy a browser kept.
