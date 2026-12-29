#!/bin/sh
# Runs the deploy as the owner will, on this machine, with Caddy's own certificate for
# localhost instead of Let's Encrypt (CI's "Deploy" job; deploy/RUNBOOK.md): builds the image,
# starts Compose, checks health over HTTPS and the `listening` line, makes the first admin
# invitation, backs up, restores, and checks the restore replaced the database. Then the same
# behind Traefik (compose.traefik.yml), as on MUAM's KVM4: a throwaway Traefik on the host
# network finds the server by its labels. Both times it checks that a forged X-Forwarded-For
# gets round no rate limit. PDF from LaTeX: the compile worker turns a real Tufte handout into a
# PDF through the built image, refuses \write18, \input{/etc/passwd} and \openout outside its
# folder, opens nothing but that folder and TeX's own files, has no network and isn't root. Keys are made here, in a temporary folder, and removed
# with it. Caddy and the throwaway Traefik listen on free high ports picked here, not the
# runner's 80 and 443, which may be taken; every request reaches https://localhost through them,
# so the name, the certificate and the Origin are the ones the app expects. Behind Traefik it
# also turns writers' subdomains on (docs/adr/0029; RUNBOOK.md, step 14): Traefik's HTTP provider
# reads the hosts from the server's port 8081, published on 127.0.0.1 alone
# (compose.traefik-host.yml); a writer's host serves their page, /@name/… on the main host 301s
# there, and GET /traefik answers on drafti.ng's network but never through Traefik. Needs Docker,
# curl, openssl and Node.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
export WRITE_ON_DOMAIN=localhost
export WRITE_ON_SECRETS="$work/secrets.env"
export WRITE_ON_BACKUPS="$work/backups"
# A TCP port nothing on this machine is listening on.
free_port() { node -e "var s = require('node:net').createServer().listen(0, function () { console.log(s.address().port); s.close(); })"; }
export WRITE_ON_HTTP_PORT="$(free_port)" WRITE_ON_HTTPS_PORT="$(free_port)"
# A request to https://localhost/..., sent to the chosen port.
https() { curl --connect-to "localhost:443:localhost:$WRITE_ON_HTTPS_PORT" "$@"; }
# A request to https://jane.localhost/..., a writer's subdomain, sent to the same port.
writer() { curl --connect-to "jane.localhost:443:localhost:$WRITE_ON_HTTPS_PORT" "$@"; }
traefik_image=traefik:v3.6.25@sha256:31267173a15b4944e797a76ffd9c419707c8d8b32fe5b610f80cd0cfa05f372d
compose() { docker compose -p write_on_smoke --project-directory "$here" -f "$here/compose.yaml" "$@"; }
behind_traefik() { compose -f "$here/compose.traefik.yml" "$@"; }
# As on a KVM4 whose Traefik is on the host network, with writers' subdomains on.
behind_traefik_host() { behind_traefik -f "$here/compose.traefik-host.yml" "$@"; }
# The backups folder belongs to the container's user (uid 1000), as on the server: only root
# (or that user) can list or remove it, so this script asks the container, or sudo.
cleanup() { docker rm -f write_on_smoke_traefik >/dev/null 2>&1 || true; compose down -v --remove-orphans >/dev/null 2>&1 || true; rm -rf "$work" 2>/dev/null || sudo rm -rf "$work"; }
trap cleanup EXIT

sh "$here/make-secrets.sh" "$WRITE_ON_SECRETS" >/dev/null
mkdir -m 700 "$WRITE_ON_BACKUPS"
chown 1000:1000 "$WRITE_ON_BACKUPS" 2>/dev/null || sudo chown 1000:1000 "$WRITE_ON_BACKUPS"

