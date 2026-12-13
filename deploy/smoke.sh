#!/bin/sh
# Runs the deploy as the owner will, on this machine, with Caddy's own certificate for
# localhost instead of Let's Encrypt (CI's "Deploy" job; deploy/RUNBOOK.md): builds the image,
# starts Compose, checks health over HTTPS and the `listening` line, makes the first admin
# invitation, backs up, restores, and checks the restore replaced the database. Then the same
# behind Traefik (compose.traefik.yml), as on MUAM's KVM4: a throwaway Traefik on the host
# network finds the server by its labels. Both times it checks that a forged X-Forwarded-For
# gets round no rate limit. Keys are made here, in a temporary folder, and removed with it.
# Needs Docker, curl and openssl.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
export WRITE_ON_DOMAIN=localhost
export WRITE_ON_SECRETS="$work/secrets.env"
export WRITE_ON_BACKUPS="$work/backups"
traefik_image=traefik:v3.6.25@sha256:31267173a15b4944e797a76ffd9c419707c8d8b32fe5b610f80cd0cfa05f372d
compose() { docker compose -p write_on_smoke --project-directory "$here" -f "$here/compose.yaml" "$@"; }
behind_traefik() { compose -f "$here/compose.traefik.yml" "$@"; }
# The backups folder belongs to the container's user (uid 1000), as on the server: only root
# (or that user) can list or remove it, so this script asks the container, or sudo.
cleanup() { docker rm -f write_on_smoke_traefik >/dev/null 2>&1 || true; compose down -v --remove-orphans >/dev/null 2>&1 || true; rm -rf "$work" 2>/dev/null || sudo rm -rf "$work"; }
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

# Eleven sign-ins from one client, each claiming another address: the eleventh must be refused,
# because the proxy, not the client, says who the client is.
forged_addresses_limited() {
  for i in $(seq 1 11); do
    code=$(curl -sk -o /dev/null -w '%{http_code}' -X POST https://localhost/api/auth/signin/begin \
      -H 'Origin: https://localhost' -H 'X-Write-On: 1' -H 'Content-Type: application/json' \
      -H "X-Forwarded-For: 203.0.113.$i" --data '{}')
  done
  [ "$code" = 429 ] || { echo "smoke: a forged X-Forwarded-For got round the sign-in limit ($code)" >&2; return 1; }
}

compose up -d --build --wait
wait_healthy
curl -fsk https://localhost/api/health | grep -q '"status":"ok"'
echo "smoke: healthy over HTTPS"

compose logs server | grep '"msg":"listening"' | grep '"drafts":"sealed"' | grep -q '"aiKeys":"sealed"'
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

forged_addresses_limited
echo "smoke: a forged X-Forwarded-For gets round no rate limit behind Caddy"

# Behind Traefik, as on MUAM's KVM4 (compose.traefik.yml; RUNBOOK.md, step 2).
compose down -v --remove-orphans
export WRITE_ON_TRAEFIK_NETWORK=write_on_smoke_default WRITE_ON_CERTRESOLVER=smoke
behind_traefik config --quiet
[ "$(behind_traefik config --services)" = server ] || { echo "smoke: the Traefik overlay still starts Caddy" >&2; exit 1; }
if behind_traefik config --format json | grep -q '"published"'; then echo "smoke: the Traefik overlay publishes a port" >&2; exit 1; fi
echo "smoke: the Traefik overlay runs the server alone and publishes nothing"

docker run -d --name write_on_smoke_traefik --network host -v /var/run/docker.sock:/var/run/docker.sock:ro "$traefik_image" \
  --providers.docker=true --providers.docker.exposedbydefault=false --entrypoints.websecure.address=:443 >/dev/null
behind_traefik up -d --wait
wait_healthy || { docker logs write_on_smoke_traefik >&2; exit 1; }
curl -fsk https://localhost/api/health | grep -q '"status":"ok"'
behind_traefik logs server | grep '"msg":"listening"' | grep -q '"drafts":"sealed"'
echo "smoke: healthy over HTTPS behind Traefik, drafts sealed"

forged_addresses_limited
echo "smoke: a forged X-Forwarded-For gets round no rate limit behind Traefik"
