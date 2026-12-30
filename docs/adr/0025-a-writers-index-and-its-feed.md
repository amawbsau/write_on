# A writer's index of their pages, its RSS feed and its sitemap

**Status: accepted, 15 December 2026.** Builds on [ADR 0023](0023-published-pages-are-sanitised-html-served-with-no-script.md) and [ADR 0024](0024-published-pages-images-addresses-and-search.md). The owner's brief (issue #158, "Owner decisions", confirmed 13 December 2026) asks for an optional index page of a writer's published pieces at `/@name` (newest first; title, date, opening line), off until the writer turns it on, with an RSS feed when on; slice PP3 adds that pages hidden from search engines are left out of the feed and the index's sitemap.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the app no longer publishes pages: the Publish dialog, its preview, the list of pages and their settings, and `src/pages.js`, `pages-ui.js` and `publish-ui.js` are gone. What this says of turning the index on in the app no longer applies. The server's page routes are cut too (removal 6): nothing published is served. Tables and migrations stay.

**Amended 23 December 2026 (slice H3, stream #259; [ADR 0054](0054-pages-for-readers-and-writers.md)):** the index's heading and title, and the feed's title and description, are the name the writer gave for their pages (`handles.display_name`), their @name when they gave none; and each page links the feed from its head while the index is on.

## Context

PP1 and PP2 made single pages, reached only by their links. The index is a second public thing the server makes from what writers send, and the feed is read by programs (feed readers), not browsers, as XML. Both must show only what the writer has chosen to make public, and nothing in a title or a page may become markup in either.

## Decisions

1. **One setting per writer, off by default.** Migration 10 adds `handles.index_on` (0 or 1, default 0). `PUT /api/pages/index { on }` sets it (409 `no_handle` before an @name; 400 `bad_index` for anything but a boolean); `GET /api/pages` gives it as `index`. It is the only new thing stored, and it is the approved brief's own switch. Turning it off takes the index, its feed and its sitemap down at once (404).
2. **What it lists.** Published pages only (never gone ones), newest first by when each was first published, each with its title, that date and its opening line. Pages hidden from search engines **are** listed (anyone with the address may read them, as the setting's note says) but their links carry `rel="nofollow"`, and they are left out of the feed and the sitemap. *Amended by [ADR 0028](0028-a-writers-typeface-for-their-pages.md) (the owner, 15 December 2026, PP5): hidden pages are left off the index too; they stay in the writer's own list and readable by their links.* The index asks search engines not to list it (`noindex`, meta and header) when none of its pages may be listed.
3. **The opening line is read, not stored.** It is the first paragraph's text in the kept page (already the allowlist's output), with its side and margin notes, their toggles and TeX annotations left out, entities decoded, spaces closed up and cut at a word near 200 characters. Only the first 8,000 characters of each page are read (`substr` in SQL), so a long page costs the public route nothing more; no column or backfill is needed, and a page published before PP3 has its line too.
4. **The same page, the same policy.** The index is the pages' own shell (`page-html.js`, `shell()`): the same inline stylesheet, so the same hash in the same Content-Security-Policy (`default-src 'none'`, `sandbox`, no script), the same light, dark or system switch without script. Every title and line is escaped as HTML text. A published page's `@name` at its head links to the index while it is on.
5. **The feed is RSS 2.0 at `/@name/feed.xml`,** the sitemap at `/@name/sitemap.xml`. A page's slug is only `[a-z0-9-]`, so neither name can be a page's. Their addresses are absolute, from the server's configured origin (`WRITE_ON_ORIGIN`), never from the request's `Host`. Every value is escaped for XML (`& < > " '`) after dropping what XML 1.0 can't hold at all (control characters, unpaired surrogates, U+FFFE/U+FFFF), so a hostile title can't break a reader's parser. The feed lists the newest fifty; `guid` is the page's address (a draft's id is never shown). Both answer with `Content-Security-Policy: default-src 'none'; sandbox`, as images do, so opened directly they can't act as a page.
6. **Old names lead on.** While the index is on, `/@old`, `/@old/feed.xml` and `/@old/sitemap.xml` answer 301 to the current @name's (`no-cache`, as for pages); while it is off they are 404 like the new ones.
7. **The public route still reaches only reads.** The `/@` prefix route is given one more read, `index(name)`, and the origin; nothing reads a session or sets a cookie.

## Considered options

- *Store an excerpt at publish time*: a new column, and pages published before PP3 would show none without a backfill the SQL migrations can't compute.
- *Leave hidden pages off the index too*: the brief asks only that they leave the feed and sitemap; a writer who wants a page unlisted everywhere can unpublish it or keep the index off. Recorded for the owner as an open question. The owner answered on 15 December 2026: leave them off (ADR 0028).
- *A stylesheet of the index's own*: a second hash for no gain; sharing the pages' keeps one look and one policy.
- *Atom instead of RSS*: the brief names RSS; every reader takes RSS 2.0.
- *Absolute addresses from the `Host` header*: a request could then make the feed point anywhere.

## Consequences

- What the hosted app stores grows by one flag per writer, within the approved brief.
- The sitemap is at `/@name/sitemap.xml` and lists the pages under `/@name/`; nothing yet points crawlers to it (a site-wide `robots.txt` is outside this stream).
- Undoing it: drop the route and the setting's control; the column can stay at 0.
- Tested by `server/test/page-index.test.js` (opening line, index, feed, sitemap, hostile input), `server/test/pages.test.js` and `server/test/pages-routes.test.js` (the setting, 404 while off, the order, noindex, 301 from an old name, the policy, no cookie), `tests/pages.test.js`, `tests/publish-page.e2e.test.js` (the checkbox in jsdom) and `tests/publish-page.journey.test.js` (Chromium and the real server: the index renders, light or dark, with no script, and its feed).
