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
| Posting to Ghost and LinkedIn | The Publish dialog's blog and LinkedIn tabs (a post sent to a self-hosted Ghost blog; a LinkedIn post made, counted, signed in for and sent, with saved mentions) and its "Copy or save a file" tab; Settings › Publishing; the desktop app's LinkedIn sign-in and publishing request. "Copy for LinkedIn" stayed, under File | [#428](https://github.com/amawbsau/write_on/pull/428) | [0040](adr/0040-the-network-edge-is-one-module.md), [0048](adr/0048-figures-drawn-in-a-piece-in-a-place-of-their-own.md), [0065](adr/0065-the-end-of-a-piece-and-the-tab-publish-opens-on.md), [0087](adr/0087-the-desktop-app-hardened-fuses-calls-requests-and-permissions.md) | Settings: `ghost`, `linkedin`, `linkedinContacts`, `publishTab`. A draft's meta: `ghostPost`, `featureImageRef` (its picture stays in the working `.md`), `wayOut` values `ghost` and `linkedin` |
| The browser launcher and its relay | `Start_Write_On_Browser.bat`, which served the page on Windows at `http://localhost:8765`, and its zip (`Write_On-browser.zip`); the local relay at `/__writeon_proxy` there and in `serve-ipad.js`; the page's side of it: the publishing request, the writer's proxy and the CORS help. `write_on.html` opened as a file is unchanged | [#429](https://github.com/amawbsau/write_on/pull/429) | [0040](adr/0040-the-network-edge-is-one-module.md), [0083](adr/0083-bounded-work-and-a-passkey-asked-for-again.md), [0084](adr/0084-a-draft-loads-nothing.md) | None. Drafts kept by a browser at `http://localhost:8765` stay in that browser at that address, and no copy of the app serves it now: back them up from the old launcher (Settings › Library & backup) before deleting it |
