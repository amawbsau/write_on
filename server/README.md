# Write_On's server

The hosted, multi-user Write_On ([ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md)). Today (slice W1) it serves the
built `write_on.html` at `/` and answers `/api/health`; accounts, drafts and history come in
slices W2 to W8. It has its own `package.json` and lockfile: the page and the desktop app ship
nothing of it.

```bash
node server/main.js                     # http://localhost:8080, the repository's write_on.html
cd server && npm test                   # its tests alone (the root's npm run check runs them too)
```

## Settings

All from the environment, checked together at start: the server says everything that is wrong
and exits 1.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | Port to listen on; `0` takes any free port (the tests use it) |
| `HOST` | `127.0.0.1` | Address to listen on; `0.0.0.0` inside a container |
| `WRITE_ON_ORIGIN` | `http://localhost:<PORT>` | The origin people use, e.g. `https://keepwriti.ng`. Passkeys and cookies are bound to it. `https` except for `localhost`; required when `NODE_ENV=production` |
| `WRITE_ON_PAGE` | `../write_on.html` | The built page to serve, read once at start |
| `NODE_ENV` | | `production` makes `WRITE_ON_ORIGIN` required |

Logs are JSON lines on stdout. Fields named like secrets are redacted, and requests are logged
by path without their query string.

## Layout

| Path | Holds |
|---|---|
| `main.js` | Starts the server from the environment; stops cleanly on SIGTERM and SIGINT |
| `lib/config.js` | The settings, checked |
| `lib/app.js` | The request handler: the routes, the error responses, the request log |
| `lib/headers.js` | The security headers on every response |
| `lib/log.js` | JSON logging with secrets redacted |
| `test/` | Its tests (`node:test`); `architecture.test.js` keeps the server standalone |

Every module is on `tools/gated-js.txt` (`docs/QUALITY.md`).
