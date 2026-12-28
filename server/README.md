# Write_On's server

The hosted, multi-user Write_On ([ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md)). It serves the built
`write_on.html` at `/`, answers `/api/health`, and since slice W2 has accounts: invitations,
passkey sign-in, recovery codes and sessions; since W3, drafts with every version kept, encrypted
at rest; since W8, account settings (passkeys, recovery codes, signing out everywhere, export,
deleting the account) and, for admins, invitations listed and revoked; since W6s, stored AI keys,
encrypted under a key of their own; since W9s, PDF from the page's LaTeX exports, compiled by a
walled-off worker. The page uses them from W4 onwards. It has its
own `package.json` and lockfile: the page and the desktop app ship nothing of it.

```bash
node server/main.js                     # http://localhost:8080, the repository's write_on.html
node server/invite.js --admin           # the first admin's invitation link (same settings)
node server/backup.js                   # an encrypted backup (WRITE_ON_BACKUP_KEYS)
node server/restore.js <file> --replace # restore one, with the server stopped
WRITE_ON_PDF_SOCKET=/tmp/pdf.sock node server/pdf-worker.js  # the compile worker (needs TeX Live)
cd server && npm test                   # its tests alone (the root's npm run check runs them too)
```

The root's `npm ci` installs the server's dependencies too (`scripts/server-deps.js`), and the
test runners install them when `server/node_modules` is missing or stale.

