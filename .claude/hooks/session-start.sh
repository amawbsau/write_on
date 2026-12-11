#!/bin/bash
# Cloud sessions only: install what the checks need (docs/WORKFLOW.md), in the background
# while the session starts. Each step skips itself when already done.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi
echo '{"async": true, "asyncTimeout": 600000}'

cd "${CLAUDE_PROJECT_DIR:-.}"
log=/var/tmp/write-on-session-start.log
exec >>"$log" 2>&1
echo "== $(date -u +%FT%TZ) session start"

# The project's packages, Electron's binary among them.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci
fi

# The browser journeys use the Chromium the cloud image provides when Playwright's own build
# isn't there (tests read WRITE_ON_CHROMIUM).
if [ -n "${CLAUDE_ENV_FILE:-}" ] && [ -x /opt/pw-browsers/chromium ]; then
  echo "export WRITE_ON_CHROMIUM=/opt/pw-browsers/chromium" >>"$CLAUDE_ENV_FILE"
fi
echo "== $(date -u +%FT%TZ) ready"
touch /var/tmp/write-on-session-start.ready
