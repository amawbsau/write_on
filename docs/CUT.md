# What was cut, and how to bring it back

The cut (stream #420, bet on 29 December 2026) took features out of the app. Their code is kept in git, not in the app: there is no switch that hides them. `main` as it stood before the first removal is the tag **`before-the-cut`**.

The pitch, the owner's decisions and the list of briefs are in [`docs/pitches/the-cut/`](pitches/the-cut/).

## The rules

- One pull request per feature removed, titled "cut: …". Each adds its line below.
- Stored data of a cut feature stays where it is, on devices and on the server, and is carried through sync and backups untouched. The last column says which fields those are.
- No server table or migration is removed.

## To bring a feature back

1. Find its line below and open its removal pull request.
2. Revert that pull request's merge commit on a branch from `main` (`git revert -m 1 <merge>`), or read the feature as it was with `git show before-the-cut:<path>`.
3. Resolve against what has changed since, run `npm run build:html`, and prove it as any slice.

Features that leaned on one another come back in the reverse of the order they went: the order below is the order of removal.

## The features

| Feature | What it was | Removed in | ADR | Stored fields it leaves |
|---|---|---|---|---|
| Posting to Ghost and LinkedIn | The Publish dialog's blog and LinkedIn tabs (a post sent to a self-hosted Ghost blog; a LinkedIn post made, counted, signed in for and sent, with saved mentions) and its "Copy or save a file" tab; Settings › Publishing; the desktop app's LinkedIn sign-in and publishing request. "Copy for LinkedIn" stayed, under File. **Came back in part:** "Copy as HTML", under File, for pasting a draft into Ghost ([#432](https://github.com/amawbsau/write_on/pull/432)) | [#428](https://github.com/amawbsau/write_on/pull/428) | [0040](adr/0040-the-network-edge-is-one-module.md), [0048](adr/0048-figures-drawn-in-a-piece-in-a-place-of-their-own.md), [0065](adr/0065-the-end-of-a-piece-and-the-tab-publish-opens-on.md), [0087](adr/0087-the-desktop-app-hardened-fuses-calls-requests-and-permissions.md) | Settings: `ghost`, `linkedin`, `linkedinContacts`, `publishTab`. A draft's meta: `ghostPost`, `featureImageRef` (its picture stays in the working `.md`), `wayOut` values `ghost` and `linkedin` |
| The browser launcher and its relay | `Start_Write_On_Browser.bat`, which served the page on Windows at `http://localhost:8765`, and its zip (`Write_On-browser.zip`); the local relay at `/__writeon_proxy` there and in `serve-ipad.js`; the page's side of it: the publishing request, the writer's proxy and the CORS help. `write_on.html` opened as a file is unchanged | [#429](https://github.com/amawbsau/write_on/pull/429) | [0040](adr/0040-the-network-edge-is-one-module.md), [0083](adr/0083-bounded-work-and-a-passkey-asked-for-again.md), [0084](adr/0084-a-draft-loads-nothing.md) | None. Drafts kept by a browser at `http://localhost:8765` stay in that browser at that address, and no copy of the app serves it now: back them up from the old launcher (Settings › Library & backup) before deleting it |
| The iPad home-screen and Scriptable builds | `Write_On-ipad-pwa` (the page with a manifest, icons and an offline worker, `sw.js`), its local server (`npm run serve:ipad`); `Write_On-ipad-scriptable` (a script that ran the page in Scriptable and kept the drafts in iCloud Drive); the page's side of both: registering `sw.js`, clearing a foreign service worker on `localhost`, and the Scriptable bridge. The hosted app on an iPad or phone, added to the Home Screen or not, is unchanged | [#430](https://github.com/amawbsau/write_on/pull/430) | [0044](adr/0044-drawings-excalidraw-as-a-bundle-beside-the-page.md), [0080](adr/0080-nothing-stored-is-written-over-unread.md), [0084](adr/0084-a-draft-loads-nothing.md) | None. An installed copy keeps its own drafts, and no new version of it comes; see below |
| The Windows desktop app | The portable `Write_On.exe` (Electron), its shipped spelling dictionaries and their language choice, its window (title bar, frame, own buttons), menu bar, desktop keys and zoom, File › Open Recent, Show in folder, About's version and releases, the "Match the system" choice, and the release and Windows workflows. The releases v1.0.0 and v1.0.1 stay on GitHub. The hosted app and `write_on.html` keep the page's own spelling, opening and saving files, menus, shortcuts and themes | [#431](https://github.com/amawbsau/write_on/pull/431) | [0003](adr/0003-electron-window-shows-only-the-app.md), [0043](adr/0043-one-copy-handed-files-and-the-windows-place.md), [0051](adr/0051-shipped-spelling-dictionaries-languages-and-about.md), [0057](adr/0057-open-recent-show-in-folder-and-a-file-changed-on-disk.md), [0058](adr/0058-a-file-opened-twice-the-save-on-the-way-out-and-esc-in-full-screen.md), [0060](adr/0060-one-menu-bar-from-the-command-registry.md), [0087](adr/0087-the-desktop-app-hardened-fuses-calls-requests-and-permissions.md) | Settings: `frameless`, and `theme` value `system` (still followed; no control offers it). A draft's `filePath` and meta `fileMark`. In the Windows profile only: the list of recent files, the window's place and the spelling languages |
| Published pages, on the page (the server's part is the next line) | The Publish dialog (publish, publish again, unpublish, the page's address and @name, the preview, its channel previews and its “still open” line), its button in the bar and in More and Ctrl/Cmd+Shift+B; the list of pages, the name, typeface and index settings, and the typeface under Settings › Account; “Published pages” under What your account holds; the copy of `server/lib/page-shell.js` in `write_on.html`. A linked copy's channel previews stayed. A finished draft that was published still says so | [#433](https://github.com/amawbsau/write_on/pull/433) | [0023](adr/0023-published-pages-are-sanitised-html-served-with-no-script.md), [0024](adr/0024-published-pages-images-addresses-and-search.md), [0025](adr/0025-a-writers-index-and-its-feed.md), [0028](adr/0028-a-writers-typeface-for-their-pages.md), [0054](adr/0054-pages-for-readers-and-writers.md), [0061](adr/0061-a-new-pages-address-shown-and-chosen-and-a-page-where-there-is-none.md), [0065](adr/0065-the-end-of-a-piece-and-the-tab-publish-opens-on.md), [0077](adr/0077-a-drawing-on-a-published-page-follows-the-readers-dark-mode.md) | A draft's meta: `pageMark`, `wayOut` value `page`. On the server, untouched: the pages, their images and drawings, the @names, old addresses, name, typeface and index setting |
| Published pages, on the server | The public pages at `/@name/slug`, the writers' indexes, feeds and sitemaps, their images and typefaces, old addresses; the API under `/api/pages`; writers' subdomains and Traefik's `/traefik` provider on its own port, with their settings (`WRITE_ON_PAGES_…`, `WRITE_ON_PROVIDER_PORT`, now ignored); `compose.traefik-host.yml` (left, empty); RUNBOOK step 14 (now how to switch subdomains off). Every old address answers 404, and so does any name under the app's host. To bring it back, revert this before the line above | #PR | [0023](adr/0023-published-pages-are-sanitised-html-served-with-no-script.md), [0024](adr/0024-published-pages-images-addresses-and-search.md), [0025](adr/0025-a-writers-index-and-its-feed.md), [0028](adr/0028-a-writers-typeface-for-their-pages.md), [0029](adr/0029-writers-subdomains.md), [0077](adr/0077-a-drawing-on-a-published-page-follows-the-readers-dark-mode.md), [0088](adr/0088-names-kept-containers-measured-and-a-compile-in-its-folder.md) | No table or migration removed: `handles`, `pages`, `page_images`, `slug_redirects`, `handle_redirects`, `reserved_handles`. Read by the account export (`server/lib/kept-pages.js`), deleted with the account, carried by backups |

## A page published before the cut

It is no longer served: its address answers 404, and so do its writer's index, feed and subdomain. Nothing of it was deleted. Its writer can:

- take a copy of it: Settings › Account › **Export everything** holds the published pages with their images (as the HTML that was served; a page taken down has none);
- delete the account, which deletes its pages with every draft and version on the server.

To remove one writer's pages and keep their account, whoever runs the server has to delete the rows themselves; nothing in the app or the server does it. A bookmark or a search engine's listing of an old address finds the ordinary "Not found".

## Drafts in an installed iPad copy

A copy installed before the cut keeps its drafts where it put them; nothing moves them. To bring them into the hosted app or `write_on.html`:

- **Home-screen app.** Open it from its icon, choose Settings › Library & backup › **Back up all drafts**, save the `.zip` to Files, and use **Restore from a backup…** in the other copy. One installed from an HTTPS address opens from its offline cache as long as iPadOS keeps it. One added from `npm run serve:ipad` over `http://` had no offline cache and needs that server: from the tag (`git checkout before-the-cut && npm ci && npm run build:ipad && npm run serve:ipad`), on the same computer at the same address, since another address is another store.
- **Scriptable.** The script and its `write_on.html` still run. Try **Back up all drafts** as above (saving a file from Scriptable has not been tried). If nothing is saved, use File › **Copy as Markdown** for each draft. Every draft is also in `iCloud Drive/Scriptable/Write_On/write_on_state.json`; Restore does not read that file, so keep it until the drafts are across.

## Drafts in the Windows desktop app

The app keeps its drafts in the Windows profile, in `%APPDATA%\Write_On` (an earlier document said `%APPDATA%\drafti.ng`; look for either), not in the folder `Write_On.exe` is in. Nothing else reads them, so deleting that folder of the profile deletes them; deleting the app's own folder does not.

To bring them out, run the app (the zip of [v1.0.1](https://github.com/amawbsau/write_on/releases/tag/v1.0.1) if it was deleted; it finds the same profile), choose Settings › Library & backup › **Back up all drafts**, and use **Restore from a backup…** in the hosted app or `write_on.html`. A draft that was saved to a `.md` file also opens from that file with File › **Open .md…**. The owner confirmed on 30 December 2026 that any desktop drafts are backed up.
