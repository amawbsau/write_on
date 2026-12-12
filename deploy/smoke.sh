#!/bin/sh
# Runs the deploy as the owner will, on this machine, with Caddy's own certificate for
# localhost instead of Let's Encrypt (CI's "Deploy" job; deploy/RUNBOOK.md): builds the image,
# starts Compose, checks health over HTTPS and the `listening` line, makes the first admin
# invitation, backs up, restores, and checks the restore replaced the database. Keys are made
# here, in a temporary folder, and removed with it. Needs Docker, curl and openssl.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
export WRITE_ON_DOMAIN=localhost
export WRITE_ON_SECRETS="$work/secrets.env"
export WRITE_ON_BACKUPS="$work/backups"
compose() { docker compose -p write_on_smoke --project-directory "$here" -f "$here/compose.yaml" "$@"; }
# The backups folder belongs to the container's user (uid 1000), as on the server: only root
# (or that user) can list or remove it, so this script asks the container, or sudo.
cleanup() { compose down -v --remove-orphans >/dev/null 2>&1 || true; rm -rf "$work" 2>/dev/null || sudo rm -rf "$work"; }
trap cleanup EXIT

sh "$here/make-secrets.sh" "$WRITE_ON_SECRETS" >/dev/null
mkdir -m 700 "$WRITE_ON_BACKUPS"
chown 1000:1000 "$WRITE_ON_BACKUPS" 2>/dev/null || sudo chown 1000:1000 "$WRITE_ON_BACKUPS"

invitations() {
  compose exec -T server node -e "var d = new (require('node:sqlite').DatabaseSync)('/data/write_on.sqlite'); console.log(d.prepare('SELECT COUNT(*) AS n FROM invitations').get().n)"
}

wait_healthy() {
  for _ in $(seq 1 30); do
    if curl -fsk https://localhost/api/health >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  compose logs >&2
  echo "smoke: the server did not answer over HTTPS" >&2
  return 1
}

compose up -d --build --wait
wait_healthy
curl -fsk https://localhost/api/health | grep -q '"status":"ok"'
echo "smoke: healthy over HTTPS"

compose logs server | grep '"msg":"listening"' | grep -q '"drafts":"sealed"'
echo "smoke: the listening line says sealed"

compose exec -T server node invite.js --admin | grep -q '^https://localhost/#invite='
echo "smoke: made the first admin invitation"

compose exec -T server node backup.js
backup=$(compose exec -T server ls /backups)
compose exec -T server node invite.js >/dev/null
[ "$(invitations)" = 2 ]

compose stop server
compose run --rm --no-deps -T server node restore.js "/backups/$backup" --replace
compose start server
wait_healthy
[ "$(invitations)" = 1 ]
echo "smoke: restored $backup; the invitation made after it is gone, as it should be"