# A writer's limits (limits.env; RUNBOOK.md, "Limits for each writer"): deploy/.env's, else the
# secrets file's, behind Caddy and Traefik alike. `config` starts nothing; the shell stands in for .env.
cp "$WRITE_ON_SECRETS" "$work/limits-secrets.env"
printf 'WRITE_ON_SAVES_PER_MINUTE=88\nWRITE_ON_WRITER_STORAGE_MB=99\n' >>"$work/limits-secrets.env"
# The server's setting $1 is $2 as Compose would start it, with the overlays $3 (a compose function).
limit_is() { WRITE_ON_SECRETS="$work/limits-secrets.env" "$3" config | grep -q "$1: \"$2\"" || { echo "smoke: $3 doesn't give the server $1=$2" >&2; exit 1; }; }
for stack in compose behind_traefik; do
  limit_is WRITE_ON_SAVES_PER_MINUTE 88 "$stack"
  limit_is WRITE_ON_WRITER_STORAGE_MB 99 "$stack"
  WRITE_ON_SAVES_PER_MINUTE=77 limit_is WRITE_ON_SAVES_PER_MINUTE 77 "$stack"
  WRITE_ON_WRITER_STORAGE_MB=66 limit_is WRITE_ON_WRITER_STORAGE_MB 66 "$stack"
done
echo "smoke: a writer's limits reach the server from deploy/.env, else from the secrets file"

# A LaTeX source (or, with `zip`, the page's zip export) on stdin, compiled by the worker through
# its socket, as the server sends it: prints the status and, for a PDF, its first five bytes,
# else the JSON answer.
compile_pdf() {
  type=text/plain
  [ "${1:-}" = zip ] && type=application/zip
  compose exec -T server node -e "
    var chunks = [];
    process.stdin.on('data', function (d) { chunks.push(d); }).on('end', function () {
      var req = require('node:http').request({ socketPath: process.env.WRITE_ON_PDF_SOCKET, method: 'POST', path: '/compile', headers: { 'Content-Type': '$type' } }, function (res) {
        var body = [];
        res.on('data', function (d) { body.push(d); }).on('end', function () {
          var all = Buffer.concat(body);
          console.log(res.statusCode + ' ' + (res.statusCode === 200 ? all.subarray(0, 5).toString() : all.toString()));
        });
      });
      req.end(Buffer.concat(chunks));
    });"
}

invitations() {
  compose exec -T server node -e "var d = new (require('node:sqlite').DatabaseSync)('/data/write_on.sqlite'); console.log(d.prepare('SELECT COUNT(*) AS n FROM invitations').get().n)"
}

wait_healthy() {
  for _ in $(seq 1 30); do
    if https -fsk https://localhost/api/health >/dev/null 2>&1; then return 0; fi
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
    code=$(https -sk -o /dev/null -w '%{http_code}' -X POST https://localhost/api/auth/signin/begin \
      -H 'Origin: https://localhost' -H 'X-Write-On: 1' -H 'Content-Type: application/json' \
      -H "X-Forwarded-For: 203.0.113.$i" --data '{}')
  done
  [ "$code" = 429 ] || { echo "smoke: a forged X-Forwarded-For got round the sign-in limit ($code)" >&2; return 1; }
}

# Production publishes Caddy on 80 and 443 (tcp and udp): only this run moves them.
published=$(env -u WRITE_ON_HTTP_PORT -u WRITE_ON_HTTPS_PORT docker compose --project-directory "$here" -f "$here/compose.yaml" config --format json |
  node -e "var c = JSON.parse(require('node:fs').readFileSync(0, 'utf8')); console.log(c.services.caddy.ports.map(function (p) { return p.published + ':' + p.target + '/' + p.protocol; }).sort().join(' '))")
[ "$published" = "443:443/tcp 443:443/udp 80:80/tcp" ] || { echo "smoke: by default Compose publishes $published, not 80 and 443" >&2; exit 1; }
echo "smoke: by default Caddy is published 80 and 443, as in production; this run uses $WRITE_ON_HTTP_PORT and $WRITE_ON_HTTPS_PORT"

compose up -d --build --wait
wait_healthy
https -fsk https://localhost/api/health | grep -q '"status":"ok"'
echo "smoke: healthy over HTTPS"

