# Arriving and the account on the hosted app: an invitation checked on arrival, passkeys named, an AI key tried when saved

**Status: accepted, 23 December 2026.** The owner's decisions HO-05 A, HO-08 B, HO-09 B and HO-15 B on the decisions page of the full review of 23 December 2026 are recorded in stream #259. Slice H2 brings them. Three of them change what the hosted app's server answers, stores or sends, which the owner chose knowingly; how each is kept safe was left to the slice and is decided here. Amends [ADR 0006](0006-a-hosted-multi-user-write-on.md) (decisions 4 and 7).

## Context

The review found four places where the hosted app said less than it knew, or more:

- **HO-05.** Signed out, nothing on the page says this Write_On has accounts: the way in is the last tab of Settings, and what is written meanwhile stays on that device beside a calm "Saved".
- **HO-08.** A used, revoked or expired invitation link still showed "You've been invited" and asked for a name; a link cut short in an email opened the plain editor with no word. The page could not know better: only registration (`POST /api/auth/register/begin`) read a token.
- **HO-09.** Passkeys were listed as "Passkey 1", "Passkey 2" with dates, so a writer clearing out a lost phone's passkey had to guess. Nothing was stored with a passkey that a person could recognise.
- **HO-15.** Saving an AI key checked only its shape, then said "Ready… AI works on every device". Nothing was sent to the provider at save time, so a wrong key was found only when a Lab request failed later.

## Decisions

1. **Signed out on the hosted app, the save status's popout says "Saved on this device only · Sign in to sync"** (HO-05 A), and *Sign in to sync* is a button that opens Settings at the Account tab. No control is added to the top bar (slice U10's decision stands): the offer lives inside the nib's popout, drawn by `src/account-ui.js` (`renderSaveTip`) from `Account.saveLine`. It shows only while the status is calm: a failed save, a full store or what the sync asks keeps its own words. Opened as a file, as the desktop app or the iPad's build, nothing changes. Nothing is stored or sent.

2. **An invitation is checked as the page arrives** (HO-08 B): `POST /api/invitations/check { invitation } -> { live }`. The page asks before it shows the join form; a dead invitation says "This invitation has been used, revoked or has expired. Ask for a new one." at once, over the sign-in view, and a fragment that starts `#invite=` but is not a whole token says "This invitation link is incomplete. Ask for it again." without asking the server anything. Either way the fragment leaves the address bar. When the check cannot be made (offline, limited, an older server) the form shows as before, since registration still checks the token itself.

   **The route is kept from being an oracle:**
   - it answers one boolean, live or not: never who made the invitation, for whom, whether it makes an admin, when it expires, or why it is dead (used, revoked and expired are one answer, as is a token that never existed);
   - a token is 256 random bits, so guessing learns nothing; the check is nonetheless rate-limited per client as sign-in is (ten a minute, 429 with `Retry-After`), on a count of its own (`LIMITS.invitation`) so that arriving does not spend the attempts registration needs;
   - the token travels in the body of a POST, never in an address, so the request log (which records paths only) and any proxy's log hold none; a body with any other field is 400 `bad_invitation`;
   - it starts no session, spends nothing and changes nothing; like every POST it needs this origin and `X-Write-On: 1`.

3. **The writer names each passkey** (HO-09 B). A passkey has a `label`: one line, trimmed, at most 40 characters, `''` until it is named (migration 13, `passkeys.label`). It is asked for when a passkey is added ("A name for the new passkey", optional; `POST /api/auth/passkeys/begin { label? }`, kept with the ceremony and stored when it finishes) and edited in the list (Rename on each row; `PUT /api/account/passkey?id= { label }`, 400 `bad_label`, another person's id 404). The list shows the name, or "Passkey N" for one not yet named, and Remove's question names the passkey it removes. The passkey made at joining starts unnamed: the join form asks for one thing, the person's name. A label is the writer's own words about their own device: it is returned only to its owner (`GET /api/account`), is never logged (`passkey renamed` names the user id alone), is not in the export (passkeys never were) and goes with the passkey when it or the account is deleted.

4. **A saved AI key is tried once** (HO-15 B). After `PUT /api/ai-keys` has stored the key, the server lists the provider's models with it (the relay's existing `models` call: the provider's fixed HTTPS host and path, redirects refused, the reply dropped) and answers how that went in `key.tried`:

   | `tried` | When | The page says |
   |---|---|---|
   | `ready` | the provider answered 2xx | "Ready: your Anthropic key is kept on your account…", with its tick |
   | `refused` | the provider refused the key (401 or 403; Gemini also 400) | "Anthropic refused this key, so AI won't work with it. Replace it with a key that works, or remove it." |
   | `unreachable` | no answer within ten seconds, a network failure, or an answer that says nothing of the key (429, 5xx) | "Saved; could not reach Anthropic to try it. The key is kept on your account and is used the next time you ask for AI." |
   | `untried` | the call could not be made, or the key was saved before this | "Your Anthropic key is kept on your account. It hasn't been tried yet…" |

   - **This is a request to the provider at save time, which nothing made before.** It goes only to the provider the writer just chose to save a key for, with that key, from the server, as every relayed call does; the page still talks only to its own origin.
   - **The key is stored first and stays whatever the try says.** A refused key is kept and said to be refused, so the writer can replace or remove it; a provider that cannot be reached never loses the key or calls it bad.
   - **The outcome is stored with the key** (migration 14, `ai_keys.tried`), so the line is as true on the next visit and the next device as when the key was saved. It is one of three words and nothing of the key; replacing the key clears it.
   - **The key is still never logged and never sent back to the page**: `ai key tried` logs the user id, the provider and the outcome; the response carries `{ provider, savedAt, tried }`.
   - **Azure OpenAI** has no fixed host, so its try needs the writer's endpoint and API version: the page sends the two from Settings with the save (`endpoint`, `apiVersion`), accepted only in the forms the relay accepts, used for the try and not stored with the key. Without them the key is `untried`.
   - The try waits ten seconds, not the relay's minute: the writer is waiting on Save. Saving stays rate-limited at ten a minute per client, which also bounds the tries.

## Consequences

- The server's API gains `POST /api/invitations/check` and `PUT /api/account/passkey`; `POST /api/auth/passkeys/begin` reads a body (`label` only); `GET /api/account`'s passkeys carry `label`; `GET` and `PUT /api/ai-keys` carry `tried`. Migrations 13 and 14 add one column each with a default, so an older database opens unchanged and a restore of an older backup migrates as before.
- A stored key saved before this reads "hasn't been tried yet" instead of "Ready". That is the truth the finding asked for; saving it again tries it.
- A provider that is down when a key is saved leaves it `unreachable` until it is saved again. A later slice could try it again from the relay's first successful call; it was not asked for.
- The popout of the save status now can hold a control, so it takes the pointer and is held open while the keyboard's focus is on that control. Everywhere but the hosted app signed out it is as it was.
- An invitation link pasted into a tab that already shows the app only changes the fragment, so nothing reloads. Since 27 December 2026 (stream #259, slice K3; fq-41) the page reads it then too, on `hashchange`, exactly as at a load: checked, taken out of the address bar and the Account tab opened.