A JSON body holds the fields its route's table shows and nothing else: one the route doesn't read
is refused with that route's own 400 code, never ignored, so a misspelt field fails loudly
(`lib/http.js`, `fields`; stream #186). Each module exports the field lists it reads (`BODIES`),
and `tests/server-fields.test.js` runs the page's senders against them.

## Settings

All from the environment, checked together at start: the server says everything that is wrong
and exits 1.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | Port to listen on; `0` takes any free port (the tests use it) |
| `HOST` | `127.0.0.1` | Address to listen on; `0.0.0.0` inside a container |
| `WRITE_ON_ORIGIN` | `http://localhost:<PORT>` | The origin people use, e.g. `https://keepwriti.ng`. Passkeys and cookies are bound to it. `https` except for `localhost`; required when `NODE_ENV=production` |
| `WRITE_ON_PAGE` | `../write_on.html` | The built page to serve, read once at start; its policy allows its script by hash, worked out then ([ADR 0084](../docs/adr/0084-a-draft-loads-nothing.md)), so a proxy in front must not rewrite the page |
| `WRITE_ON_DRAWING` | `../drawing` | The drawing bundle's folder ([ADR 0044](../docs/adr/0044-drawings-excalidraw-as-a-bundle-beside-the-page.md)), read once at start and served at `/drawing/…`. Absent, the server starts without it and drawings can't be edited there; incomplete, it refuses to start |
| `WRITE_ON_DATA_DIR` | `server/data` | Where the SQLite database lives (`write_on.sqlite`), created mode 700; required in production |
| `WRITE_ON_AUTH_PROVIDER` | `passkey` | The sign-in provider: `passkey`, or `oidc` (a stub until Authentik comes in; it answers 501) |
| `WRITE_ON_OIDC_ISSUER`, `WRITE_ON_OIDC_CLIENT_ID` | | Authentik's issuer URL (https) and client id, needed for `oidc` (`lib/provider-oidc.js` says how to set Authentik up) |
| `WRITE_ON_TRUST_PROXY` | | `1` behind Caddy: rate limits key on the last `X-Forwarded-For` address instead of the socket's |
| `WRITE_ON_DRAFT_KEYS` | local keys | The keys drafts are sealed with: `<id>:<32 bytes, base64>`, comma-separated, the first sealing new text ("Encryption at rest"). Required in production; locally, unset, the server makes `local-draft-keys` in the data directory |
| `WRITE_ON_AI_KEYS` | local keys | The keys stored AI keys are sealed with, in the same form as `WRITE_ON_DRAFT_KEYS` ("Stored AI keys"). Never a drafts key. Required in production; locally, unset, the server makes `local-ai-keys` in the data directory |
| `WRITE_ON_BACKUP_KEYS` | | Only for `backup.js` and `restore.js`: the keys backups are sealed with, in the same form as `WRITE_ON_DRAFT_KEYS` (the first seals, the rest open older backups). Never a drafts key or an AI keys key |
| `WRITE_ON_BACKUP_DIR` | `backups` beside the data directory | Where `backup.js` writes (`/backups` in the container) |
| `WRITE_ON_BACKUP_KEEP` | `14` | How many backups `backup.js` keeps there; `0` keeps every one |
| `WRITE_ON_SAVES_PER_MINUTE` | `240` | How many saves of drafts one writer may make in a minute; past it, 429 `too_many_requests` with `Retry-After` |
| `WRITE_ON_WRITER_STORAGE_MB` | `5120` | What one writer's drafts, their history and pictures may take in the database, in MB; a save past it is 507 `storage_full` |
| `WRITE_ON_PDF_SOCKET` | | The compile worker's Unix socket ("PDF from LaTeX"), for the server and for `pdf-worker.js`. Unset, the server offers no PDF (`GET /api/pdf` says `available: false`). The image sets `/run/write_on-pdf/pdf.sock` |
| `WRITE_ON_PAGES_DOMAIN` | | Writers' subdomains ("Writers' subdomains" below): the domain whose subdomains are writers' sites, the origin's host or a parent of it (`keepwriti.ng`). Unset, they are off and pages stay at `/@name/…` |
| `WRITE_ON_PAGES_MODE` | `per-host` | `per-host` (a certificate per writer's host) or `wildcard` (one `*.<domain>` certificate, by a DNS challenge) |
| `WRITE_ON_PAGES_ENTRYPOINT`, `WRITE_ON_PAGES_RESOLVER`, `WRITE_ON_PAGES_SERVICE` | `websecure`, `letsencrypt`, `write_on@docker` | The Traefik entrypoint, certificate resolver and service the writers' routers use |
| `WRITE_ON_PROVIDER_PORT` | | The port of Traefik's HTTP provider (`GET /traefik`), its own and never `PORT`; only with `WRITE_ON_PAGES_DOMAIN`. Unset, no provider |
| `NODE_ENV` | | `production` makes `WRITE_ON_ORIGIN`, `WRITE_ON_DATA_DIR`, `WRITE_ON_DRAFT_KEYS` and `WRITE_ON_AI_KEYS` required |

Passkeys are bound to `WRITE_ON_ORIGIN`'s host name (the WebAuthn RP ID).

Logs are JSON lines on stdout. Fields named like secrets are redacted, and requests are logged
by path without their query string. Request bodies are never logged.

## Signing in

Sign-up is by invitation only. The first admin's invitation comes from `server/invite.js` on the
server's machine; after that a signed-in admin makes them (`POST /api/invitations`). An
invitation is a link, `<origin>/#invite=<token>`, valid for seven days and once; its token is in
the fragment, so it never reaches a server log.

| Route | Body | Gives |
|---|---|---|
| `GET /api/me` | | `{ user }`, or 401 |
| `GET /api/session` | | `{ user }`, or `{ user: null }`: always 200, so the page can ask without an error in the browser's console (W4a) |
| `POST /api/auth/register/begin` | `{ invitation, name }` | `{ ceremony, options }` for `navigator.credentials.create` |
| `POST /api/auth/register/finish` | `{ ceremony, response }` | `{ user, recoveryCodes }` (shown once) and a session |
| `POST /api/auth/signin/begin` | | `{ ceremony, options }` for `navigator.credentials.get` |
| `POST /api/auth/signin/finish` | `{ ceremony, response }` | `{ user }` and a session |
| `POST /api/auth/recover` | `{ code }` | `{ user, codesLeft }` and a session; the code is spent |
| `POST /api/auth/signout` | | the session ended |
| `POST /api/auth/check/begin`, `.../finish` | as sign-in, signed in | `{ checked: true }`: the person has used one of their own passkeys again in this session ("Asked again", below); 403 `check_failed` for any other |
| `POST /api/auth/passkeys/begin`, `.../finish` | as registration; `begin` takes `{ label }`, optional | another passkey for the signed-in user, with the name they gave it (one line, at most 40 characters; 400 `bad_label`, ADR 0050); 403 `check_again` |
| `POST /api/invitations` | `{ admin }` | `{ id, url, admin, expiresAt }` (admins only; `id` is the invitation's in `GET /api/invitations`, never its token); 400 `bad_invitation` for any other field |
| `POST /api/invitations/check` | `{ invitation }` | `{ live }`: whether the token is an unused, unexpired invitation's, and nothing else of it (ADR 0050). Signed out; rate-limited per client as sign-in is, on a count of its own; 400 `bad_invitation` for any other field |

`options` and `response` are WebAuthn's JSON forms (`PublicKeyCredential.parseCreationOptionsFromJSON`,
`credential.toJSON()`). A ceremony lasts five minutes and is used once. A registration, finish or
recovery body with any field but the ones above is 400 `bad_auth`, and starts no session, spends no
code and uses no invitation.

The rules, each held by a test named `security: ...`:

- **Sessions** are 256 random bits in a `__Host-write_on` cookie: `Secure`, `HttpOnly`,
  `SameSite=Lax`, `Path=/`, no `Domain`, thirty days. A new session ends the one the browser had. Expired ones are
  deleted when the server starts and whenever a session does.
- **Asked again** (ADR 0083, 0088): adding or removing a passkey, making new recovery codes and deleting the account need a
  passkey used in the session within the last five minutes, or answer 403 `check_again`. A recovery code
  counts for its five minutes, and a session begun with one may add a passkey at any time, until it has.
- **CSRF**: every request other than GET and HEAD must carry `Origin: <WRITE_ON_ORIGIN>` and
  `X-Write-On: 1`, or it is refused with 403 before its handler runs.
- **Hashed**: session ids, invitation tokens and recovery codes are stored only as SHA-256 hashes
  (each has at least 80 random bits, so a slow hash would add nothing).
- **Rate limits** per client: ten sign-in or registration attempts a minute, five recovery codes
  a quarter hour; past them, 429 with `Retry-After`. A client is an IPv4 address or an IPv6 /64.
- **Nothing secret is logged** or kept in a test fixture: the tests make their passkeys
  (`test/helpers/authenticator.js`) and tokens when they run.

The provider sits behind one interface (`lib/provider-passkey.js` describes it): `passkey` now,
`oidc` later. Users are keyed by the app's own id; `identities` maps (provider, subject) to it.

## Drafts and history

Every route needs a session and reaches only the signed-in person's own drafts. Ids are the
server's own random tokens and go in the query string, which is never logged.

| Route | Body | Gives |
|---|---|---|
| `GET /api/drafts` | | `{ drafts: [{ id, title, head, createdAt, updatedAt }] }`, newest first, no text |
| `POST /api/drafts` | `{ title, text, meta }` | 201 `{ draft }`: a new draft, its first version `head` |
| `POST /api/drafts` | `{ id, base, title, text, meta }` | `{ draft }` with a new `head`; or 409 `{ error: 'conflict', draft }` when `base` isn't the current version, and nothing changes |
| `GET /api/drafts/draft?id=` | | `{ draft: { id, title, text, meta, head, createdAt, updatedAt } }` |
| `DELETE /api/drafts/draft?id=` | | `{ deleted: true }`: the draft and every version of it |
| `GET /api/drafts/versions?id=` | | `{ versions: [{ id, parent, createdAt, chars }] }`, newest first, no text |
| `DELETE /api/drafts/versions?id=` | | `{ deleted: n }`: every version but the current one |
| `GET /api/drafts/version?id=&version=` | | `{ version: { id, draftId, parent, createdAt, title, text, meta } }` |
| `DELETE /api/drafts/version?id=&version=` | | `{ deleted: 1 }`; 409 `current_version` for the current one |
| `GET /api/settings/history` | | `{ retentionDays }`: `null` keeps everything (the default) |
| `PUT /api/settings/history` | `{ retentionDays }` | `null`, or 1 to 36500 days; older versions go at once and on each save, never a draft's current one; 400 `bad_retention` otherwise, or for any other field |

`meta` is the draft's own data, as the page keeps it in `doc.meta` (the brief, the clear-writing
switch, backed claims, images and later paragraph notes and takes): any JSON object, which the
server stores and returns as it was given. Leave it out and it is `{}`; versions saved before it
existed read back with `{}` too, so older pages work unchanged. It is a version's like its text:
saved with each one, sealed with it, returned by read, version read and the export, and a
conflict changes it no more than the text. The list leaves it out, as it leaves out the text.

A title may be up to 1,000 characters, the text up to 8 MiB and `meta` up to 24 MiB as JSON
(413 `too_large` beyond either; 400 `bad_draft` when `meta` isn't an object, or for any field but `id`,
`base`, `title`, `text` and `meta`); the whole body up
to 33 MiB, so both fit at their limits. `meta` is the larger because images live in it, as data
URLs: 24 MiB holds a draft's worth of screenshots and photos the page has inserted. A save
without `meta` stores `{}` for that version, so a page that keeps meta sends it with every save.
A save past the writer's limits (`WRITE_ON_SAVES_PER_MINUTE`, `WRITE_ON_WRITER_STORAGE_MB`) is 429
`too_many_requests` or 507 `storage_full`: nothing changes, nothing is deleted to make room, and
reading and deleting still work. The page keeps the words on the device and says why: after a 429
it sends nothing until `Retry-After` has passed; after a 507 it leaves that draft until it changes,
something is deleted, or ten minutes have passed.

Large pictures (data URLs of 1 KB or more) are stored once per draft, beside the versions that show
them (`lib/pictures.js`, [ADR 0085](../docs/adr/0085-backups-of-any-size-pictures-kept-once-and-limits.md));
the API is the same, and every version reads back byte for byte. `node server/pictures.js --pack`
does the same for versions stored before, `--undo` puts them all back for the server before; stop
the server for either. Every save is a version, so to wind back the page saves an old version's text and meta as a new
one (W5). The rules, each held by a test
named `security: ...` in `test/drafts.test.js` and `test/drafts-routes.test.js`:

- **Scoped by user**: every query matches the signed-in person's id on the row itself
  (`lib/drafts-db.js`). Another person's draft or version, by its real id or a guess, is 404, the
  same as one that doesn't exist (an update to it is 404 too, never a conflict).
- **No plain text on disk**: a version's title, text and meta are sealed together; the database file,
  its write-ahead log and the logs never hold them.

## The shelves

The author's proof shelf, customer words and swipe file (issue #42, CM12;
[ADR 0014](../docs/adr/0014-the-shelves-sync-with-an-account.md)), and their problem log and
positioning card (issue #147, TS3; [ADR 0021](../docs/adr/0021-the-problem-log-and-positioning-card-sync-with-the-shelves.md)),
and a law a week's start date and notes (issue #166, ML1; [ADR 0026](../docs/adr/0026-a-law-a-week-syncs-with-the-shelves.md)),
which the page keeps as settings, synced as one record per person. Both routes need a session and reach only the signed-in
person's own record.

| Route | Body | Gives |
|---|---|---|
| `GET /api/shelves` | | `{ shelves: { proofShelf, customerWords, swipeFile, problemLog?, positioning?, lawWeek? }, head, updatedAt }`; all three `null` before the first save |
| `PUT /api/shelves` | `{ base, shelves }` | `{ head, updatedAt }`; or 409 `{ error: 'conflict', head }` when `base` isn't the current version (`null` before the first save), and nothing changes |

`shelves` holds only those six lists (400 `bad_shelves` for anything else, pasted notes
among them, and for any field beside `base` and `shelves`); a missing shelf is stored empty, while a missing `problemLog`, `positioning` or `lawWeek` is kept
as it was (so a save from an older page, which knows only the shelves, never empties them). Each
list holds at most 100 entries: on a shelf, a line of text or a flat record of `kind`, `text`,
`source` and `note`; in the problem log, a flat record of `text`, `who`, `heard` (a whole number to
100,000), `pain`, `now` and `fit`; on the card, a flat record of `kind` and `text`; in a law a
week, a flat record of `kind`, `law` and `text`; each text up to
1,000 characters, and the whole at most 1 MiB as JSON (413 `too_large`). Only the current record is kept, no history:
the page merges another device's record with its own and saves the result on the version it
read. It is sealed at rest under the drafts keys, bound to its owner and version, resealed by
`rekey.js` after a rotation, in the export as `shelves` (`null` when none) and deleted with the
account. Tests named `security: ...` in `test/shelves-routes.test.js` hold that one person never
reads or changes another's, and that the database never holds it in plain form.

## The AI choice

The AI provider and model a signed-in person chose in Settings, AI (issue #23, W11;
[ADR 0016](../docs/adr/0016-the-ai-choice-follows-the-account.md)), kept with the account so every
device they sign in on follows it, and a key kept on the server ("Stored AI keys") is used on each
without choosing the provider again. Both routes need a session and reach only the signed-in
person's own choice.

| Route | Body | Gives |
|---|---|---|
| `GET /api/settings/ai` | | `{ provider, model, endpoint, apiVersion, updatedAt }`; all `null` before the first save |
| `PUT /api/settings/ai` | `{ provider, model, endpoint?, apiVersion? }` | the same, now kept |

`provider` is `none`, `anthropic`, `gemini`, `openai` or `azure` (400 `bad_provider`; the hosted
page offers no Ollama); `model` a string of at most 200 characters, `''` for the provider's default
(400 `bad_model`). Azure OpenAI (W15) also keeps its resource's `endpoint` and `apiVersion`, each
`''` or in the form the relay accepts ("The AI relay"; 400 `bad_endpoint`, `bad_version`); `''`
for every other provider. Any other field, a key among them, is 400 `bad_choice`: **never a key**. Thirty
changes a minute per person (429 `too_many_requests` with `Retry-After`); reading isn't limited.
It isn't secret, so it isn't sealed; it is in the export as `aiChoice` (`null` when none) and
deleted with the account. Tests named `security: ...` in `test/ai-choice-routes.test.js` hold that
one person never reads or changes another's, and that no key is taken or kept.

## Goals & habits

A signed-in person's Settings › Goals & habits (issue #23, W12a;
[ADR 0017](../docs/adr/0017-goals-follow-the-account.md)), kept with the account so every device
they sign in on follows it: the daily goal, goal bar, confetti, chain calendar with its rest days,
freezes and how it counts, sprints, the nudge and its pause, milestones, the weekly recap, where
you left off and the starter. Look and feel and the other settings stay on each device. Both routes
need a session and reach only the signed-in person's own goals.