# Readwise's routes (ADR 0070) are in the build and closed to a signed-out visitor; no token is needed to see that.
code=$(https -sk -o /dev/null -w '%{http_code}' https://localhost/api/readwise)
[ "$code" = 401 ] || { echo "smoke: GET /api/readwise signed out answered $code, not 401" >&2; exit 1; }
echo "smoke: Readwise's routes are there, and closed to a signed-out visitor"

compose logs server | grep '"msg":"listening"' | grep '"drafts":"sealed"' | grep -q '"ai":"sealed"'
echo "smoke: the listening line says sealed"

compose logs server | grep '"msg":"listening"' | grep -q '"pdf":"on"'
limits=$(docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.NanoCpus}} {{.HostConfig.PidsLimit}}' "$(compose ps -q server)")
[ "$limits" = "3221225472 2000000000 256" ] || { echo "smoke: the server's container has the limits $limits" >&2; exit 1; }
echo "smoke: the server runs within 3 GB, two CPUs and 256 processes"

# A second build that changes nothing, as `deploy.sh upgrade` makes when only the scripts changed:
# Docker's containerd image store gives it a new id and Compose recreates nothing, so deploy.sh
# looks for the platform image each container runs in the image just built (slice W10c). The
# same check here, on real Docker.
compose build --quiet
for service in server pdf; do
  cid=$(compose ps -q "$service")
  running=$(docker inspect -f '{{.Image}}' "$cid")
  if [ "$running" = "$(docker image inspect -f '{{.Id}}' "write_on-$service:local")" ]; then
    echo "smoke: a rebuild that changed nothing kept write_on-$service:local's id"
    continue
  fi
  manifest=$(docker inspect -f '{{with .ImageManifestDescriptor}}{{.Digest}}{{end}}' "$cid")
  [ -n "$manifest" ] && curl -s --unix-socket /var/run/docker.sock "http://docker/images/write_on-$service:local/json?manifests=1" | grep -qF "\"ID\":\"$manifest\"" ||
    { echo "smoke: after a rebuild that changed nothing, write_on-$service:local doesn't hold the platform image $service runs (${manifest:-none recorded})" >&2; exit 1; }
  echo "smoke: a rebuild that changed nothing gave write_on-$service:local a new id holding the platform image $service runs"
done
docker image ls --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep '^write_on-' | sed 's/^/smoke: image /'
for image in write_on-server:local write_on-pdf:local; do
  echo "smoke: image $image is $(docker image inspect -f '{{.Size}}' "$image") bytes"
done
for service in server pdf; do
  echo "smoke: the $service container's own files: $(compose exec -T "$service" sh -c 'du -sxm / 2>/dev/null' | cut -f1) MB"
done

# PDF from LaTeX through the built images (docs/adr/0006, amendment "PDF from LaTeX").
answer=$(compile_pdf < "$here/../server/test/fixtures/latex/tufte-handout.tex")
[ "$answer" = "200 %PDF-" ] || { echo "smoke: the Tufte handout didn't compile: $answer" >&2; compose logs pdf >&2; exit 1; }
echo "smoke: a Tufte handout compiled to a PDF in the pdf container"
# A zip export with a PNG and a JPEG (server/test/helpers/zip.js makes it, here on the runner).
node -e "
  var fs = require('node:fs'); var path = require('node:path'); var fx = process.argv[1];
  var tex = '\\\\documentclass{article}\\\\usepackage{graphicx}\\\\begin{document}\\\\includegraphics[width=2cm]{images/small.png} \\\\includegraphics[width=2cm]{images/small.jpg}\\\\end{document}\\n';
  process.stdout.write(require(path.resolve(fx, '../../helpers/zip.js')).makeZip([{ name: 'Pictures.tex', data: tex }, { name: 'images/small.png', data: fs.readFileSync(fx + '/small.png') }, { name: 'images/small.jpg', data: fs.readFileSync(fx + '/small.jpg'), deflate: true }]));
" "$here/../server/test/fixtures/latex" > "$work/pictures.zip"
answer=$(compile_pdf zip < "$work/pictures.zip")
[ "$answer" = "200 %PDF-" ] || { echo "smoke: the zip export with pictures didn't compile: $answer" >&2; exit 1; }
node -e "
  var path = require('node:path');
  process.stdout.write(require(path.resolve(process.argv[1], 'server/test/helpers/zip.js')).makeZip([{ name: 'a.tex', data: 'x' }, { name: '../../tmp/slipped.png', data: 'x' }]));
