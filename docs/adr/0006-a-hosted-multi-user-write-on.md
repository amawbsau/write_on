# A hosted, multi-user Write_On: its own server, passkeys, drafts encrypted at rest, every save kept

**Status: accepted, 12 December 2026.** The owner's decisions are recorded in issue #23 ("Web app", "Owner decisions": sign-in, the standalone page stays whole, and the rest); this ADR records them, with the options considered and the choices Claude made inside them. Slice W1 (this ADR and the server's skeleton) brings it.

**Amended 13 December 2026 (hosting, decided by the owner on 12 December; issue #23, "Owner decisions", "Hosting"; slice W7b):** no new server. Write_On runs on **MUAM's KVM4** (Hostinger, 4 vCPUs, 16 GB) as a Compose project of its own (`write_on`, in `/opt/write_on`), behind the KVM4's **existing Traefik** (its docker provider and Let's Encrypt), not its own Caddy: `deploy/compose.traefik.yml` turns Caddy off and labels the server for Traefik, and nothing is published on the host. It shares no container, volume, network or data with MUAM, and never runs on muam-build (CI runs pull requests' code there) or the KVM2 (the watcher). Off-site backups go to a sub-account of MUAM's existing Hetzner Storage Box, with Write_On's own key. Caddy stays the default in `deploy/compose.yaml` for a server of its own, so Write_On can still move to one. This replaces "One small VPS of its own" in decision 1, and the server's line in "Cost to run" (it costs nothing new; the domain is the only new cost). The text below is left as it was decided on 12 December.

**Amended 13 December 2026 (a draft's own data, decided by the owner; issue #23, "Owner decisions", "a draft's own data syncs with it"; slice W4s):** a draft's data, the page's `doc.meta` (brief, clear-writing switch, backed claims, images, later paragraph notes and takes), is part of each version, like its text: sealed at rest with the title and text, saved with every version, returned by read, version read and the export, and `{}` when absent so older pages and stored versions work unchanged. Limits: text 8 MiB as before, `meta` 24 MiB as JSON because images live in it as data URLs, and a body of 33 MiB so both fit (`server/README.md`, "Drafts and history"). Decision 5's "drafts' text, every version's text" includes their meta.

**Amended 13 December 2026 (PDF from LaTeX, decided by the owner; issue #23, "Owner decisions", "PDF from LaTeX on the hosted app"; slice W9s):** the hosted app turns the page's LaTeX exports (the article, the Tufte handout and the Tufte book) into a PDF on its server; the offline page and the desktop app don't get it and show no PDF option. **What is sent:** a signed-in person's `.tex`, as the page exported it, to `POST /api/pdf`, or (the owner's decision "images in exports", issue #22) the page's LaTeX export as a zip: the `.tex` and its PNG and JPEG images in `images/`; the PDF comes back. The zip is read in the worker, inside its walls, and refused before anything is written if it breaks any rule (`server/lib/zip.js`: no absolute or `..` names, no links, no encrypted files, at most 100 files, 16 MiB each and 64 MiB in all, sizes and checksums checked, nothing but the one `.tex` and images). Nothing of either is kept or logged, and nothing leaves the machine. **Where it runs:** not in the server's container but in a **compile worker** of its own (`server/pdf-worker.js`, the `pdf` service in `deploy/compose.yaml`), which the server reaches through a Unix socket on a shared volume. The worker's container has **no network** (`network_mode: none`; inside the server's container `unshare -n` isn't possible, since Docker's default seccomp profile refuses new namespaces without `CAP_SYS_ADMIN`), no data volume and no keys, runs as `node`, read-only, with no capabilities and capped at 1.5 GB, one CPU and 64 processes, so a compile can't crowd out the server or MUAM's services on the shared KVM4. **The walls of each compile** (`server/lib/latex-run.js`): a fresh temporary folder deleted afterwards; `-no-shell-escape` and `shell_escape=f`; kpathsea's paranoid `openin_any=p` and `openout_any=p` (nothing read or written outside the folder and the TeX tree); no font makers (`MKTEX*=0`); an environment built from nothing; never root; 30 seconds for all its passes, then its process group is killed; 1 GiB of memory and 32 MB per file (`prlimit`); one compile at a time with three waiting, then `busy`; six compiles a minute per person. LaTeX's error messages and their line numbers go back to the page, never the source lines pdfTeX quotes after them. `security:` tests run the real pdfTeX against `\write18`, `\input{/etc/passwd}`, `\pdffiledump`, `\openout` outside the folder, a runaway loop and a huge output, and CI's deploy smoke compiles a real Tufte handout through the built image and tries the same attacks there (`server/README.md`, "PDF from LaTeX"). **The image's size:** TeX Live from Debian bookworm's packages (`texlive-latex-base`, `-latex-recommended`, `-latex-extra` for the Tufte classes, `-fonts-recommended`, and `lmodern` and `cm-super-minimal` so every font is an outline and nothing is made at compile time), in a `pdf` image of its own built from the same Dockerfile, which the server's image doesn't carry: as measured by CI's deploy smoke, the `pdf` container holds 834 MB of files against the server's 241 MB, so TeX Live and what it needs (Perl, Python, fonts, formats) add about 590 MB on disk (apt counts 516 MB of packages), and 233 MB to download (315 MB compressed against 82 MB). The owner approved about 500 MB; this is somewhat more, and files could be trimmed from the image later if it matters. `latexmk` isn't installed: the worker runs pdfTeX itself, up to three passes when LaTeX asks to rerun, so no Perl and nothing else sits between the worker and pdfTeX. The page's side ("Download PDF" beside the LaTeX exports, only when signed in on the hosted app and `GET /api/pdf` says `available`) is a page slice after W4.

**Amended 13 December 2026 (the page signed in; slice W4a):** the page's own sign-in is in, as decision 3 describes: `src/account.js` (a gated logic module; fetch and the browser's passkeys are passed in) and an account dialog wired in `src/app.js`. Only a page served over `http(s)` asks `GET /api/health`, and only when it answers as Write_On's (`{ status: 'ok' }`) does the account button show; opened as a file, or as the iPad's or the desktop app's build, nothing is fetched and nothing shows. Then `GET /api/session`, a route W4a adds beside `/api/me`, says who is signed in with a 200 either way, so a signed-out visit logs no error in the console. An invitation link (`#invite=<token>`) opens registration and the token is cleared from the address bar; the ten recovery codes are shown once, can be copied, and are never stored (copying them leaves them only in the system clipboard; the page's own copy is cleared when the person says they've kept them). Sign-in with a passkey or a recovery code, sign-out, and for admins making, copying, listing and revoking invitations. WebAuthn's JSON forms use the browser's `parse*FromJSON` and `toJSON` where it has them and base64url by hand where it doesn't, so no library ships. Syncing drafts and their meta is W4b.

**Amended 13 December 2026 (the page syncs; slice W4b):** signed in on the hosted app, the page syncs every draft and its `doc.meta` with the drafts API, as decision 3 and the owner's decision of 13 December ("a draft's own data syncs with it") describe: `src/sync.js` (a gated logic module; the API client is passed in) and a block in `src/app.js`. The page's own storage stays the first copy, so the hosted page works offline and nothing waits on the server. What is sent is the draft's title, its working Markdown without image payloads (`Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true })`) and its `meta` with the images in it, **less `historySnapshots` and `sessionStats`**, which are this device's Time-Lapse and session counts and stay on it (the server keeps its own history, W5). A pass runs at sign-in, three seconds after a save, every minute while the page is visible, and when the page regains focus or comes back online: it sends the deletions made here, then each draft that changed since it was last sent or fetched (a save names the version it was based on), fetches the drafts changed or made on other devices, and skips a Welcome draft no one has touched. A draft changed both here and elsewhere is **kept twice**: this device's version stays as it is and is sent as a new draft, and the server's comes in beside it as a draft of its own; an edit made while a pass is out is never overwritten. A draft deleted here is deleted on the server (with its history, as deleting it here always removed it), at once or at the next pass; a draft another device deleted is kept here and sent again as a new draft. The page keeps, per person, a book under the storage key `writeon_sync_v1`: its draft ids mapped to the server's `{ id, head }` and a short fingerprint of what was last sent or fetched, and the server ids still to delete; nothing secret. Words that arrive from another device don't count as today's words here. A 401 from any call signs the page out and leaves everything on this device. Opened as a file, nothing of this runs and nothing is fetched (`tests/server.journey.test.js`). The server is unchanged.

**Amended 13 December 2026 (history in the page; slice W5):** signed in on the hosted app, Time-Lapse offers **Versions on the server** beside its own controls, which stay as they are: `src/history.js` (a gated logic module; the API client is passed in) and a block in `src/app.js` beside the sync's. A dialog lists the open draft's versions newest first, labelled by day, time and length, the newest marked current; the draft is synced first, so its latest edit is among them, and a draft the server doesn't have yet says so. Any version can be read (its working Markdown), compared line by line with the draft now (a small diff of lines in `src/history.js`, since no diff was in the page yet), copied, or **restored as a new version**: its text and meta become the draft here (this device's Time-Lapse and session counts kept, and the text from before kept as a Time-Lapse snapshot) and the sync saves it on the current head, so every version before it stays and a save from another device in between is kept as a second draft, as any conflict is. A version, or every version of the draft but the current one, is deleted, and the retention setting (`PUT /api/settings/history`) set, each only after a confirmation in the dialog; keeping everything again needs none. A 401 signs the page out as the sync does. Opened as a file, or signed out, none of it shows and nothing is fetched. The API client gained `put`. The server is unchanged.

**Amended 13 December 2026 (stored AI keys in the page; slice W6):** signed in on the hosted app, Settings, AI shows under the API key whether the chosen provider's key (Anthropic, Gemini or OpenAI) is kept on the server, and offers **Keep key on server** (the key typed in the box, sent once with `PUT /api/ai-keys`) and **Delete key on server**: `src/ai-keys.js` (a gated logic module; the API client is passed in) and a block in `src/app.js` beside the history's. **While a key is kept for the chosen provider, every AI call the page makes** (suggestions, Test Connection, Load Models, the Lab's trims and the Editorial Desk) **goes through `POST /api/ai/relay`**: the page builds the provider call exactly as before (`src/core.js`), and a transport turns it into `{ provider, call, model, body }` (Gemini's model from its path; a model list is `models` with no body) and hands back the relay's `{ ok, status, text }`, so the page's parsing and its model recovery are unchanged; the page carries a fixed stand-in in place of the key, which is never sent. No response carries the key and the page never stores it. Without a kept key, a key typed in the session is used as before. The relay's own errors are shown in words, and a 401 signs the page out as the sync does. **The hosted page doesn't offer Ollama** (the owner's decision of 13 December 2026: the relay can't reach the writer's machine, and `connect-src 'self'` refuses a direct call), signed in or not; a provider of Ollama kept from before becomes Offline there. Opened as a file, as the desktop app or the iPad's build, Settings, AI is exactly as it was, Ollama included, and keys stay session-only. The server is unchanged.

**Amended 13 December 2026 (account settings in the page; slice W8p):** signed in on the hosted app, the account dialog's **Account settings** use W8's API: the person's passkeys, listed by number and the days they were made and last used (never their ids), each removable after a confirmation row except the only one (the server's 409 `last_passkey` is said in words too); **new recovery codes** after a confirmation, shown once in the same view registration uses and never stored; **export all drafts**, a plain link to `GET /api/account/export`; **sign out everywhere**, which signs this page out as a sign-out does; and **delete the account**, whose confirmation enables its button only once the account's name is typed, says that backups keep the account for a while (two weeks on the server, off-site until the owner deletes them) and that drafts on this device stay (they do: nothing local is cleared). A 401 from any of these signs the page out. Admins keep the invitations where they were. The logic is in `src/account.js`; opened as a file, or signed out, none of it shows and nothing is fetched.

**Amended 14 December 2026 (the author's shelves, decided by the owner; issue #42, "Owner decisions", "the shelves sync with an account"; slice CM12):** signed in, the page also syncs the proof shelf, customer words and swipe file, and nothing else of its settings, as one record per person sealed under the drafts keys (`GET` and `PUT /api/shelves`, migration 4), in the export and deleted with the account. [ADR 0014](0014-the-shelves-sync-with-an-account.md) records how.

**Amended 14 December 2026 (the AI choice follows the account, decided by the owner; issue #23, "Owner decisions", 14 December; slice W11):** signed in, the provider and model chosen in Settings, AI are kept with the account (`GET` and `PUT /api/settings/ai`, migration 5, not sealed since they aren't secret), in the export and deleted with the account, and every signed-in device follows them, so a key kept on the server (decision 7) is used on each without choosing the provider again. Keys don't move: a kept key stays on the server, a typed key stays session-only, and these routes refuse any field but the provider and model. [ADR 0016](0016-the-ai-choice-follows-the-account.md) records how.

**Amended 14 December 2026 (Goals & habits follow the account, decided by the owner; issue #23, "Owner decisions", 14 December, "goals and the writing log follow the account"; slice W12a):** signed in, Settings › Goals & habits (the daily goal, goal bar, confetti, chain calendar and its options, sprints, nudge, milestones, weekly recap, where you left off, the starter) is kept with the account (`GET` and `PUT /api/settings/goals`, migration 6), sealed under the drafts keys like the shelves, in the export and deleted with the account, and every signed-in device follows it, the last change winning. Only those fields are accepted; look and feel and the other settings stay on each device. The writing log added up across devices follows in W12b. [ADR 0017](0017-goals-follow-the-account.md) records how.

Write_On is an offline page, a desktop app and iPad builds; nothing it does today touches a server, and the built page loads nothing from the network (`CLAUDE.md`, "Boundaries"). The owner wants a hosted Write_On as well: a few people, invited, sign in with a passkey on the app's own domain and write in the browser, with every draft's history kept and their writing encrypted. It is independent of MUAM, so it can be split off on its own. The offline page, the desktop app and the iPad builds carry on exactly as they are.

## Decisions

### 1. What runs where

- **One small VPS of its own** (no shared hosting with MUAM): Docker Compose runs **Caddy** (HTTPS with Let's Encrypt, HTTP/2, compression) in front of **the Node server**, which keeps its data in **one SQLite file** on a volume. Nightly backups of that file, encrypted under a backup key of their own (never a drafts key), go off the machine to a storage box or an S3-compatible bucket, the owner's choice (W7, `deploy/RUNBOOK.md`).
- **The domain is `keepwriti.ng`**, which the owner registers (at Dynadot). It is configuration, never code: one setting, `WRITE_ON_ORIGIN`, names the origin that passkeys and cookies are bound to. The server refuses plain `http` for anything but `localhost`, and refuses to start in production without the setting (`server/lib/config.js`).
- **Nothing is deployed until the owner has the domain and the server.** Until then everything runs and is proved locally and in CI; W7 writes the runbook (buy the domain, point DNS, create the VPS, invite the first admin).

### 2. The server: `server/`, plain JavaScript on Node, no framework

- **`server/` has its own `package.json` and lockfile.** Its dependencies are its own, so the page and the Electron app ship nothing new. It is plain CommonJS JavaScript, like the rest of the repository, linted by the same ESLint config and tested with `node:test`.
- **Node's own `http` module**, no web framework: a handful of routes doesn't need one, and each dependency is something to vet, pin and audit. A route table (`server/lib/app.js`) keeps every function small enough for the gates.
- **Node 22** (`engines: >=22.13`, the version in `.node-version`, where `node:sqlite` needs no flag). The server moves to the next LTS with the rest of the repository, not on its own. The Docker image (W7) uses the same major version.
- **Settings come from the environment, checked together at start**: `PORT`, `HOST`, `WRITE_ON_ORIGIN`, `WRITE_ON_PAGE`, `NODE_ENV`; later the data directory and the encryption keys (`server/README.md` lists them).
- **Logs are one JSON line per event on stdout**, and never carry a secret: any field named like a key, token, secret, password, cookie, authorisation, credential or session is redacted wherever it sits, an error logs only its name and message, and requests are logged by path, never with their query string (`server/lib/log.js`).

### 3. The standalone page stays whole; what the hosted page fetches

- **The owner's rule: `write_on.html` keeps working on its own, offline, with everything except what needs a server**: writing, alternatives, the Lab and every rule-based writing check, exports (Markdown, Word, LaTeX), Ghost publishing, and history on one device. The server only adds sign-in, sync across devices, history kept on the server, stored keys and, later, sharing. The Windows and iPad builds come from the same page, so they stay offline-capable too. `tests/server.journey.test.js` holds it: opened as a file, with no server, the page boots, keeps a draft across a reload and requests nothing beyond itself; every hosted-app slice keeps that test passing.
- **The server serves the committed `write_on.html`**: there is no second build. It reads the file once at start (`WRITE_ON_PAGE`, by default the repository's copy; the Docker image copies it in), serves it at `/` with an ETag and `Cache-Control: no-cache`, and answers `/api/health`. Anything else is a 404.
- **The page talks only to its own origin.** Every response carries a Content-Security-Policy with `connect-src 'self'`, `default-src 'self'`, `object-src 'none'`, `base-uri 'none'` and `frame-ancestors 'none'`, plus `nosniff`, `no-referrer`, a closed `Permissions-Policy` and, over HTTPS, HSTS (`server/lib/headers.js`). Scripts and styles may be inline (`'unsafe-inline'`), because the page is one built file and its template has inline event handlers; moving those handlers to listeners would let the policy use hashes instead, which a later slice may do.
- **One build, behaviour chosen at run time.** From W4 the page offers sign-in and sync only when it is served from an `http(s)` origin whose `/api/health` answers as Write_On's; opened as a file, or from the iPad and desktop builds, it does exactly what it does today and fetches nothing (the journey above, and W4's own tests). The page's own storage stays the first copy, so the hosted page keeps working offline.
- **The page uses WebAuthn directly** (`navigator.credentials`, with base64url helpers in a logic module), not a browser library, so the page ships no new dependency.
- **AI and publishing calls from the hosted page go through the server** (W6), since the page may reach only its own origin. The offline page and the desktop app keep calling providers directly, as today.

### 4. Sign-in, as the owner decided

Sign-in is built into the server. **Passkeys first, with recovery codes; sign-up by invitation only**, invitations made by an admin account (the owner). The identity provider sits behind one seam, so Authentik can come in later through OpenID Connect:

- `users` are keyed by the app's own id (random, never a provider's subject or an email address);
- `identities` maps (provider, subject) to a user, unique per pair, so an OIDC identity can later be linked to an existing account;
- the app issues its **own sessions** whichever provider signed the user in: a random 256-bit id, stored only as a hash, in a `__Host-` cookie that is `Secure`, `HttpOnly` and `SameSite=Lax`; requests that change anything must also carry the right `Origin` and a custom header (CSRF);
- providers implement one interface (begin, finish, giving a provider name and subject), chosen by configuration: `passkey` now, `oidc` later;
- authorisation and data never depend on the provider: every query is by the app's user id.

Recovery codes are shown once and stored hashed. Sign-in attempts are rate-limited. W2 builds all of this.

### 5. Encryption: in transit and at rest on the server

- **HTTPS in transit** (Caddy), **and at rest on the server**: drafts' text, every version's text and stored AI keys are encrypted in the database with AES-256-GCM (`node:crypto`), under keys kept outside the database (in the environment, from a file the runbook says how to create and back up). Each ciphertext carries a key id and a scheme name, so keys can be rotated and old rows re-encrypted (W3 documents rotation: `server/README.md`, "Rotating the drafts key"; the setting is `WRITE_ON_DRAFT_KEYS`). AI keys use a different key from drafts. **Backups are encrypted** too (W7).
- **The server can read drafts**, so history, recovery, comparison and export are simple, and a lost passkey loses nothing that a recovery code or the admin can't restore.
- **Encryption on the device stays possible later**: the scheme name on each ciphertext leaves room for rows the server can't decrypt, encrypted in the browser.

### 6. History

**Every save is a version. Everything is kept by default.** A person may set a shorter retention in their settings, and may delete a version or a whole draft's history; deleting a draft deletes its versions. They can wind back to any version (a restore is a new version, so nothing is lost by restoring) or copy text from it. The page shows versions in Time-Lapse, the same rule as the offline page's session snapshots (W5). Saves carry the version they were based on, so a save from a stale copy is detected and kept as a second draft or a take, never lost (W3, W4).

### 7. Stored AI keys, for the hosted app only

Signed-in users **may** save their AI provider keys on the server: encrypted under their own key (5), tied to their account, deletable, never logged and never in fixtures. The owner allows a stored key to go to its user's own signed-in session; the design doesn't need to, because the hosted page's AI calls go through the server (3), so W6 keeps keys on the server unless that proves impractical. This changes the project's rule that credentials are session-only **for the hosted app only**; the offline page and the desktop app keep keys session-only. `CLAUDE.md`'s Boundaries say so; W6 builds it.

As built (slice W6s, 13 December 2026): one key per person and provider (`anthropic`, `gemini`, `openai`), sealed with AES-256-GCM under `WRITE_ON_AI_KEYS`, a setting of its own that the server requires in production and refuses if it shares a key with `WRITE_ON_DRAFT_KEYS` (backups refuse to share one with either); bound to the owner and provider; listed by provider and time only, so no response carries a key, not even to its owner; saving and deleting rate-limited like sign-in; deleted with the account and left out of the export; resealed by `rekey.js` after a rotation (`server/README.md`, "Stored AI keys"). The relay that uses them (W6r) comes next.

As built (slice W6r, 13 December 2026): **the AI relay**, `POST /api/ai/relay { provider, call, model?, body? }`, makes a signed-in person's call with their stored key, which never leaves the server, and answers with the provider's own status and reply text. Only the providers whose keys the server stores (`anthropic`, `gemini`, `openai`), only to each one's fixed HTTPS host and paths (`server/lib/ai-relay.js`): the request names a provider and a call (`generate` or `models`) and, for Gemini, a model checked against a strict pattern, never a host, a path or a header; redirects are refused, and Gemini's key goes in a header, not the URL. Limits: a 2 MiB request body, a 2 MiB reply, a minute for the whole reply, thirty calls a minute per person. Only the user's id, the provider, the call and the outcome are logged. **Ollama is not relayed:** it runs on the writer's own machine at a URL they give, so the server neither can nor should reach it. What the hosted page does about Ollama (`connect-src 'self'` refuses a direct call) is for W6's page slice, and nothing the page offers is removed without the owner's yes. The page's side (calling the relay when signed in on the hosted app) is W6's page slice.

### 8. Independence from MUAM

No shared code, accounts, servers or domain. `server/` requires only Node's built-ins, its own files and the dependencies in its own `package.json`, and nothing in `src/`, `electron/` or `scripts/` requires `server/` (`server/test/architecture.test.js`). The server's only link to the rest of the repository is the built page it serves, named by a setting, so `git subtree split --prefix server` could move it to a repository of its own.

### 9. The gates hold the server as they hold the page

- Every server module starts on `tools/gated-js.txt`: complexity ≤ 10 and CRAP ≤ 15 per function, ≥ 90 % line and branch coverage per module.
- `server` and `server/lib` are in the baseline's scope (`tools/quality-baseline.mjs`), so a new server module that isn't on the gated list fails the checks.
- The server's tests (`server/test/`) are on the unit list (`scripts/test-lists.js`), so they run under coverage in `npm run check`, in the proof and in CI. `server/main.js` is measured too: its test runs it as a program, in a child process, and c8 follows it.
- `tests/server.journey.test.js` opens the page in Chromium twice, from the server and as a file with no server: each time it boots, keeps a draft across a reload, and makes no request beyond its own origin (or file) and no Content-Security-Policy violation.
- CI installs the server's dependencies from its lockfile and runs `npm audit` on them.

## Dependencies

| What | Version | Licence | For | When |
|---|---|---|---|---|
| Node.js (`http`, `crypto`, `node:test`, `node:sqlite`) | 22 LTS (≥ 22.13) | MIT | the server, its tests, the database | W1 (no npm dependency at all) |
| `@simplewebauthn/server` | 14.2.0, pinned exactly in `server/package.json` and `server/package-lock.json` | MIT; its dependencies (as installed in W2) MIT (`@peculiar/*`, `@hexagon/base64`, `@levischuck/tiny-cbor`, `pvtsutils`, `pvutils`, `tsyringe`), Apache-2.0 (`reflect-metadata`), BSD-3-Clause (`asn1js`) and 0BSD (`tslib`) | passkey registration and sign-in | W2 |
| `better-sqlite3` | 13.x | MIT | only if `node:sqlite` falls short in W3 (it is still marked experimental in Node 22) | W3, if needed |
| `openid-client` | 6.x | MIT | the OIDC provider for Authentik | later, when Authentik comes in; named here, not added |
| Caddy | 2.x, the official image (W7 pins `caddy:2.11.9-alpine` by digest in `deploy/compose.yaml`) | Apache-2.0 | HTTPS in front of the server | W7 (deploy only) |
| TeX Live (`texlive-latex-base`, `-latex-recommended`, `-latex-extra`, `-fonts-recommended`, `lmodern`, `cm-super-minimal`) | Debian bookworm's, with the `node` image's base | LPPL, GPL, SIL OFL and other free licences (Debian main) | PDF from LaTeX, in the `pdf` image only | W9s (deploy only) |
| `node` Docker image | 22-slim (W7 pins `node:22.24.0-bookworm-slim` by digest in `deploy/Dockerfile`) | MIT (Node), Debian's packages | the server's container | W7 (deploy only) |

Anything not on this list is avoided rather than added. The page and the Electron app ship nothing new.

## Considered options

**Where it runs.**
- *Its own small VPS* (chosen by the owner): cheapest for a few users, fully separate from MUAM, and the server holds the database file itself.
- *A platform (Fly.io, Render, Railway)*: less to look after, but costs more once a volume and backups are added, and ties deploys to a vendor.
- *Serverless and a hosted database (Cloudflare Workers and D1, Supabase)*: free at this size, but the code would be shaped by the platform, and the server's data and keys would sit with a third party.
- *On MUAM's server*: refused by the owner's requirement that the two stay independent.

**The database.**
- *SQLite in a file* (chosen): one file to back up and restore, no second service, plenty for a few users; `node:sqlite` needs no native build.
- *PostgreSQL*: a second service to run, secure and back up, for no gain at this size.
- *Files per draft*: simple to start, but versions, users, sessions and invitations want transactions and indexes.

**The server's language and shape.**
- *Plain JavaScript on Node's `http`* (chosen): the repository's language, its lint and its gates apply unchanged, and the logic modules' style (small pure functions, tested in Node) carries over.
- *Express or Fastify*: convenient routing and middleware, at the price of a dependency tree to audit; a few routes don't need it.
- *TypeScript*: the rest of the repository is plain JavaScript (ADR 0001 deferred TypeScript); one language keeps the gates' tools the same.
- *Go or Rust*: a single binary, but a second toolchain, other gates, and no sharing of the page's logic modules if that is ever wanted.

**Where the server's code lives.**
- *`server/` in this repository, with its own `package.json`* (chosen): one pull request can change the page and the server together (W4), and the architecture test keeps it separable.
- *A separate repository from the start*: cleaner split, but the page's sync (W4) and the server's API would change in two places at once.
- *In the root `package.json`*: the Electron app's packaging would have to keep the server's dependencies out by hand.

**Serving the page.**
- *The committed `write_on.html`, read at start* (chosen): what is tested is what is served; no second build to drift.
- *A separate hosted build of `src/`*: two builds of one page, and a way for the offline page to differ unnoticed.
- *Splitting the page into cached files*: faster repeat loads, but a different build from the offline page; the ETag already avoids re-sending an unchanged page.

**Sign-in.** Decided by the owner (4). *Passwords*: rejected for passkeys. *Authentik from the start*: a second service to run for a few users; the seam lets it come later. *Email magic links*: would need a mail service and makes the inbox the key.

**Encryption.**
- *At rest on the server* (chosen by the owner): history, recovery and comparison stay simple; the server, and so whoever controls it, can read drafts.
- *On the device, end to end*: the server could never read drafts, but a lost set of passkeys and recovery codes would lose them, and history, comparison and AI calls would all have to run in the browser.
- *Disk encryption only*: protects a stolen disk, not a leaked database file or backup.

**History.**
- *Every save a version, kept unless the person chooses otherwise* (chosen by the owner): nothing is lost, and text is small; a few users' every save for years fits easily.
- *Versions per session, or named snapshots only*: less to store, but loses the in-between states the offline page's Time-Lapse already shows.

## Cost to run

Estimates for December 2026, to confirm at purchase:

| Item | Roughly |
|---|---|
| A small VPS (2 vCPU, 4 GB, 40 GB disk; Hetzner's CX22 class) | €4–8 a month |
| Off-machine backups (the provider's backups, or a small object-storage bucket) | €1–3 a month |
| The domain `keepwriti.ng` at Dynadot | a yearly fee; `.ng` names cost more than `.com`, so check the price before buying |
| Let's Encrypt certificates, Caddy, Node, SQLite | free |

So about **€5–11 a month plus the domain**. Nothing is spent until the owner buys the domain and the server (W7's runbook).

## The slices

| # | Slice | Contents |
|---|---|---|
| W1 | This ADR and the server skeleton | `server/` with its own `package.json` and lockfile; a Node HTTP server serving the built page and `/api/health`; settings checked at start; logging without secrets; security headers; gated modules; tests in `npm run check`, the proof and CI; a Chromium journey on the served page |
| W2 | Accounts and passkey sign-in | Users, identities (provider, subject), sessions (secure, HttpOnly, SameSite cookies; CSRF protection); passkey registration and sign-in with SimpleWebAuthn; recovery codes (hashed); invitations made by the admin; the provider interface with passkeys behind it and an OIDC stub documented for Authentik; rate limits on sign-in |
| W3 | Drafts, encryption at rest, history | Drafts and versions per user (every save a version), encrypted at rest with a key from the environment, rotation documented; list, read, save with conflict detection, versions list and read; retention setting and deletion; tests that one user can never reach another's data |
| W4 | The page signed in: sync | Served from the app's origin, the page offers sign-in and syncs drafts (its own copy first, so offline still works; conflicts kept, never lost). As a file, nothing changes and nothing is fetched (a test holds it). Chromium journeys against a local server |
| W5 | History in the page | The versions in Time-Lapse for the hosted app; compare and restore as a new version |
| W6 | Stored AI keys | Encrypted per-user keys (their own encryption key), save, use through the server, delete; the page uses a stored key only when signed in |
| W7 | Deploy, backups and runbook | `deploy/`: Compose (server, Caddy), volumes, nightly encrypted backups with a restore tested in CI, health check, upgrade steps, the owner's runbook; nothing deployed |
| W8 | Account settings and admin | Passkeys and recovery codes, invitations list and revoke, sign out everywhere, delete the account and all its data, export all drafts |

W1 to W3 touch only `server/`, `deploy/`, `docs/`, the test lists and CI, so they may run beside the page's slices; W4 onwards touch `src/` and take their turn with the other streams.

## Consequences

- The repository holds a second program. Its checks run with the page's: `npm run check`, the proof and CI fail if the server breaks or leaves the gates.
- `CLAUDE.md`'s Boundaries change in two ways, for the hosted app only: a signed-in user's AI keys may be stored on its server, encrypted; served from the app's domain, the page talks to its own origin.
- What the hosted app stores (accounts, passkeys' public keys, hashed recovery codes and sessions, encrypted drafts, versions and AI keys) is new, and lives only on the owner's server. The offline page, the desktop app and the iPad builds store and send what they did before.
- The offline page's features are the floor for the hosted one: a hosted-app slice that needs the page to reach a server for something it already does offline is outside this decision.
- **Signs it needs changing:** more users than one small machine serves comfortably (then PostgreSQL and a second instance); the owner wanting drafts the server can't read (then encryption on the device, 5); Authentik arriving (then the OIDC provider, 4).