| Route | Body | Gives |
|---|---|---|
| `GET /api/settings/goals` | | `{ goals, updatedAt }`; both `null` before the first save |
| `PUT /api/settings/goals` | `{ goals }` | the same, now kept; the last save wins |

`goals` holds only these fields, each as the page keeps it: `dailyGoal` (a whole number, 0 to
100,000), `chainRestDays` (distinct days 0 to 6, Sunday 0), `chainFreezes` (0 to 2), `chainBy`
(`day` or `week`), `chainWeekDays` (1 to 7), `nudgeAfter` (30, 60 or 120) and the switches
`goalBar`, `goalConfetti`, `chainCalendar`, `sprints`, `nudge`, `milestones`, `weeklyRecap`,
`leftOff` and `starter` (true or false). A field left out isn't kept; any other field, or a value
outside these, is 400 `bad_goals`, so no other setting can ride along. Thirty changes a minute per
person (429 `too_many_requests` with `Retry-After`); reading isn't limited. Not secret, but it
shows how someone writes, so it is sealed at rest under `WRITE_ON_DRAFT_KEYS` and bound to its
owner, as the shelves are; resealed by `rekey.js`, in the export as `goals` (`{ goals, updatedAt }`,
or `null` when none) and deleted with the account. Tests named `security: ...` in
`test/goals-routes.test.js` hold that one person never reads or changes another's, and that
nothing else is taken or kept.

## The writing log

Each signed-in device's writing log (issue #23, W12b;
[ADR 0017](../docs/adr/0017-goals-follow-the-account.md)): the words it wrote per day and per
draft, its sprints and each day's goal, as the page keeps it (`src/writing-log.js`). Every device
sends only its own log, under a random device id it keeps; the page adds every device's up, so the
goal bar, confetti, chain calendar, milestones and weekly recap count the words written on all of
them. Nothing is added up on the server. Both routes need a session and reach only the signed-in
person's own logs.

| Route | Body | Gives |
|---|---|---|
| `GET /api/writing-log` | | `{ devices: [{ device, log, updatedAt }] }`, the least recently saved first; `[]` before the first save |
| `PUT /api/writing-log` | `{ device, log }` | `{ device, log, updatedAt }`: that device's log, replaced; the others are kept |