" "$here/.." > "$work/slip.zip"
answer=$(compile_pdf zip < "$work/slip.zip")
case "$answer" in "400 "*bad_zip*) ;; *) echo "smoke: a zip-slip archive wasn't refused: $answer" >&2; exit 1 ;; esac
! compose exec -T pdf test -e /tmp/slipped.png || { echo "smoke: a zip-slip archive wrote outside its folder" >&2; exit 1; }
echo "smoke: a zip export with a PNG and a JPEG compiled; a zip-slip archive was refused"
answer=$(printf '%s\n' '\documentclass{article}\begin{document}\immediate\write18{touch /tmp/pwned}hi\end{document}' | compile_pdf)
[ "$answer" = "200 %PDF-" ] && ! compose exec -T pdf test -e /tmp/pwned || { echo "smoke: \\write18 ran: $answer" >&2; exit 1; }
answer=$(printf '%s\n' '\documentclass{article}\begin{document}\input{/etc/passwd}\end{document}' | compile_pdf)
case "$answer" in "422 "*latex_failed*) ;; *) echo "smoke: \\input{/etc/passwd} wasn't refused: $answer" >&2; exit 1 ;; esac
if echo "$answer" | grep -q 'root:'; then echo "smoke: /etc/passwd came back" >&2; exit 1; fi
answer=$(printf '%s\n' '\documentclass{article}\begin{document}\immediate\openout1=/tmp/escape.txt\immediate\write1{x}\immediate\closeout1 hi\end{document}' | compile_pdf)
case "$answer" in "422 "*"can't write on file"*) ;; *) echo "smoke: \\openout outside the folder wasn't refused: $answer" >&2; exit 1 ;; esac
[ -z "$(compose exec -T pdf ls -A /tmp)" ] || { echo "smoke: a compile left something in /tmp" >&2; exit 1; }
echo "smoke: \\write18 ran nothing, \\input{/etc/passwd} and \\openout outside were refused, nothing was left behind"
[ "$(compose exec -T pdf node -e "console.log(Object.keys(require('node:os').networkInterfaces()).join(' '))")" = lo ] || { echo "smoke: the pdf container has a network" >&2; exit 1; }
[ "$(compose exec -T pdf id -u)" != 0 ] || { echo "smoke: the pdf container runs as root" >&2; exit 1; }
if compose exec -T pdf env | grep -q '^WRITE_ON_\(DRAFT\|AI\|BACKUP\)'; then echo "smoke: the pdf container holds a key" >&2; exit 1; fi
echo "smoke: the pdf container has no network, no keys, and isn't root"
# The walls round each compile (docs/adr/0088), with other programs in pdfTeX's place: its exit status, then what it
# printed. 125 would say this machine's kernel can't raise them.
walled() {
  compose exec -T pdf node -e "
    var latex = require('./lib/latex.js');
    var inside = latex.walled(require('node:fs').readFileSync('lib/latex-walls.pl', 'utf8'), latex.TEX_READS, process.argv.slice(1));
    var ran = require('node:child_process').spawnSync(inside[0], inside.slice(1), { cwd: '/tmp', env: latex.texEnv('/tmp'), encoding: 'utf8' });
    console.log(ran.status + ' ' + ran.stdout.trim());" "$@"
}
found=$(walled kpsewhich article.cls)
case "$found" in "0 /usr/share/texlive/"*/article.cls) ;; *) echo "smoke: inside a compile's walls TeX's own files aren't found: $found" >&2; exit 1 ;; esac
for file in /app/server/main.js /etc/passwd /proc/1/environ /run/write_on-pdf; do
  compose exec -T pdf test -r "$file" || { echo "smoke: $file isn't there to be refused" >&2; exit 1; }
  got=$(walled cat "$file")
  [ "$got" = "1 " ] || { echo "smoke: inside a compile's walls $file wasn't refused ($(echo "$got" | head -c 3))" >&2; exit 1; }
