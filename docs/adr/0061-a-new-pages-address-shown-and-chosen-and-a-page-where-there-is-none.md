# A new page's address, shown and chosen before it is public; a small page where there is none; Publish opens where the draft is published

**Status: accepted, 24 December 2026.** The owner's decisions HO-12 A, HO-13 A, HO-14 A and HO-17 A on the decisions page of the full review of 23 December 2026 are recorded in stream #259 ("Owner decisions, second round"). Slice H5 brings them. One changes what a publish sends and how the server answers it (a chosen address, taken as asked or refused), one what the server answers a reader who has no page to read; how each is kept safe was left to the slice and is decided here. Amends [ADR 0024](0024-published-pages-images-addresses-and-search.md) (decisions 5 and 6) and [ADR 0023](0023-published-pages-are-sanitised-html-served-with-no-script.md).

## Context

- **HO-13.** The first press of Publish claimed the @name and made the page public at an address made from the draft's title, which the writer had not been shown; a draft with no title went out as `/@name/untitled`. "Change this page's address" appeared only once the page was public. And where the title's address was taken, the server quietly published at `slug-2`.
- **HO-14.** A reader who followed a taken-down or mistyped address got the one word "Gone" or "Not found" as plain text: no title, no language, no way on.
- **HO-12.** Publish… opened on Ghost's set-up form every time, also for a draft that is live as a Write_On page and for a writer who has never connected a blog.
- **HO-17.** The page's address, the index and feed links and the list's addresses were three colours in one panel.
- **Left from H3 and D3** (#270, #272): a draft published before its first sync is kept under this device's id; another device, which knows the draft by the server's id, would publish a second page.

## Decisions

1. **Before a draft's first publish the tab says where its page will be** (HO-13 A): under the @name, "Will be published at" and the address, its last part in a field. The first part follows the @name as it is typed (`yourname` until then); the last part starts as the title's address (`WriteOnPages.slugFor`), or the first of `-2`, `-3`… that no page of the writer's has or had (`WriteOnPages.freeSlug`). A draft with no title says so beside it: "This draft has no title yet, so its page would be headed “Untitled”. Give the draft a title, or choose the address here." What the writer types is kept for that draft while the page is open (not stored), and is checked as it is typed with the rule and words "Change this page's address" already uses.

2. **A first publish goes out at the address it asks for, or not at all.** `POST /api/pages` still carries `slug`; the server no longer changes it. For a draft with no page: 400 `bad_slug` if it isn't one (the same rule as before: lower-case letters and digits, single hyphens between, at most 80), 409 `slug_taken` if a page of the writer's has it **or had it** (an old address still sends readers to its page, ADR 0024, 5). So the address the tab showed is the address the page gets, and a refusal is said under the field, which takes the focus; nothing is published, and what was typed stays to be changed. The page checks the form itself first and then sends nothing, the @name's claim included. For a draft that has a page the `slug` sent is ignored, as before: a page stays where it is.
   - **This replaces the automatic `-2`** of ADR 0024, 6 on the server: the suggestion is now the page's (decision 1), made from what the server tells it, and the server only accepts or refuses. `PUT /api/pages/page` also answers 400 `bad_slug` (it was `bad_page`) for an address that isn't one.
   - **`GET /api/pages` answers `oldSlugs`**: the writer's own old addresses, so the suggestion can step round them. They are the writer's own data, already in their export; nothing of the draft is sent to learn them (ADR 0054's rule for the preview: no word of the draft leaves before Publish).
   - **An old address can't be taken by a first publish**, deliberately or not: the server can't tell a chosen address from a suggested one, and a redirect taken over by accident breaks a reader's link. The writer who wants an old address for another page publishes, then uses "Change this page's address", which ADR 0024, 6 already lets take it.
   - **A page open from before this version** sends the title's address as it always did; where that is taken it is now told so (409) instead of landing on `-2`. Reloading shows the field.

3. **Changing the address of a page already published is as it was**: "Change this page's address" (`PUT /api/pages/page`), the old address answering 301. The new field is offered only until the draft has a page, published or taken down; a page taken down and published again comes back at its own address. Offering the same field for a published page would be a second way to move a public address, one that also republishes the text; the owner's choice was about the first publish.

4. **With writers' subdomains on** (ADR 0029) the line shows the writer's site once they have an @name (`https://hazel.<domain>/…`, as the server gives it). Before the @name is claimed the page can't know the pages domain, so it shows `<origin>/@name/…`, which is a true address: the main host sends it on to the subdomain in one step.

5. **A reader with no page to read gets a small page of the pages' own** (HO-14 A): for a page taken down, 410 and "This page has been taken down by its writer."; for an address with no page (a mistyped one, an index that is off, anything else under `/@name` or on a writer's subdomain), 404 and "There’s no page at this address." It is `page-html.js`'s own shell: `lang`, a title ("Page taken down", "Page not found"), a heading, the pages' stylesheet and colour switch, no script, under the pages' own Content-Security-Policy (the same hash: no new style), `noindex` in its head and `X-Robots-Tag`, `Cache-Control: no-cache`, no session read and no cookie set.
   - **A way on only while the writer's index is on**: "More from *name*", to `/@name` (`/` on their subdomain), in their typeface. While it is off the small page is the same for a writer who exists and one who doesn't: no name, no link, the default typeface, so it tells a reader nothing the index's own 404 doesn't. An old @name leads to the index where it is now.
   - **What is a file stays one**: an image, a face, a feed or a sitemap that isn't there, and anything under `/@/`, is the plain-text 404 it was; so is every 404 of the app outside `/@`.

6. **Publish… opens where this draft is published** (HO-12 A): on the Write_On page tab if the open draft has a page (published or taken down), or the writer has an @name and no blog address kept; otherwise on Ghost, as before. A draft's page is known at once from the list the page already holds, or from the mark its publish left (`meta.pageMark`, ADR 0054); on a device that knows neither, the tab follows the list when it arrives, once, unless the writer has chosen a tab or is already in Ghost's form. The button's tooltip names the third place where it exists ("Publish to your blog, LinkedIn or a Write_On page"). Nothing is stored for this: it is not "the last tab used".

7. **One link style for the panel** (HO-17 A): `#pageAddressLink`, `#pageIndexLink` and `#pageFeedLink` take the accent colour the list's addresses have.

8. **A draft is synced before its first publish.** Where the open draft has never been synced, Publish runs one sync pass first (`accountUi.syncNow()`), then publishes under the server's id for the draft, so every device finds the page (`WriteOnPages.idFor`). The pass may replace the draft's object; the one then among the drafts is published and marked. Where the pass can't be made (the server refuses the draft, Source view), the page is published under this device's id as before, and stays that draft's page here (H3's fix). Pages already kept that way are not re-keyed: see "Consequences".