`device` is 8 to 64 letters, digits, `-` or `_`. `log` is `{ days, celebrated, recapShown? }`:
`days` maps at most 400 dates (`YYYY-MM-DD`) to `{ words, drafts, sprints?, goal? }`, where
`words` is a whole number, `drafts` maps at most 200 of the server's draft ids to whole numbers of
words (1 or more), `sprints` is at most 100 `{ minutes (1 to 45), words, endedAt }` and `goal` is
0 to 100,000; `celebrated` is a date or `''` and `recapShown` a date. Anything else is 400
`bad_log` (400 `bad_device` for the id). A hundred devices a person at most (409
`too_many_devices` for one more); a device not seen for a long time stays counted. Thirty saves a
minute per person (429 `too_many_requests` with `Retry-After`); reading isn't limited. Sealed at
rest under `WRITE_ON_DRAFT_KEYS`, bound to its owner and device; resealed by `rekey.js`, in the
export as `writingLog` (the devices' list, `[]` when none) and deleted with the account. Tests named
`security: ...` in `test/writing-logs-routes.test.js` hold that one person never reads or changes
another's, and that nothing else is taken or kept.

## Account and admin

Every route needs a session and reaches only the signed-in person's own account; the invitation
routes are admins' only (403 `admin_only` for anyone else). Ids go in the query string.

| Route | Body | Gives |
|---|---|---|
| `GET /api/account` | | `{ user, passkeys: [{ id, label, createdAt, usedAt }], recoveryCodesLeft }`; `label` is the name the writer gave the passkey, `''` until they do |
| `PUT /api/account/passkey?id=` | `{ label }` | `{ passkey: { id, label } }`: named, or with `''` back to its number; 400 `bad_label` unless one line of at most 40 characters, or for any other field |
| `DELETE /api/account/passkey?id=` | | `{ passkeys: n, signedOut: n }`: how many are left, and how many of the person's other sessions ended with it (ADR 0083); 409 `last_passkey` for the only one; 403 `check_again` |
| `POST /api/account/recovery-codes` | | `{ recoveryCodes }`: ten new codes, shown once; the old ones stop working; 403 `check_again` |
| `POST /api/account/signout-everywhere` | | `{ signedOut: n }`: every session of the person ends, this one too |
| `GET /api/account/export` | | a download, `write_on-export-<date>.json`: `{ format: 'write_on-export', version: 1, exportedAt, user: { name }, drafts: [{ id, title, text, meta, head, createdAt, updatedAt, versions: [{ id, parent, createdAt, title, text, meta }] }], shelves, aiChoice, goals, writingLog }`, newest first; `shelves` is the author's shelves ("The shelves"), or `null`; `aiChoice` is `{ provider, model, updatedAt }` ("The AI choice"), or `null`; `goals` is `{ goals, updatedAt }` ("Goals & habits"), or `null`; `writingLog` is every device's `{ device, log, updatedAt }` ("The writing log"), or `[]`; `pages` (PP4) is `{ handle, oldHandles, index, pages: [{ draftId, handle, slug, path, oldSlugs, title, state, hideFromSearch, publishedAt, updatedAt, html, images: [{ path, type, data }] }] }`, the latest changed first: `handle` is `null` before an @name is claimed, `html` is `null` for a page that's gone, and each image's `data` is a data URI of its bytes |
| `DELETE /api/account` | `{ confirm: <the account's name> }` | `{ deleted: true }`, signed out; 400 `confirm_required` without the name, or with any other field; 409 `last_admin` for the only admin; 403 `check_again` |
| `GET /api/invitations` | | `{ invitations: [{ id, admin, state, createdAt, expiresAt, usedAt, createdBy, usedBy }] }`, newest first; `state` is `pending`, `used` or `expired`; `createdBy` and `usedBy` are names (or `null`) |
| `DELETE /api/invitations/invitation?id=` | | `{ revoked: true }`: the link stops working; 409 `invitation_used` for a used one, which stays as the record of who joined |

What they do, and why:

- **A passkey id** is the credential's own id (the browser has it too). The last passkey can't be
  removed, so nobody locks themselves out; add another first. Recovery codes stay a way back in.
- **An invitation's id** is the hash the database keeps, never its token: a link can't be shown
  again, only revoked. Revoking deletes the row.
- **The export** is written a version at a time, never held whole (a draft may be 8 MiB of text and 24 MiB of meta, with
  every version) and a published page at a time (its images can be 15 MiB), and is never cached. It holds the text in
  plain form: it is the person's copy.
- **Deleting an account** deletes the user, and with them (`ON DELETE CASCADE`) their identities,
  recovery codes, sessions, drafts, versions, history settings and shelves; their passkeys are deleted in
  the same transaction (they hang off the identity's subject). Invitations they made or used are
  kept, without the name. The database overwrites deleted rows (`PRAGMA secure_delete`) and its
  write-ahead log is truncated at once, so nothing of the account is left in the live database
  files. **It lives on in backups** until they age out: the newest 14 on the server, and off-site
  copies until the owner deletes them ([`deploy/RUNBOOK.md`](../deploy/RUNBOOK.md), "Deleted
  accounts and backups"). The only admin can't delete their account: invite another admin first.
- **An admin can't delete another person's account** through the API. People delete their own.
- Each change is logged by name (`passkey removed`, `recovery codes replaced`, `signed out
  everywhere`, `drafts exported`, `account deleted`, `invitation revoked`) with the user's id,
  never a code, a passkey id, a session or any text. Tests named `security: ...` in
  `test/account-routes.test.js` hold these rules.

## Stored AI keys

A signed-in person may keep their AI provider keys on the server ([ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md),
section 7), one per provider: `anthropic`, `azure`, `gemini` or `openai`, the providers the page asks a key
for (Ollama runs on the person's own machine and needs none). The offline page and the desktop app
keep keys for the session only, as before. All JSON, every route signed in (401 `not_signed_in`
otherwise), and changes need this origin and `X-Write-On: 1` like every other.

| Route | Body | Answer |
|---|---|---|
| `GET /api/ai-keys` | | `{ keys: [{ provider, savedAt, tried }] }`, by provider; never a key. `tried` is how the key's one try went when it was saved: `ready`, `refused`, `unreachable` or `untried` |
| `PUT /api/ai-keys` | `{ provider, key }`, and for Azure `endpoint` and `apiVersion` | `{ key: { provider, savedAt, tried } }`: saved, replacing any key for that provider, then tried once (below); 400 `bad_provider`, or `bad_key` unless 8 to 1,000 printable characters without spaces, or for any other field |
| `DELETE /api/ai-keys/key?provider=` | | `{ deleted: true }`; 404 when none is saved |

What they do, and why:

- **No response ever carries a key**, not even to its owner: the hosted page's AI calls go
  through the server ("The AI relay", below), which opens the key there (`lib/ai-keys.js`, `key`).
- **Sealed at rest** with AES-256-GCM under `WRITE_ON_AI_KEYS`, a key of its own: never a drafts
  key (the server refuses to start with one) nor a backup key. The owner's id and the provider
  are bound in as associated data, so a sealed key copied into another row won't open.
- **Saving and deleting are rate-limited** per client like sign-in: ten a minute (429 with
  `Retry-After`). Listing isn't.
- **Deleted with the account** (`ON DELETE CASCADE`, then overwritten by `secure_delete`), and
  **left out of the export**, which holds no key.
- **Tried once when saved** (ADR 0050): the server lists the provider's models with the key (the
  relay's `models` call, ten seconds at most) and answers `tried`: `ready`, `refused` (the provider
  said no to the key: 401 or 403, for Gemini also 400), `unreachable` (no answer, or one that says
  nothing of the key) or `untried` (Azure without its endpoint and API version, which the page sends
  with the save and which are not stored here). The key is stored first and stays whatever the
  answer; the outcome is kept with it and cleared when the key is replaced.
- **Never logged:** `ai key saved`, `ai key tried` (with its outcome) and `ai key deleted` name the user's id and the provider,
  nothing more. Tests named `security: ...` in `test/ai-keys-routes.test.js` hold these rules,
  among them that a key never appears in the database file, the log or any response.

Make the key like the drafts key, and keep a copy in the password manager with the others
([`deploy/RUNBOOK.md`](../deploy/RUNBOOK.md), step 6); losing it loses only the stored AI keys,
which people can save again.

```bash
echo "WRITE_ON_AI_KEYS=a$(date +%Y%m):$(openssl rand -base64 32)"
```

## The AI relay

Served from the app's origin, the page may talk only to that origin (`connect-src 'self'`), so its
AI calls come here and the server makes them with the person's stored key ([ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md),
sections 3 and 7; `lib/ai-relay.js`). The key never leaves the server. Signed in only, and, like
every change, with this origin and `X-Write-On: 1`.

| Route | Body | Answer |
|---|---|---|
| `POST /api/ai/relay` | `{ provider, call, model?, body?, endpoint?, apiVersion? }` | `{ ok, status, text }`: the provider's own status and reply text |

- **`call`** is `generate` (the page's prompt: `body` is the JSON object the page sends the
  provider today, `src/core.js`'s `buildProviderHttpCall`) or `models` (the provider's model list:
  no `body`). **`model`** is needed only for Gemini's `generate`, where it goes in the path: letters,
  digits, `.`, `_` and `-`, at most 100 characters. Anthropic and OpenAI take the model in `body`.
- **Fixed hosts and paths, nothing chosen by the request**: the server builds every URL itself.

  | Provider | Host | `generate` | `models` | Key sent as |
  |---|---|---|---|---|
  | `anthropic` | `api.anthropic.com` | `POST /v1/messages` | `GET /v1/models` | `x-api-key`, with `anthropic-version: 2023-06-01` |
  | `gemini` | `generativelanguage.googleapis.com` | `POST /v1beta/models/<model>:generateContent` | `GET /v1beta/models` | `x-goog-api-key` (never in the URL) |
  | `openai` | `api.openai.com` | `POST /v1/chat/completions` | `GET /v1/models` | `Authorization: Bearer` |
  | `azure` | the writer's `endpoint` (below) | `POST /openai/deployments/<model>/chat/completions?api-version=<v>` | `GET /openai/deployments?api-version=<v>` | `api-key` |

  **Azure OpenAI** (W15) is the one provider without a fixed host, since each writer has their own
  resource, so it can't become an open proxy only by this rule: `endpoint` must be exactly
  `https://<name>.openai.azure.com` or `https://<name>.cognitiveservices.azure.com`, `<name>`
  matching `^[a-z0-9][a-z0-9-]{1,62}$` (no user-info, port, path, query or fragment; 400
  `bad_endpoint`); `model` is the deployment, `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`, needed for
  `generate` (400 `bad_model`); `apiVersion` is a date, perhaps with `-preview` (400
  `bad_version`). The server builds the URL from them, only these two paths.

  Redirects are refused. **Ollama is not relayed**: it runs on the writer's own machine at a URL
  they give, which the server can't reach and mustn't be told to fetch. The hosted page doesn't
  offer Ollama (the owner's decision of 13 December 2026; `connect-src 'self'` refuses a direct
  call); the offline page and the desktop app keep it.
- **The page's side** (slice W6, `src/ai-keys.js`): signed in, while a key is kept for the chosen
  provider, every AI call the page makes comes here as `{ provider, call, model, body }`, built
  from the call it would have made to the provider; otherwise a key typed in the session is used
  as before.
- **A provider's refusal is not the relay's**: a wrong key, an unknown model or a provider's rate
  limit comes back as `200 { ok: false, status, text }`, so the page reads it as it reads a reply it
  fetched itself. The relay's own answers are errors as elsewhere: 400 `bad_relay` (a field but the six above), `bad_provider`, `bad_call`,
  `bad_model` or `bad_body`; 409 `no_key` (no key saved for that provider); 413 `too_large` (a
  body over 2 MiB); 429 with `Retry-After`; 502 `provider_unreachable` or `reply_too_large` (a reply
  over 2 MiB); 504 `provider_timeout` (no whole reply within a minute).
- **Rate-limited per person**: thirty calls a minute.
- **Never logged**: `ai relayed` names the user's id, the provider, the call and the provider's
  status; `ai relay failed` the same with the error. Never the key, the body or the reply. Tests
  named `security: ...` in `test/ai-relay-routes.test.js` and `test/ai-relay.test.js` hold these
  rules; the tests never reach a provider (the server's tests hand it a stub, and the test
  helper refuses every outbound request otherwise).
- **The server needs outbound HTTPS** to those three hosts, and nothing else does.

## Readwise

A signed-in writer may connect their Readwise account ([ADR 0070](../docs/adr/0070-readwise-on-the-hosted-app-the-token-kept-on-the-server.md),
amending ADR 0006): they give their Readwise access token once, and the server reads their library
with it (`lib/readwise.js`). The page talks only to this origin; the server makes every call, to
`https://readwise.io` alone (a constant: no request names a host or a path), with `GET` only:
nothing is written to Readwise. All JSON, every route signed in (401 `not_signed_in` otherwise),
and changes need this origin and `X-Write-On: 1` like every other.

| Route | Body | Answer |
|---|---|---|
| `GET /api/readwise` | | `{ readwise: { connected: false } }`, or `{ readwise: { connected: true, connectedAt, sources, highlights } }`: the two counts are null until the list has been read. Never asks Readwise |
| `PUT /api/readwise` | `{ token }` | the same, connected: the token is checked with Readwise (`GET /api/v2/auth/`) and kept only if Readwise takes it, replacing any; 400 `bad_token` unless 8 to 200 printable characters without spaces, or for any other field; 400 `readwise_refused` when Readwise refuses it |
| `DELETE /api/readwise` | | `{ readwise: { connected: false } }`: the token and the kept list are gone; fine when there was none |
| `GET /api/readwise/sources?q=` | | `{ sources: [{ id, title, author, category, highlights, url }], matched, total }`: the sources whose title and author hold every word of `q` (case and accents aside), 50 at most, in Readwise's order; all of them without `q`. Sources with no highlights are left out |
| `GET /api/readwise/highlights?source=<id>` | | `{ source, highlights: [{ id, text, note, location, locationType, url }] }`: `locationType` is Readwise's (`page`, `location`, `order`, `offset`, `time_offset`, `none`), `location` a number or null, `url` the link back to the highlight; 400 `bad_source`, 404 when the writer has no such source |

The reads also answer 409 `not_connected`, 409 `readwise_refused` (Readwise no longer takes the kept
token), 503 `readwise_busy` with `Retry-After` (Readwise answered 429), 502 `readwise_unreachable` or
`readwise_failed`, and 504 `readwise_timeout`.

What they do, and why:

- **No response ever carries the token**, not even to its owner: the page learns "connected" and
  two counts.
- **Sealed at rest** like a stored AI key, under `WRITE_ON_AI_KEYS`, bound to its owner; rotated and
  resealed with them (`rekey.js`). There is no new setting.
- **Deleted by Disconnect and with the account** (`ON DELETE CASCADE`, then overwritten by
  `secure_delete`), and **left out of the export**.
- **The list of sources is kept in memory only**, never in the database: titles of what someone
  reads are theirs. Readwise has no search by words and allows its list 20 requests a minute, so the
  list is read once (1,000 a page, 20 pages at most), kept for ten minutes for that writer alone,
  searched here, and dropped on Disconnect, on a new Connect, when the account is deleted and when
  the server stops. The database keeps two numbers beside the token (sources, highlights).
- **Readwise's 429 is honoured**: until its `Retry-After` has passed (a minute when it names none,
  an hour at most) no call is made for that writer. The server never retries by itself. A call
  waits ten seconds (the token's check) or twenty (a read), follows no redirect, and its reply may be
  8 MiB.
- **Rate-limited**: connecting and disconnecting ten a minute per client, like stored AI keys; the
  two reads sixty a minute per writer (429 with `Retry-After`). The status isn't.
- **Never logged:** `readwise connected`, `readwise disconnected`, `readwise read` (the call's name
  and Readwise's status) and `readwise failed` name the user's id, nothing more: no token, no
  search words, no title. Tests named `security: ...` in `test/readwise-routes.test.js` hold these
  rules, against a stand-in Readwise (`test/helpers/fake-readwise.js`); no test reaches readwise.io.

## PDF from LaTeX

The hosted app turns the page's LaTeX exports (the article, the Tufte handout and the Tufte book)
into a PDF ([ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md), amendment "PDF from
LaTeX"; the owner's decision of 13 December 2026). The offline page and the desktop app don't get
it. The server hands the source to a **compile worker** (`pdf-worker.js`, `lib/pdf-worker.js`) over
a Unix socket; in the deploy the worker runs in a container of its own (`deploy/compose.yaml`, the
`pdf` service) with TeX Live from Debian's packages.

| Route | Body | Answer |
|---|---|---|
| `GET /api/pdf` | | `{ available }`: whether a worker answers. The page offers "Download PDF" only when it is `true` (and the person is signed in) |
| `POST /api/pdf` | `{ tex }`: the `.tex` the page exported, as a string; or `{ zip }`: the page's LaTeX export as a zip (the `.tex` and an `images/` folder), in base64 | `200 application/pdf`, `Content-Disposition: attachment; filename="draft.pdf"`, `Cache-Control: no-store` |

- **Signed in only**, and like every change with this origin and `X-Write-On: 1`.
- **Errors**: 400 `bad_tex` (no `tex`, or only spaces, or a field but `tex` and `zip`); 400 `{ error: 'bad_zip', reason }` (the zip
  breaks a rule below; `reason` says which, and is left out only when `zip` isn't base64); 401
  `not_signed_in`; 413 `too_large` (a body over 33 MiB, or a source or zip over 24 MiB); **422 `{ error: 'latex_failed', lines: [{ line, message }] }`**: LaTeX's own
  error messages, at most ten of 200 characters, each with its line in the `.tex` (or `null` when
  the error is in a class or package), never the source around it, so the author can fix the draft;
  422 `pdf_too_large` (a file past 32 MB); 429 `too_many_requests` with `Retry-After`; 503 `busy`
  with `Retry-After: 5` (the queue is full); 503 `pdf_unavailable` (no worker, or it isn't
  answering, or TeX isn't installed); 504 `compile_timeout` (past 30 seconds).
- **Rate-limited per person**: six compiles a minute.
- **The zip** (the owner's decision "images in exports", issue #22; the page's export from
  WH14d): exactly one `.tex` at its top level (any name; it is compiled as `main.tex`) and PNG or
  JPEG images in `images/`, which `\includegraphics{images/…}` names. Nothing else: no other
  files, no subfolders of `images/`, no names starting with a dot. It is read by the worker,
  inside its walls, and refused before anything is written (`lib/zip.js`) if any name is absolute,
  has a drive, a backslash or a `.` or `..` segment (zip-slip), if it holds a link or an
  encrypted file, a name twice, more than 100 files, a file over 16 MiB or more than 64 MiB in
  all unpacked, or a file whose size or checksum doesn't match; inflating stops at the per-file
  limit, so a bomb can't grow. Only stored and deflated files are read.

**The walls** (`lib/latex-run.js`, `lib/latex.js`, `deploy/compose.yaml`). Each holds on its own:

| Wall | How |
|---|---|
| No shell | `-no-shell-escape`, and `shell_escape=f` in the environment; `MKTEX*=0`, so pdfTeX starts no font makers either |
| No file outside its folder | Each compile gets a fresh temporary folder, deleted afterwards whatever happens. `openin_any=p` and `openout_any=p` (kpathsea's paranoid mode): no absolute paths, no `..`, no dot files, for reading (`\input`, `\pdffiledump`, `\pdfximage`) and writing (`\openout`) |
| Nothing else in the container | Landlock (`lib/latex-walls.pl`, [ADR 0088](../docs/adr/0088-names-kept-containers-measured-and-a-compile-in-its-folder.md)): the kernel lets the compile open its own folder, to read and write, and the machine's programs, libraries and TeX files (`latex.TEX_READS`), to read; not the app, `/proc`, `/etc/passwd` or another compile's folder. Nothing in its folder can be run. Without Landlock (Linux before 5.13) nothing compiles: 503 `pdf_unavailable` |
| Nothing of the worker's | The compile's environment is built from nothing (`latex.texEnv`); the worker's container holds no keys, no data volume and no settings beyond the socket |
| No network | The worker's container has `network_mode: none`: only loopback. TeX has no network primitives, and with no shell nothing could open one |
| Not root | The container runs as `node`; a worker started as root (only in a test) hands each compile to `nobody` |
| Time | 30 seconds for all of a compile's passes (up to three, when LaTeX asks to rerun); then the whole process group is killed |
| Memory | 1 GiB of address space per compile (`prlimit --as`); TeX's own memory is fixed by its format; the container is capped at 1.5 GB, one CPU and 64 processes |
| Output | 32 MB per file (`prlimit --fsize`), and 256 MB for the container's whole `/tmp` |
| A zip can't reach out | Read in memory and checked whole before a byte is written; then each image is written by its checked name into the compile's own `images/` folder (`wx`: never over an existing file) |
| One at a time | One compile runs; three may wait; a fourth is told `busy` at once |
| Nothing kept or logged | The worker logs `compile` with the outcome, the time and the PDF's size; the server logs the request's path and status. Never the source, the log, the error lines or the PDF |

The tests named `security: ...` in `test/latex-run.test.js` run the real pdfTeX against
`\write18`, `\input{/etc/passwd}`, `\pdffiledump`, `\openout` to `/tmp` and to `..`, a runaway loop,
runaway recursion and a huge output, and compile a zip with a PNG and a JPEG; `test/zip.test.js`
and `test/pdf-worker.test.js` try zip-slip, links, bombs and the other archive attacks; they skip, saying why, where TeX Live isn't installed (the
other tests there use a stand-in, `test/helpers/fake-tex.js`, so every path runs everywhere).
CI's deploy smoke (`deploy/smoke.sh`) compiles a real Tufte handout and a zip with a PNG and a
JPEG through the built images, refuses a zip-slip archive, and tries `\write18`, `\input{/etc/passwd}` and `\openout` against the real container. To run the
real tests locally: `apt-get install texlive-latex-base texlive-latex-recommended
texlive-latex-extra texlive-fonts-recommended lmodern cm-super-minimal`.

## Published pages

A signed-in writer publishes a draft as a public, read-only page (issue #158, PP1 to PP5;
[ADR 0023](../docs/adr/0023-published-pages-are-sanitised-html-served-with-no-script.md),
[ADR 0024](../docs/adr/0024-published-pages-images-addresses-and-search.md),
[ADR 0025](../docs/adr/0025-a-writers-index-and-its-feed.md),
[ADR 0028](../docs/adr/0028-a-writers-typeface-for-their-pages.md)). The page
renders the article as the HTML-with-margin-notes export does and sends it; the server rebuilds it
from an allowlist of what that renderer makes (`lib/page-html.js`: no script, style, frame, form,
event handler or `javascript:` link survives; an image only as one it has just kept) and keeps it, unsealed because it is public by
the writer's own act, until they unpublish. The API needs a session and reaches only the person's
own @name and pages; changes are thirty a minute per person (429 `too_many_requests`).

| Route | Body | Gives |
|---|---|---|
| `GET /api/pages` | | `{ handle, name, index, typeface, pages, oldSlugs }` (with writers' subdomains on, `site` too, and `siteFor` before an @name is claimed: below): the @name (`null` until claimed), the name on their pages (`''` until given, ADR 0054), whether the index is on, the pages' typeface (`serif` until chosen), each page, latest first, and the addresses their pages had before, which a new page takes only by saying so ([ADR 0061](../docs/adr/0061-a-new-pages-address-shown-and-chosen-and-a-page-where-there-is-none.md)) |
| `PUT /api/pages/index` | `{ on }` | `{ index }`: the writer's index on or off, at once. 409 `no_handle`; 400 `bad_index` |
| `PUT /api/pages/typeface` | `{ typeface }` | `{ typeface }`: `serif`, `alegreya-sans` or `ibm-plex-mono`, for every page and the index at once. 409 `no_handle`; 400 `bad_typeface` |
| `PUT /api/pages/name` | `{ name }` | `{ name }` as kept: one line, trimmed, its spaces closed up, at most 60 characters, `''` to show the @name again; in every page's byline and author, the index's heading and the feed's title at once ([ADR 0054](../docs/adr/0054-pages-for-readers-and-writers.md)). 409 `no_handle`; 400 `bad_name` (not text, too long, or holding control or direction marks) |
| `PUT /api/pages/handle` | `{ handle }` | `{ handle }` as kept: trimmed, no `@`, lower case; 2 to 30 letters, digits and hyphens. Claims it, or changes it: every page moves, the old name answers 301 and stays the writer's. 400 `bad_handle`, `reserved_handle`; 409 `handle_taken` (someone's name, now or before, or a deleted writer's), `old_names_kept` (three old names already lead to their pages; one of their own may always be taken back); 429 `too_many_names` (three new ones in a week) ([ADR 0088](../docs/adr/0088-names-kept-containers-measured-and-a-compile-in-its-folder.md)) |
| `POST /api/pages` | `{ draftId, title, slug, html, images?, drawings?, hideFromSearch?, takeOldSlug? }` | 201 `{ page }` the first time, at the `slug` asked for (ADR 0061: 400 `bad_slug` if it isn't one, 409 `slug_taken` if a page of theirs has it, or had it and `takeOldSlug` isn't `true`; with it, their own old address becomes this page's and no longer sends readers to the page that moved, which stays where it is); 200 `{ page }` again (same address, whatever `slug` says, new content and images); `images` is `{ id: data URI }` for each `wo-img://id` the HTML shows; `drawings` is `{ id: { svg, dark? } }`, each a `data:image/svg+xml;base64,…`, for the images among them that are drawings ([ADR 0077](../docs/adr/0077-a-drawing-on-a-published-page-follows-the-readers-dark-mode.md)): the SVG is kept beside the PNG and the page shows it in a `<picture>`, turned on a dark page, only if it is wholly what Write_On's export of a drawing writes; one that is not is left out and the PNG stands, and `plainDrawings` in the answer says how many went so, when any did (a malformed field is 400 `bad_image`, an SVG over 2 MiB 413 `image_too_large`, and SVGs count in the page's 15 MiB). 409 `no_handle`; 400 `bad_page`, `bad_image` (not PNG, JPEG, GIF or WebP by its bytes); 413 `too_large`, `image_too_large` (over 5 MiB), `images_too_large` (over 15 MiB or 40) |
| `PUT /api/pages/page?draftId=` | `{ slug, hideFromSearch }` | `{ page }`: a new address (the old one answers 301) and whether search engines may list it. 400 `bad_slug`, `bad_page`; 404; 409 `slug_taken` (another page has it; an old address may be taken back) |
| `DELETE /api/pages/page?draftId=` | | `{ page }` with `state: 'gone'`: its title and HTML deleted, its address kept |
| `GET /@handle/slug` | | The page, with no session read or cookie set; 301 from an old address or `@name`; 410 once unpublished; 404 otherwise. Hidden: `X-Robots-Tag: noindex` and a robots meta. The 410 and the 404 (and `/@handle`'s while the index is off) are a small page of the pages' own (ADR 0061): titled, `lang`, no script, the pages' policy, `noindex`, and "More from *name*" to the writer's index only while it is on; a feed, sitemap, image or face that isn't there stays plain text |
| `GET /@handle` | | While the index is on: the writer's published pages that search engines may list, newest first, with title, date and opening line, in the pages' own no-script page; `noindex` when none may be listed; 301 from an old `@name`; 404 while off |
| `GET /@handle/feed.xml`, `/@handle/sitemap.xml` | | Its RSS 2.0 feed (the newest fifty) and sitemap, leaving out pages hidden from search engines; absolute addresses from `WRITE_ON_ORIGIN`; `default-src 'none'; sandbox`; 301 and 404 as the index |
| `GET /@/images/<sha256>.<ext>` | | An image a published page shows: its type, `nosniff`, its own policy (`default-src 'none'; sandbox`; for a drawing's `.svg`, `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox`, so opened by itself it still runs and fetches nothing), `Cross-Origin-Resource-Policy: cross-origin` (the sandboxed page's origin is opaque), `no-cache` with an ETag; 404 once no published page shows it |
| `GET /@/fonts/<name>.woff2` | | A face's file, by a fixed name from `lib/page-fonts.js` (read at start from the served page's embedded fonts): `font/woff2`, `nosniff`, `public, max-age=31536000, immutable`, `default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: cross-origin` and `Access-Control-Allow-Origin: *` (fonts are fetched with CORS, and the sandboxed page's origin is opaque); 404 for any other name |

A page is `{ draftId, slug, path, title, state, hideFromSearch, publishedAt, updatedAt }`. One page per
draft: a draft's first publish takes the `slug` it asks for, or is refused if a page of the writer's has
it, or had it unless the publish says `takeOldSlug` (the app suggests a free one, shows it before publishing, and asks before taking an old one, ADR 0061), and every later publish keeps it until the writer changes it. The public page has its own Content-Security-Policy, `default-src 'none'`,
its one inline stylesheet allowed by hash (one per typeface), `sandbox`, no script; its head says what a link preview
needs (description, author, canonical, `og:` and `twitter:` tags, `og:image` from its first image, the feed's link while
the index is on; ADR 0054); it follows the reader's light or
dark setting, with a three-way switch that needs no script. `@handle` alone is 404 until the writer
turns their index on. Handles, pages, their images, old addresses and old @names are deleted with the account; each @name it had is kept in
`reserved_handles`, the name alone, so that no one can claim it again (ADR 0088). Tests named `security: ...` in
`test/page-html.test.js` and `test/pages-routes.test.js` hold the allowlist, the policy and that no
one publishes, lists or unpublishes as another.

## Writers' subdomains

With `WRITE_ON_PAGES_DOMAIN` set (issue #175; [ADR 0029](../docs/adr/0029-writers-subdomains.md)),
`jane.<domain>` is @jane's site: `/` her index (404 while off), `/feed.xml`, `/sitemap.xml`, `/<slug>` a
page, and `/@/images/…` and `/@/fonts/…` (only her own images), each under the same headers as on
the main host. Nothing else answers there: no app, API or sign-in (404, whatever the method). An old
@name's host answers 301 to the current one's, same path; an unknown, reserved or unused name 404s.
On the main host, `/@name/…` answers 301 (`no-cache`) to the writer's subdomain, in one step from an
old name or address; images and faces stay there too. A writer has a subdomain while they have any
page (published or gone) or the index on, and their @name can be one (a host name label, not
reserved: an older @name that isn't keeps its `/@name/…` addresses). `GET /api/pages` adds `site`
and each page's `address`, and `PUT /api/pages/handle` adds `site`; before an @name is claimed `site`
is `null` and `siteFor` (`{ before, after }`) says how one is written around a name. Redirects and routers are made
from the stored @name and the configured domain, never from a request's `Host`.

Traefik reads which hosts to route from `GET /traefik` on `WRITE_ON_PROVIDER_PORT` (its HTTP
provider), a port no public router reaches: per-host, a router for each name in use, old names
included, each with its own certificate; wildcard, one `HostRegexp` router with `*.<domain>`.
Both at priority 1, so any other router of Traefik's for a host wins. Deploying it, and turning it on on the KVM4:
[`deploy/RUNBOOK.md`](../deploy/RUNBOOK.md), step 14.

## Encryption at rest

Each version's title and text, and each person's shelves, are sealed with AES-256-GCM (`lib/encryption.js`) under a key from
`WRITE_ON_DRAFT_KEYS`, never from the database. Each row records the scheme (`aes-256-gcm`) and
the key id; the sealed bytes are the 12-byte IV, the 16-byte tag and the ciphertext. The owner,
draft and version ids are bound in as associated data, so a ciphertext copied into another row
won't open.

Make a key, and keep a copy off the server, in a password manager ([`deploy/RUNBOOK.md`](../deploy/RUNBOOK.md), step 6): losing every copy of
a key loses the drafts sealed with it.

```bash
echo "WRITE_ON_DRAFT_KEYS=k$(date +%Y%m):$(openssl rand -base64 32)"
```

Run locally without the setting, the server makes a key once in `<data dir>/local-draft-keys`
(mode 600) and says so in its `listening` log line; production refuses to start without it.

## Backups

`backup.js` makes a consistent copy of the database with SQLite's `VACUUM INTO` (safe while the
server runs; the write-ahead log is included), checks it, seals it a megabyte at a time with
AES-256-GCM under `WRITE_ON_BACKUP_KEYS` (`lib/backup.js` describes the format; backups made before
it still open), reads it back whole, and only then names it `write_on-<UTC time>.wob` (mode 600) and
keeps the newest `WRITE_ON_BACKUP_KEEP`. `GET /api/health/backup` answers 200 while the newest is less
than 26 hours old, else 503. The plain copy exists only in the data directory, only
until it is sealed. Draft text inside was already sealed under the drafts keys, so opening a
backup's drafts needs both: the backup key, and the drafts keys in use when it was made.

`restore.js <file>` opens a backup, checks it is a sound database no newer than this server's
migrations, and moves it into place. It refuses to overwrite a database unless given
`--replace`, and then keeps the old one as `write_on.sqlite.replaced-<time>`. Stop the server
first. `restore.js <file> --check` only opens the backup and checks it the same way, replacing
nothing (its plain copy lives in the data directory until checked), so it may run while
the server runs: `deploy/deploy.sh` (`upgrade` and `backup`) checks each backup it makes so.
Deploying, the nightly schedule and off-site copies are in
[`deploy/RUNBOOK.md`](../deploy/RUNBOOK.md).

### Rotating the drafts key

1. Make a new key and put it **first**, keeping the old one after it:
   `WRITE_ON_DRAFT_KEYS=k202701:<new>,k202612:<old>`. Restart the server. New versions are sealed
   under the new key; old ones still open under theirs, by the key id on each row.
2. Reseal the old rows: `node server/rekey.js` with the same settings. It works in batches of 500,
   each its own transaction, so it can be stopped and run again; it prints how many versions,
   pictures, sets of shelves, sets of goals and writing logs it resealed.
3. Once it reports none left under an older key, drop the old key from the setting and restart.
   Keep the old key with the backups made before the rotation, which still need it.

`WRITE_ON_AI_KEYS` rotates the same way: new key first, restart, `node server/rekey.js` (it
reseals the stored AI keys and the Readwise tokens after the drafts, and says how many), then drop the old key.

A row whose key is missing can't be opened: the request fails with 500 and the log names the key
id it needs (never a key).

## Layout

| Path | Holds |
|---|---|
| `main.js` | Starts the server from the environment; stops cleanly on SIGTERM and SIGINT: requests under way get five seconds to finish, then every connection is closed |
| `lib/config.js` | The settings, checked |
| `lib/app.js` | The request handler: the routes and prefix routes, the error responses, the request log |
| `lib/headers.js` | The security headers on every response |
| `lib/log.js` | JSON logging with secrets redacted |
| `lib/http.js` | Errors with an HTTP status, the JSON body reader (64 KiB), the client's address |
| `lib/db.js` | The SQLite database (`node:sqlite`) and its migrations (`PRAGMA user_version`): users, identities, passkeys, recovery codes, invitations, sessions; drafts, versions and history settings; stored AI keys; Readwise tokens |
| `lib/tokens.js` | Random tokens, recovery codes, and their hashes |
| `lib/sessions.js` | The session cookie |
| `lib/rate-limit.js` | Per-client rate limits |
| `lib/accounts.js` | Invitations, registration, sign-in, recovery, adding a passkey |
| `lib/auth-routes.js` | The sign-in API |
| `lib/providers.js`, `lib/provider-passkey.js`, `lib/provider-oidc.js` | The provider seam, passkeys (SimpleWebAuthn), the OIDC stub |
| `lib/encryption.js` | The drafts and AI keys keys, sealing and opening text (AES-256-GCM) |
| `lib/drafts-db.js`, `lib/drafts.js`, `lib/drafts-routes.js` | The drafts' queries (each by user id), drafts and history, the drafts API |
| `lib/pictures.js`, `pictures.js` | A draft's pictures, stored once and sealed; the program that packs what was stored before, or undoes it |
| `lib/health-routes.js` | `/api/health/backup`, for a monitor |
| `lib/account.js`, `lib/account-routes.js` | Account settings, export and deletion; listing and revoking invitations; their API |
| `lib/ai-keys.js`, `lib/ai-keys-routes.js` | Stored AI keys, sealed under their own key; their API |
| `lib/ai-relay.js`, `lib/ai-relay-routes.js` | The AI relay: a person's call to their provider's fixed host with their stored key; its API |
| `lib/readwise.js`, `lib/readwise-routes.js` | Readwise: a writer's token, sealed; the reads of their library from readwise.io with it, the list kept in memory and searched; its API |
| `lib/pdf-routes.js` | `/api/pdf`: a signed-in person's LaTeX to the compile worker and the PDF back |
| `pdf-worker.js`, `lib/pdf-worker.js` | The compile worker: HTTP on a Unix socket, one compile at a time |
| `lib/latex-run.js`, `lib/latex.js`, `lib/latex-walls.pl` | One compile inside its walls; the job's checks, the walls' settings, the error lines, the queue |
| `lib/pages.js`, `lib/pages-routes.js`, `lib/page-html.js`, `lib/page-shell.js`, `lib/page-images.js`, `lib/page-drawings.js`, `lib/page-index.js`, `lib/page-fonts.js` | Published pages: @names, pages, their images and old addresses; their API and the public `/@name/slug`, `/@name`, `/@/images/` and `/@/fonts/`; the allowlist and the page around it (`page-shell.js`: the page's shell, stylesheet and typefaces' rules, which stands alone because the app's build copies it into `write_on.html` for the preview before publishing, ADR 0054: change how a page looks there, then run `npm run build:html` at the repository's root); images checked by their bytes; the index, its feed and sitemap; the typefaces and their files |
| `lib/zip.js` | Reads a zip in memory, refusing zip-slip, links, bombs and the rest before anything is written |
| `invite.js` | Makes an invitation from the command line |
| `rekey.js` | Reseals every version and picture, and every stored AI key, under the current key, after a rotation |
| `backup.js`, `restore.js`, `lib/backup.js` | Encrypted backups of the database, and restoring one |
| `test/` | Its tests (`node:test`); `architecture.test.js` keeps the server standalone |

Every module is on `tools/gated-js.txt` (`docs/QUALITY.md`).