done
echo "smoke: a compile opens its own folder and TeX's files, and nothing else in the container"

compose exec -T server node invite.js --admin | grep -q '^https://localhost/#invite='
echo "smoke: made the first admin invitation"

# What a monitor watches (server/lib/health-routes.js): late until there is a good backup.
backup_health() { https -sk -o /dev/null -w '%{http_code}' https://localhost/api/health/backup; }
[ "$(backup_health)" = 503 ] || { echo "smoke: /api/health/backup isn't 503 before the first backup" >&2; exit 1; }

# The nightly deploy/backup.sh, run as cron runs it: from another folder, with COMPOSE_FILE naming
# compose.yaml relative to deploy/ (as deploy/.env does on the KVM4).
(cd / && COMPOSE_PROJECT_NAME=write_on_smoke COMPOSE_FILE=compose.yaml WRITE_ON_BACKUP_CONF=/nonexistent sh "$here/backup.sh")
backup=$(compose exec -T server ls /backups)
[ "$(backup_health)" = 200 ] || { echo "smoke: /api/health/backup isn't 200 after a backup" >&2; exit 1; }
compose exec -T server node restore.js "/backups/$backup" --check | grep -q 'is a sound database'
echo "smoke: /api/health/backup answers 503 before the first backup and 200 after it, and the backup opens"
compose exec -T server node invite.js >/dev/null
[ "$(invitations)" = 2 ]

compose stop server
compose run --rm --no-deps -T server node restore.js "/backups/$backup" --replace
compose start server
wait_healthy
[ "$(invitations)" = 1 ]
echo "smoke: restored $backup; the invitation made after it is gone, as it should be"

# As `deploy.sh rollback` goes back to a server from before pictures were kept once, and forward again.
compose stop server
compose run --rm --no-deps -T server sh -c 'test ! -e pictures.js || node pictures.js --undo'
compose start server
wait_healthy
echo "smoke: the pictures' migration undone and made again"

forged_addresses_limited
echo "smoke: a forged X-Forwarded-For gets round no rate limit behind Caddy"

# Behind Traefik, as on MUAM's KVM4 (compose.traefik.yml; RUNBOOK.md, step 2).
compose down -v --remove-orphans
export WRITE_ON_TRAEFIK_NETWORK=write_on_smoke_default WRITE_ON_CERTRESOLVER=smoke
behind_traefik config --quiet
[ "$(behind_traefik config --services | sort | tr '\n' ' ')" = "pdf server " ] || { echo "smoke: the Traefik overlay still starts Caddy" >&2; exit 1; }
if behind_traefik config --format json | grep -q '"published"'; then echo "smoke: the Traefik overlay publishes a port" >&2; exit 1; fi
echo "smoke: the Traefik overlay runs the server and the compile worker without Caddy, and publishes nothing"

# Writers' subdomains on (RUNBOOK.md, step 14): the provider port is published on 127.0.0.1
# alone, at a free port here, and the base overlay still publishes nothing.
export WRITE_ON_PAGES_DOMAIN=localhost WRITE_ON_PROVIDER_HOST_PORT="$(free_port)"
if behind_traefik config --format json | grep -q '"published"'; then echo "smoke: with subdomains on, the Traefik overlay publishes a port" >&2; exit 1; fi
published=$(behind_traefik_host config --format json |
  node -e "var c = JSON.parse(require('node:fs').readFileSync(0, 'utf8')); console.log(Object.keys(c.services).map(function (n) { return (c.services[n].ports || []).map(function (p) { return n + ' ' + p.host_ip + ':' + p.published + ':' + p.target; }).join(' '); }).filter(Boolean).join(' '))")
[ "$published" = "server 127.0.0.1:$WRITE_ON_PROVIDER_HOST_PORT:8081" ] || { echo "smoke: the host overlay publishes $published, not the provider on 127.0.0.1 alone" >&2; exit 1; }
echo "smoke: the host overlay publishes the provider port on 127.0.0.1 alone"

docker run -d --name write_on_smoke_traefik --network host -v /var/run/docker.sock:/var/run/docker.sock:ro "$traefik_image" \
  --providers.docker=true --providers.docker.exposedbydefault=false --entrypoints.websecure.address=:"$WRITE_ON_HTTPS_PORT" \
  --providers.http.endpoint=http://127.0.0.1:"$WRITE_ON_PROVIDER_HOST_PORT"/traefik --providers.http.pollInterval=2s >/dev/null
behind_traefik_host up -d --wait
wait_healthy || { docker logs write_on_smoke_traefik >&2; exit 1; }
https -fsk https://localhost/api/health | grep -q '"status":"ok"'
behind_traefik_host logs server | grep '"msg":"listening"' | grep -q '"drafts":"sealed"'
behind_traefik_host logs server | grep '"msg":"listening"' | grep '"pages":"localhost (per-host)"' | grep -q '"traefik":8081'
echo "smoke: healthy over HTTPS behind Traefik, drafts sealed, writers' subdomains on with the provider on 8081"

forged_addresses_limited
echo "smoke: a forged X-Forwarded-For gets round no rate limit behind Traefik"

# @jane and one page of hers, as publishing makes them (server/lib/pages.js), straight into the
# database: signing in takes a passkey, which a script can't hold.
compose exec -T server node -e "
  var store = require('./lib/db.js').openDatabase('/data/write_on.sqlite');
  var pages = require('./lib/pages.js').createPages({ db: store });
  store.prepare('INSERT INTO users (id, name, admin, created_at) VALUES (?, ?, 0, ?)').run('smoke-jane', 'Jane', Date.now());
  pages.claim('smoke-jane', 'jane');
  pages.publish('smoke-jane', { draftId: 'smoke-d1', title: 'Settling in', slug: 'settling-in', html: '<p>Settling in, slowly.</p>' });
  store.close();"

# Inside drafti.ng's network the provider answers with jane's router; Traefik polls it every 2 s.
inside=$(docker run --rm --network write_on_smoke_default --entrypoint node write_on-server:local -e "
  fetch('http://server:8081/traefik').then(function (r) { return r.text(); }).then(console.log, function (e) { console.log('failed: ' + e.message); });")
echo "$inside" | grep -qF 'Host(`jane.localhost`)' || { echo "smoke: the provider on write_on_smoke_default answered: $inside" >&2; exit 1; }
echo "smoke: GET /traefik on write_on_smoke_default answers with jane.localhost's router"
for _ in $(seq 1 30); do
  if writer -fsk https://jane.localhost/settling-in 2>/dev/null | grep -q 'Settling in, slowly.'; then break; fi
  sleep 1
done
writer -fsk https://jane.localhost/settling-in | grep -q 'Settling in, slowly.' || { echo "smoke: jane.localhost didn't serve her page" >&2; docker logs write_on_smoke_traefik >&2; exit 1; }
echo "smoke: through Traefik, https://jane.localhost/settling-in serves jane's page"
moved=$(https -sk -o /dev/null -w '%{http_code} %{redirect_url}' https://localhost/@jane/settling-in)
[ "$moved" = "301 https://jane.localhost/settling-in" ] || { echo "smoke: /@jane/settling-in answered $moved" >&2; exit 1; }
echo "smoke: https://localhost/@jane/settling-in answers 301 to https://jane.localhost/settling-in"

# Never through Traefik: neither the main host nor a writer's host answers the provider's JSON.
for answer in "$(https -sk https://localhost/traefik)" "$(writer -sk https://jane.localhost/traefik)"; do
  if echo "$answer" | grep -q 'routers'; then echo "smoke: GET /traefik answered through Traefik" >&2; exit 1; fi
done
[ "$(writer -sk -o /dev/null -w '%{http_code}' https://jane.localhost/traefik)" = 404 ] || { echo "smoke: jane.localhost/traefik isn't 404" >&2; exit 1; }
echo "smoke: GET /traefik doesn't answer through Traefik, on the main host or a writer's"
