# The desktop app hardened: fuses, the bridge's calls, requests, permissions and sign-in

**Status: decided by Claude, 26 December 2026, from the list the owner's security review gave (stream #188, issue #129). Each part is easy to undo.** Builds on [ADR 0003](0003-electron-window-shows-only-the-app.md); the owner's decisions Q5 A and Q6 A (issue #184) stand.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the app no longer posts to Ghost or LinkedIn. The LinkedIn sign-in's return (`oauth-callback.js`) and the `httpRequest` call are removed; the rest stands. The desktop app is gone, and this decision with it. v1.0.0 and v1.0.1 stay as they were published.

The Windows app is to be published on the Releases page, so what it accepts is stated and tested rather than left to Electron's defaults.

## Decisions

1. **The packaged executable's fuses are set** (`scripts/fuses.js`, run by `scripts/build-win.js`), and `tests/package.test.js` reads them back from the built `Write_On.exe`:

   | Fuse | Set to |
   |---|---|
   | Run as Node | off |
   | `NODE_OPTIONS` | off |
   | `--inspect` and its relatives | off |
   | Load the app only from `app.asar` | on |
   | Check `app.asar` against the hash in the `.exe` | on |
   | Cookies encrypted | on (the app keeps none) |
   | `file:` pages' extra privileges | on, as Electron has it |
   | The browser process's own V8 snapshot | off, as Electron has it |
   | WebAssembly trap handlers | on, as Electron has it |

   The `file:` fuse stays on because, with it off, Chromium refuses the page `localStorage`, where the drafts are. Turning it off means serving the page from a scheme of the app's own, which has a storage of its own: every draft would have to be moved. That is a decision for the owner, not for this one.

   Every fuse is named, so an Electron that adds one stops the build until it is decided. `@electron/fuses` is a development dependency, Electron's own tool; nothing of it ships. Setting the bytes ourselves would do without it, in about twenty lines, at the price of following the format ourselves; the test reads the format independently of the tool.

2. **Electron 45.8.2**, the latest 45.x. The dictionaries are the same files; their manifest names the new archive.

3. **A host is judged as the one it names** (`electron/ipc-guard.js`): a trailing dot, upper case, numeric forms and IPv6 forms that hold an IPv4 address all come to one host. The metadata addresses of other cloud providers join the refused ones. Any https host the writer chooses is still allowed, private networks included, and http still only to this computer: Ollama and a self-hosted Ghost work as before.

4. **Main sends the page's requests itself** (`electron/net-request.js`, Node's `http` and `https` in place of `fetch`): the address a name is looked up to is checked and is the one connected to, and a redirect is handed back, never followed. A failed connection now says the host and the reason.

5. **Every bridge call has a rule** (`electron/bridge-calls.js`), checked in one place, `answerPage` in `main.js`: the caller's frame must be the app's own page itself, and the arguments what the call takes, with no other field. A call with no rule is refused. The window is opened by the same address the page is then known by, compared however its characters were encoded, so the app works from a folder of any name. Of a name given for a file dialog, main takes the name alone; a path on another computer is opened on only when main's own Open Recent list has it.

6. **LinkedIn's sign-in has a state from `crypto.getRandomValues`** (32 bytes), kept in memory for the sign-in under way and never stored. The desktop app takes only a return that carries it (`electron/oauth-callback.js`); any other is answered 400 and the wait goes on. Signing in through a browser (the hosted app, the page, the iPad), the writer pastes the whole address LinkedIn sent them to, and it is checked the same way; a code on its own is no longer taken, except the one the desktop app itself has just received.

7. **Gemini's key goes in the `x-goog-api-key` header**, not in the address, in every build. The hosted relay already sent it so.

8. **The window's settings are stated**, and the session's permissions limited:

   - `sandbox: true` and `webviewTag: false`; attaching a `<webview>` is refused.
   - Permissions: the clipboard and persistent storage, for the page itself; all others are refused.
   - A frame in the page goes nowhere. The preview of a published page is written into its frame, and still shows.
   - A window opened from any frame goes through `navigation.js`, as the page's own do.
   - Downloads: only a file the page made.

## Not done

- **http to `localhost` narrowed to the address set in Settings.** Main doesn't know that setting. It would have to keep the address itself and ask the writer, in a dialog of its own, when it changes: a new stored setting and a new question, so a slice of its own if it is wanted.

## Consequences

- The app can't be started with `--inspect` once packaged; Playwright needs that, so the journeys against the package run its `app.asar` in the development Electron, and one journey starts a copy of this platform's Electron with the same fuses and reads the page through Chromium's own port.
- Electron checks `app.asar` against its hash on Windows and macOS only. The tests check that the hash in the `.exe` is the archive's; the Windows workflow (`.github/workflows/windows.yml`) starts the app on Windows itself. Changing `app.asar` or signing tools that rewrite it after packaging would stop the app from starting.
- Tested by `tests/bridge-calls.test.js`, `tests/net-request.test.js`, `tests/oauth-callback.test.js`, `tests/ipc-guard.test.js`, `tests/electron-navigation.test.js`, `tests/linkedin-state.test.js`, `tests/publish-ui.e2e.test.js`, `tests/electron-hardening.journey.test.js`, `tests/package.test.js` and `tests/architecture.test.js`.
