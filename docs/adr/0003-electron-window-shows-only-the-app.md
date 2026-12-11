# The Electron window shows only the app's page; links open in the default browser

**Status: decided by Claude, 11 December 2026 (security hardening; easy to undo).**

The preload script gives the page `window.electronAPI`, which can open and save files through dialogs, write the clipboard and make HTTP requests to any address (for BYOK AI and publishing without CORS). Before this decision nothing limited where the window could go: a link followed in a draft, or `window.open` (which `app.js` uses for publishing links), could put another page in a window with that bridge. Electron's security checklist asks for navigation and new windows to be limited.

## Decisions

1. **`electron/navigation.js` decides**: the app's own page (any hash or query) stays; `http`, `https` and `mailto` links go to the default app; everything else is refused.
2. **Both routes are held**: `will-navigate` for the window itself and `setWindowOpenHandler` for new windows, which are always refused (web links open outside).
3. **`writeon:openExternal` uses the same rule.**

## Consequences

- Links that used to open in an Electron window open in the default browser.
- `tests/architecture.test.js` keeps the handlers and the isolation settings in place; `tests/electron.journey.test.js` checks the behaviour in Electron.