## Considered options

- *Keep the server's `-2` and tell the page afterwards*: the address shown would then sometimes not be the address got, which is the finding.
- *A flag for "this address was chosen"*, with the automatic suffix for unflagged ones: two rules for one field, to spare a stale tab a refusal it can recover from by reloading.
- *Ask the server for a free address* (`GET …?slug=`): sends the title's words before the writer has published.
- *Refuse an untitled draft* (HO-13 B): the owner chose A; the note says it and the field lets the writer choose.
- *The same field for a published page*: decision 3.
- *Say on the 410 who the writer was, always*: the @name is in the address, but the name they gave for their pages and their typeface are theirs to show by turning the index on.
- *The server re-keys a page when its draft first syncs*: the sync and the pages stores would need to know of each other, for a case decision 8 stops arising.
- *Remember the last tab used* (HO-12 B): the owner chose A.

## Consequences

- What is sent is unchanged in shape: `POST /api/pages` has the same fields; `slug` may now be the writer's own words. What is stored is unchanged: a page's `slug`, as before. `GET /api/pages` answers one more field.
- A page published before this version from a draft not yet synced is still kept under its first device's id; on another device that draft's tab reads "Not published", and publishing there is now refused where the address is the same (409 `slug_taken`: "One of your pages has that address, or had it before") instead of making a second page at `-2`. Unpublishing it from "Your pages" and publishing again from either device puts it right.
- Tested by `server/test/pages.test.js`, `server/test/pages-routes.test.js`, `server/test/page-html.test.js` and `server/test/pages-subdomains.test.js` (the address taken as asked or refused, old addresses, the small pages' words, links, policy and headers, files left plain), `tests/pages.test.js`, `tests/december-h5.e2e.test.js` (jsdom: the tab's opening, the address line and its refusals, two devices) and `tests/december-h5.journey.test.js` (Chromium and the real server: the line beside the @name, a chosen address, one link colour, a second device, a reader's 404 and 410 at 1100 and 390 px).
