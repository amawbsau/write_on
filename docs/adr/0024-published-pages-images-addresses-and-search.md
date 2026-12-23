# Published pages' images, changed addresses and "Hide from search engines"

**Status: accepted, 15 December 2026.** Builds on [ADR 0023](0023-published-pages-are-sanitised-html-served-with-no-script.md). The owner's brief (issue #158, "Owner decisions", confirmed 13 December 2026) asks that a draft's images be copied to the server at publish time and served from the same origin; that changing a page's address or the `@name` redirect the old addresses; that pages be indexable by default with a per-page "Hide from search engines"; and slice PP2 adds a list of the writer's pages in the app.

**Amended 23 December 2026 (slice H3, stream #259; [ADR 0054](0054-pages-for-readers-and-writers.md)):** a page's first image is named in its head as `og:image`, by its whole address at `/@/images/…`, so a shared link previews with it; and every page names its canonical address, under `/@name/` on the main host too. A page hidden from search engines carries both: hiding is about search engines' lists, not a link the writer shares.

## Context

PP1 kept no `<img>`: a draft's images live in the draft as data URIs (`doc.meta.images`, referenced as `wo-img://id`), and the public page may load nothing from anywhere but its own server. Images are made by a signed-in writer and served to anyone, so they must be what they claim to be, bounded in size, and unable to act as a page. The public page is `sandbox`ed, so its origin is opaque.

## Decisions

1. **Images travel with the publish, in the same request.** The page renders the article keeping each image as the draft's `wo-img://id` (`WriteOnNotes.article(…, { keepImageRefs: true })`) and sends `images: { id: data URI }` for the images it shows. One request publishes the text and its images together, so a page never shows a half-copied set, and "it changes only when you publish again" holds for images too.
2. **Checked by their bytes.** `server/lib/page-images.js` decodes each data URI (base64 only) and reads its type from its first bytes: PNG, JPEG, GIF or WebP; anything else, SVG included, is refused (400 `bad_image`) whatever its name or label says. Caps: 5 MiB an image (413 `image_too_large`), 15 MiB and 40 images a page (413 `images_too_large`); the request limit is the HTML's plus the images' as base64.
3. **Named by their content, at an address of their own.** Each image is kept (`page_images`, migration 9) under its page and the SHA-256 of its bytes, and served at `/@/images/<hash>.<ext>`. The sanitiser keeps an `<img>` only when its `src` is a `wo-img://id` the server has just kept, and writes that address in its place; `alt` is kept, escaped; any other image (a web address, a `data:` URI, one the draft lost) is left out. The address doesn't contain the `@name` or slug, so changing either never breaks an image. (`@` with an empty name can't be anyone's.) Images not shown are not kept; the same bytes are kept once.
4. **Served only while a page shows them, as images and nothing else.** An image answers while any published page shows it; publishing again replaces a page's images, and unpublishing deletes them at once (404). Each response has its stored type, `X-Content-Type-Options: nosniff`, its own `Content-Security-Policy: default-src 'none'; sandbox` (opened directly, it can't act as a page), `Cache-Control: no-cache` with its hash as ETag (so taking a page down takes effect at once), no cookie, and no session read. It carries **`Cross-Origin-Resource-Policy: cross-origin`**: checked in Chromium, `same-origin` blocks the image in the sandboxed page, whose origin is opaque; `same-site` loads in Chromium but isn't settled across browsers. The images are public by the writer's act, so another site showing one reveals nothing.
5. **Old addresses lead on, with 301.** `slug_redirects` (writer, old slug → draft) and `handle_redirects` (old `@name` → writer) keep every old address. `/@name/slug` resolves the current page first, else the writer by current or old name, then the page by current or old slug, and answers 301 to its address now in one step (a gone page's old address leads to its 410). The 301 has `Cache-Control: no-cache`, so a writer can take an old address back without readers' browsers looping. Changing the `@name` is `PUT /api/pages/handle` again (PP1's 409 `handle_set` is lifted); changing a page's address and its search setting is `PUT /api/pages/page?draftId=` `{ slug, hideFromSearch }`.
6. **An old `@name` stays its writer's.** No one else can claim or change to a name someone used before (409 `handle_taken`), so a redirect can't be taken over; its writer may take it back. A new page's automatic slug skips the writer's old addresses (`-2`…); the writer may deliberately give an old address to another of their pages. Old names and addresses go with the account.
7. **Indexable by default; "Hide from search engines" per page.** Hidden, the page has `<meta name="robots" content="noindex">` and `X-Robots-Tag: noindex`, and its images say `X-Robots-Tag: noindex` unless another published page showing them is listed. It is chosen at the first publish, kept by later ones, and changed at once on a published page without publishing its text again.
8. **The list of my pages** is the tab's own section: each page's title, address and state (Published; Published, hidden from search engines; Unpublished), from `GET /api/pages`, latest changed first.

## Considered options

- *A separate image upload route before the publish* (PP1's sketch): two requests that can half-succeed, and images kept for pages never published.
- *Images under the page's address* (`/@name/slug/i/<hash>`): every rename would break or need rewriting of the stored HTML.
- *`Cross-Origin-Resource-Policy: same-origin`*: blocks the image under `sandbox` (checked in Chromium).
- *`sandbox allow-same-origin` on the page*: would give a mistake in the allowlist the server's origin.
- *Trusting the data URI's label or the file name*: an SVG labelled PNG could carry script; the bytes decide.
- *Freeing an old `@name` after a time*: another writer could then catch its readers.

## Consequences

- The database now holds published images' bytes (unsealed, public by the writer's act, in backups, deleted on unpublish and with the account), within the approved "what is stored" of issue #158.
- `img-src 'self'` on the page now matters; `data:` stays only for its own empty icon, and the allowlist never keeps a `data:` image.
- Tested by `server/test/page-images.test.js`, `server/test/page-html.test.js`, `server/test/pages.test.js` and `server/test/pages-routes.test.js` (types by bytes, caps, headers, 301s, old names, noindex, deletion), `tests/pages.test.js`, `tests/publish-page.e2e.test.js` (jsdom) and `tests/publish-page.journey.test.js` (Chromium and the real server: the image loads under the sandbox; a changed address and `@name` send a reader on; hidden says noindex).
