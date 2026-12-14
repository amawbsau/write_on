# The AI choice follows the account: the provider and model kept with it, keys never moved

**Status: accepted, 14 December 2026.** The owner's decision "14 December 2026, the AI choice follows the account" is recorded in issue #23: on the hosted app, signed in, the chosen AI provider and model are kept with the account and every signed-in device follows them, so a key kept on the server (W6) is used on every device without choosing the provider again. Storing the provider and model on the server is approved. The owner chose this over a one-tap "use it here" offer, knowing that turning AI on (or off) on one signed-in device then does so on all of them. Keys are unchanged. The file page, the desktop app and the iPad builds are unchanged. Slice W11 brings this.

## Context

The owner kept an Anthropic key on the server from one device; on another, signed in to the same account, it seemed not to sync. It had: the key was on the server, but the provider and model are this device's settings (`state.settings.provider` and `model`, in `writeon_settings_v1`, never sent), a new device starts on Offline, and the page uses the relay only when a key is kept for the *chosen* provider (`aiRelayed()` in `src/app.js`). Settings, AI also hid the kept-key row while the provider was Offline, so nothing said a key was kept.

## Decisions

1. **The server keeps one choice per person** (`server/lib/ai-choice.js`, table `ai_choice`, migration 5): `provider` (`none`, `anthropic`, `gemini` or `openai`; no Ollama, which the hosted page doesn't offer) and `model` (at most 200 characters, `''` for the provider's default), with when it was saved. `GET /api/settings/ai` reads it (all `null` before the first save); `PUT /api/settings/ai { provider, model }` replaces it, thirty times a minute per person at most. Any other field is refused (400 `bad_choice`), so a key can never be kept this way. It isn't secret, so it isn't sealed. It is in the account export (`aiChoice`) and deleted with the account (`ON DELETE CASCADE`).
2. **The page follows the account** (`src/ai-choice.js`, a gated module; the API client is passed in; a block in `src/app.js` beside the AI keys'). At sign-in, and on opening the page signed in, it reads the account's choice with the kept keys: if the account has one, it becomes this device's provider and model (saved here too, so the page still works offline); if it has none yet, this device's is sent up. A provider or model changed here while signed in is sent a second after the last change (one `PUT`, not one per keystroke), and only when it differs from what the account holds. Until the account's choice has been read, nothing is sent, so a device never overwrites the account's choice with its own default. A failure says so under the provider and keeps the choice on this device; a 401 signs the page out as elsewhere.
3. **The last change wins.** There is no merge: a choice is one small value and the owner chose that every device follows it. A device that is already open takes another device's later change at its next sign-in or page load.
4. **Keys don't move.** A kept key stays on the server and never comes to the page; a key typed for the session stays session-only and is never sent to be kept (`settingsForPersistence()` unchanged). A device whose provider now has a kept key uses the relay, as W6 does; one whose provider has none behaves as before.
5. **Kept keys are named while Offline.** Signed in, while this device's provider is one with no kept-key row (Offline), Settings, AI says which providers have a key kept on the account ("Kept on your account: an Anthropic key. Choose Anthropic above to use it."), so nothing is hidden.
6. **Nowhere else.** Signed out, opened as a file, as the desktop app or the iPad's build, nothing of this runs and nothing is fetched.

## Considered options

- *A one-tap "use it here" offer* on a device whose provider has no kept key: no new stored data, but every device needs a tap. The owner chose the choice following the account.
- *All the settings synced*: would send what must stay on the device (a session key, the glossary). Rejected, as in ADR 0014.
- *The provider kept, the model left per device*: simpler, but a model chosen on one device would differ on another for no reason; the model is as much the choice as the provider.

## Consequences

- What the hosted app stores grows by one small row per person: two short strings and a time. Undoing it: drop the table and the block; each device keeps its own choice, as before.
- Turning AI on or off on one signed-in device does so on every device at its next sign-in or load (the owner's decision).
- Sign-in makes one more request (`GET /api/settings/ai`), and a `PUT` only when the choice changes.
- Tested by `tests/ai-choice.test.js`, `server/test/ai-choice.test.js` and `server/test/ai-choice-routes.test.js` (the choice, its limits, export, deletion, the rate limit and the `security:` rules: never another's, never a key, never cross-site), `tests/ai-choice.e2e.test.js` (the page: sent after a pause and never with a key; a fresh device follows the account and uses the relay; an account with none takes this device's; the Offline line; a failure kept here; signed out and as a file nothing asked) and `tests/ai-keys.journey.test.js` (Chromium and the real server: a key and Anthropic chosen on one device, the reader's report on another goes through the relay with it).
