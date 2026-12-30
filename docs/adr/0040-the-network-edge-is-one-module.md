# The network edge is one module; the AI provider adapters are another

**Status: decided by Claude, 20 December 2026 (stream #187, `core-split` step 3).**

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the app no longer posts to Ghost or LinkedIn. The publishing request in this decision has no caller left; it goes with the launcher's relay.

**Amended 26 December 2026 (the local builds hardened; stream #188, `local-builds`):** a request through the local relay now carries `X-WriteOn-Relay: 1`, and the relay (`scripts/serve-ipad.js`, `Start_Write_On_Browser.bat`) refuses one without it, one whose `Host` isn't the server's own, and one that another site, a navigation, a frame, a script or a worker makes. It connects to the address it checked, follows no redirect, and always answers as `text/plain`, with only `x-restli-id` of the other end's headers. Nothing sent to Ghost, LinkedIn or an AI provider changed; the golden file's four relay requests gained the header. transport.js also removes, on `localhost`, a service worker over the page that isn't Write_On's own. `serve-ipad.js` listens on every address because the iPad needs it. Its relay checks `Host`; its files don't, since they hold no drafts and a writer who reaches them by another name keeps the drafts stored there.

**Amended 26 December 2026 (stream #188, `relay-worker`):** asked under their own name for a service worker's script (`Service-Worker: script`), both local servers answer at every path with one fixed script that unregisters itself and loads its windows again, never the relay's refusal or another site's answer. `serve-ipad.js`'s own `/sw.js` is served as it is.

Until now two logic modules touched the network themselves: core.js sent the AI providers' requests (`defaultTransport`, through Electron's `aiRequest` bridge or `fetch`), and publishing.js sent Ghost's and LinkedIn's (`executeHttpRequest`, through a passed transport, Electron's or Scriptable's `httpRequest` bridge, or `fetch` with the writer's proxy or the local relay). The architecture test allowed both `window` and `fetch` as exceptions, and the provider adapters were one of the seven subjects in core.js (ADR 0039).

## Decisions

1. **`src/transport.js` (`WriteOnTransport`) is the network edge, and the only logic module allowed `window`, `fetch` and `location`** (`tests/architecture.test.js`). It has `aiRequest(url, options)` and `httpRequest(url, options, customTransport)`, with the same routes as before. It requires only bytes.js and loads second, so everything after it can reach it. It sends what the caller gives it, and never adds, logs or keeps a header, key or body.
2. **It is gated.** Every route can be reached in Node by setting `window`, `fetch` and `location` for the length of a test, and once as a page script in a `vm` context. No route needed a real network, so nothing was left ungated.
3. **`src/ai-providers.js` (`WriteOnAiProviders`) holds the provider adapters, gated.** It holds each provider's request and how its reply is read (`PROVIDER_CALLS`), the model lists (`MODEL_LISTS`), and the short model names (`MODEL_ALIASES`, a table per provider). It also holds the 404 retry with another model of the same family (`RECOVERY_KEYWORDS`), and the page's calls: `requestAiAlternatives`, `requestAiTrims`, `requestAiText` and `requestAiReply`. It requires core.js and loads after it (ADR 0039). style-guides.js takes `executeProviderCall` and `parseJsonArrayFromLlm` from it.
4. **core.js forwards at call time only what app.js and starter-ui.js call:** `PROVIDER_MODEL_PRESETS` (a getter), `normalizeModelAlias`, `fetchProviderModels`, `requestAiAlternatives`, `requestAiTrims`, `requestAiText` and `requestAiReply`. `buildProviderHttpCall`, `executeProviderCall` and `parseJsonArrayFromLlm` are gone from `Core`, and `executeHttpRequest` from `Publish`. Each forward is deleted once lane D moves its call site.
5. **What is sent is pinned byte for byte.** `tests/fixtures/transport-golden.json` was recorded on main before the move. It covers 150 scenarios: every provider's request, model list, retry and failure, the page's calls, and the transport through each bridge, `fetch`, proxy and relay. `tests/transport-golden.test.js` proves the moved modules send and answer exactly the same. A deliberate change to what is sent regenerates the file in its own pull request, and that pull request lists the change.

## Consequences

- No module but transport.js can reach the network unnoticed: a new `fetch` anywhere else fails the architecture test.
- Electron's `aiRequest` and `httpRequest` bridges are unchanged (electron/* untouched).
- A test that runs publishing.js in a bare `vm` context gives it `WriteOnTransport` (or loads transport.js), as it already gives it `WriteOnBytes`.
