'use strict';

// The deploy files (deploy/; docs/adr/0006, decision 1; slice W7). Nothing is deployed from the
// repository; these hold what the owner runs: images pinned to a version and a digest, Node's
// major version the same as .node-version, no secret in Compose, the image or the repository,
// the server unprivileged and behind Caddy, and the runbook naming the commands it relies on.
// CI's "Deploy" job runs deploy/smoke.sh, which starts the whole thing in Docker.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');

var ROOT = path.resolve(__dirname, '..');
var DEPLOY = path.join(ROOT, 'deploy');

function read(name) {
  return fs.readFileSync(path.join(DEPLOY, name), 'utf8');
}

/** The YAML block under `key:` at the given indent, as text (enough for these checks). */
function block(text, key, indent) {
  var lines = text.split('\n');
  var start = lines.indexOf(indent + key + ':');
  assert.ok(start !== -1, key + ' is in compose.yaml');
  var out = [];
  for (var i = start + 1; i < lines.length && (lines[i] === '' || lines[i].startsWith(indent + ' ')); i += 1) out.push(lines[i]);
  return out.join('\n');
}

test('every image is pinned to an exact version and a digest', function () {
  // A stage built on an earlier stage (`FROM app AS pdf`) names no image; every other FROM does.
  var froms = read('Dockerfile').match(/^FROM .*$/gm).filter(function (l) { return !/^FROM app AS \w+$/.test(l); });
  var images = read('compose.yaml').match(/^\s+image: .*$/gm).filter(function (l) { return !/write_on-(server|pdf):local/.test(l); });
  froms.forEach(function (line) {
    assert.match(line, /node:\d+\.\d+\.\d+-[a-z-]+@sha256:[0-9a-f]{64} AS app$/, line.trim());
  });
  images.forEach(function (line) {
    assert.match(line, /caddy:\d+\.\d+\.\d+-[a-z-]+@sha256:[0-9a-f]{64}$/, line.trim());
  });
  assert.equal(froms.length, 1);
  assert.equal(images.length, 1);
  assert.deepEqual(read('Dockerfile').match(/^FROM .*$/gm).map(function (l) { return l.split(' AS ')[1]; }), ['app', 'pdf', 'server'], 'the server is the last target, so a plain build makes it');
});

test('the image runs the Node major version in .node-version', function () {
  var major = fs.readFileSync(path.join(ROOT, '.node-version'), 'utf8').trim().split('.')[0];
  assert.match(read('Dockerfile'), new RegExp('^FROM node:' + major + '\\.', 'm'));
});

test('the image holds no data or setting, runs unprivileged and checks its own health', function () {
  var dockerfile = read('Dockerfile');
  assert.match(dockerfile, /^USER node$/m);
  assert.match(dockerfile, /^HEALTHCHECK .*\n\s+CMD .*\/api\/health/m);
  assert.match(dockerfile, /npm ci --omit=dev/);
  assert.doesNotMatch(dockerfile, /WRITE_ON_(DRAFT|BACKUP)_KEYS|WRITE_ON_ORIGIN/);
  var ignore = read('Dockerfile.dockerignore').split('\n').filter(function (l) { return l && l[0] !== '#'; });
  assert.equal(ignore[0], '*', 'the build context lets in only what it lists');
  assert.ok(ignore.indexOf('!server/data') === -1 && ignore.every(function (l) { return !/node_modules|\.env|data\//.test(l); }));
});

test('Compose runs the server in production behind Caddy, with its keys from a file outside the repository', function () {
  var compose = read('compose.yaml');
  var server = block(compose, 'server', '  ');
  var caddy = block(compose, 'caddy', '  ');
  ['NODE_ENV: production', 'HOST: 0.0.0.0', 'PORT: "8080"', 'WRITE_ON_DATA_DIR: /data', 'WRITE_ON_TRUST_PROXY: "1"', 'read_only: true', '- ALL', 'no-new-privileges:true'].forEach(function (s) {
    assert.ok(server.indexOf(s) !== -1, 'server has ' + s);
  });
  assert.match(server, /WRITE_ON_ORIGIN: https:\/\/\$\{WRITE_ON_DOMAIN/);
  assert.match(server, /path: \$\{WRITE_ON_SECRETS:-\/etc\/write_on\/secrets\.env\}\n\s+required: true/);
  assert.doesNotMatch(server, /ports:/, 'only Caddy is published');
  // Production publishes Caddy on 80 and 443 (tcp and udp); the smoke test moves them to free
  // high ports through these variables, so the runner's own 80 and 443 never matter (W-ci443).
  assert.match(caddy, /ports:\n\s+- "\$\{WRITE_ON_HTTP_PORT:-80\}:80"\n\s+- "\$\{WRITE_ON_HTTPS_PORT:-443\}:443"\n\s+- "\$\{WRITE_ON_HTTPS_PORT:-443\}:443\/udp"\n/);
  assert.match(caddy, /condition: service_healthy/);
  assert.match(read('Caddyfile'), /reverse_proxy server:8080/);
});

// docs/adr/0085: deploy/.env's limits reach the server behind Caddy and Traefik alike. Through an
// env file, not `environment:`, which would blank what an older server keeps in its secrets file.
// deploy/smoke.sh asks Compose itself which value wins.
test("a writer's limits come from deploy/.env, else the secrets file, with either proxy", function () {
  var server = block(read('compose.yaml'), 'server', '  ');
  assert.match(server, /env_file:\n\s+- path: \$\{WRITE_ON_SECRETS[^\n]+\n\s+required: true\n(\s+#[^\n]*\n)*\s+- path: limits\.env\n/, 'read after the secrets file');
  var limits = read('limits.env').split('\n').filter(function (l) { return l && l[0] !== '#'; });
  assert.deepEqual(limits, ['WRITE_ON_SAVES_PER_MINUTE', 'WRITE_ON_WRITER_STORAGE_MB'].map(function (n) { return n + '=${' + n + ':-}'; }));
  ['compose.yaml', 'compose.traefik.yml'].forEach(function (name) {
    assert.doesNotMatch(read(name), /WRITE_ON_(SAVES_PER_MINUTE|WRITER_STORAGE_MB)/, name + ' sets neither over it');
  });
});

// PDF from LaTeX (docs/adr/0006, amendment "PDF from LaTeX"; slice W9s): the compile worker runs
// in a container of its own, walled off. deploy/smoke.sh checks the same walls in the running
// container, and compiles a real Tufte handout there.
test('the compile worker runs with no network, no keys, no data, unprivileged and capped', function () {
  var compose = read('compose.yaml');
  var pdf = block(compose, 'pdf', '  ');
  ['target: pdf', 'network_mode: none', 'read_only: true', '- ALL', 'no-new-privileges:true', '- pdf_socket:/run/write_on-pdf', 'target: /tmp'].forEach(function (s) {
    assert.ok(pdf.indexOf(s) !== -1, 'pdf has ' + s);
  });
  assert.match(pdf, /size: \d+/, 'its /tmp is capped');
  assert.match(pdf, /mem_limit: \d+m/);
  assert.match(pdf, /cpus: 1/);
  assert.match(pdf, /pids_limit: \d+/);
  assert.doesNotMatch(pdf, /env_file|environment:|data:\/data|backups|ports:|expose:/, 'no keys, no settings, no data, nothing published');
  assert.match(block(compose, 'server', '  '), /- pdf_socket:\/run\/write_on-pdf/);
  assert.match(block(compose, 'server', '  '), /target: server/);
  var dockerfile = read('Dockerfile');
  var stage = dockerfile.slice(dockerfile.indexOf('FROM app AS pdf'), dockerfile.indexOf('FROM app AS server'));
  ['texlive-latex-base', 'texlive-latex-recommended', 'texlive-latex-extra', 'texlive-fonts-recommended', 'lmodern', 'cm-super-minimal', '--no-install-recommends'].forEach(function (s) {
    assert.ok(stage.indexOf(s) !== -1, 'the pdf image installs ' + s);
  });
  assert.match(stage, /^USER node$/m, 'and runs as node');
  assert.match(stage, /^HEALTHCHECK .*\n\s+CMD .*\/health/m);
  assert.match(stage, /^CMD \["node", "pdf-worker\.js"\]$/m);
  assert.match(dockerfile, /^ENV WRITE_ON_PDF_SOCKET=\/run\/write_on-pdf\/pdf\.sock$/m);
});

test('no key or secret is in the deploy files, and the secrets file is made mode 600 and never printed', function () {
  fs.readdirSync(DEPLOY).forEach(function (name) {
    var text = read(name);
    assert.doesNotMatch(text, /WRITE_ON_(DRAFT|BACKUP)_KEYS=[A-Za-z0-9_-]+:[A-Za-z0-9+/]{43}=/, name);
    assert.doesNotMatch(text, /-----BEGIN/, name);
  });
  var make = read('make-secrets.sh');
  assert.match(make, /umask 077/);
  assert.match(make, /chmod 600 "\$file"/);
  assert.match(make, /already exists/, 'it never overwrites the keys');
  assert.doesNotMatch(make, /^echo .*openssl/m, 'it never prints a key');
  assert.match(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8'), /^deploy\/\.env$/m);
});

test('the shell scripts stop at the first failure', function () {
  ['make-secrets.sh', 'backup.sh', 'smoke.sh', 'deploy.sh'].forEach(function (name) {
    var text = read(name);
    assert.match(text, /^#!\/bin\/sh\n/, name);
    assert.match(text, /^set -eu$/m, name);
  });
});

test('the runbook covers each step the owner takes, with the commands the server provides', function () {
  var runbook = read('RUNBOOK.md');
  ['Dynadot', 'DNS', 'Install Docker', 'make-secrets.sh', 'docker compose up -d --build', '"listening"', '"drafts":"sealed"',
    'node invite.js --admin', 'node backup.js', 'node restore.js', 'node rekey.js', 'backup.sh', 'Storage Box', 'S3-compatible',
    'rclone', 'rsync', 'password manager', 'Upgrading', 'sudo sh /opt/write_on/deploy/deploy.sh upgrade', 'deploy.sh status', 'deploy.sh backup', 'deploy.sh rollback <commit>', 'deploy.sh logs', 'Everyday commands', '--dry-run', 'By hand', 'Rotating', 'Deleted accounts and backups', 'If something breaks'].forEach(function (s) {
    assert.ok(runbook.indexOf(s) !== -1, 'the runbook says ' + s);
  });
  ['server/backup.js', 'server/restore.js', 'server/invite.js', 'server/rekey.js'].forEach(function (f) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  });
});

// The owner's hosting (issue #23, "Owner decisions", "Hosting"; slice W7b): MUAM's KVM4, as a
// Compose project of its own behind the KVM4's existing Traefik (deploy/compose.traefik.yml),
// publishing no ports; Caddy stays the default for a server of one's own. Off-site copies go to
// a sub-account of MUAM's existing Hetzner Storage Box, through a Host entry in root's SSH config.
test('the Traefik overlay turns Caddy off, publishes nothing and labels the server for Traefik', function () {
  var overlay = read('compose.traefik.yml');
  var caddy = block(overlay, 'caddy', '  ');
  var server = block(overlay, 'server', '  ');
  assert.match(caddy, /profiles:\n\s+- caddy$/m, 'Caddy starts only when asked for');
  assert.doesNotMatch(overlay, /ports:|image:|build:/, 'the overlay adds no port and no image');
  ['traefik.enable=true',
    'traefik.http.routers.write_on.rule=Host(`${WRITE_ON_DOMAIN:?set WRITE_ON_DOMAIN in deploy/.env}`)',
    'traefik.http.routers.write_on.entrypoints=${WRITE_ON_ENTRYPOINT:-websecure}',
    'traefik.http.routers.write_on.tls=true',
    'traefik.http.routers.write_on.tls.certresolver=${WRITE_ON_CERTRESOLVER:-letsencrypt}',
    'traefik.http.routers.write_on.service=write_on',
    'traefik.http.services.write_on.loadbalancer.server.port=8080',
    'traefik.docker.network=${WRITE_ON_TRAEFIK_NETWORK:-write_on_default}'].forEach(function (label) {
    assert.ok(server.indexOf('- "' + label + '"') !== -1, 'the server is labelled ' + label);
  });
  // The server already trusts the proxy in front of it: X-Forwarded-For's last entry, which
  // Traefik sets, as Caddy did. The overlay keeps that.
  assert.match(block(read('compose.yaml'), 'server', '  '), /WRITE_ON_TRUST_PROXY: "1"/);
  assert.doesNotMatch(server, /WRITE_ON_TRUST_PROXY/, "the overlay doesn't change it");
});

test('a second overlay joins the server to Traefik\'s own network, named in .env, when Traefik is not on the host network', function () {
  var overlay = read('compose.traefik-network.yml');
  assert.match(block(overlay, 'server', '  '), /networks:\n\s+- default\n\s+- traefik$/m);
  var networks = block(overlay, 'networks', '');
  assert.match(networks, /traefik:\n\s+external: true\n\s+name: \$\{WRITE_ON_TRAEFIK_NETWORK:\?[^}]+\}/);
  assert.doesNotMatch(overlay, /ports:/);
});

test('the scripts follow COMPOSE_FILE in deploy/.env, and the smoke test runs the Traefik variant too', function () {
  assert.doesNotMatch(read('backup.sh'), /-f "\$here\/compose\.yaml"/, 'backup.sh uses the files .env names');
  assert.match(read('backup.sh'), /^\(cd "\$here" && docker compose --project-directory "\$here" exec -T server node backup\.js\)$/m, 'backup.sh runs Compose from deploy/, where COMPOSE_FILE\'s paths are');
  assert.match(read('deploy.sh'), /^compose\(\) \{ \(cd "\$here" && docker compose --project-directory "\$here" "\$@"\); \}$/m, 'deploy.sh uses them too, from deploy/');
  assert.doesNotMatch(read('deploy.sh'), /secrets\.env"|\bcat\b.*secrets/, 'deploy.sh never reads the secrets');
  var smoke = read('smoke.sh');
  assert.match(smoke, /-f "\$here\/compose\.traefik\.yml"/);
  assert.match(smoke, /config --quiet/);
  assert.match(smoke, /traefik:v3\.6\.\d+@sha256:[0-9a-f]{64}/, 'the throwaway Traefik is pinned');
  assert.match(smoke, /--network host/);
  assert.match(smoke, /X-Forwarded-For/, 'it checks a forged client address gets round no rate limit');
  // The runner's ports 80 and 443 may be taken (W-ci443): Caddy and the throwaway Traefik listen
  // on free high ports the script picks, every curl goes there, and the default config is still
  // checked to publish 80 and 443.
  assert.match(smoke, /^export WRITE_ON_HTTP_PORT="?\$\(free_port\)"? WRITE_ON_HTTPS_PORT="?\$\(free_port\)"?$/m);
  assert.match(smoke, /--entrypoints\.websecure\.address=:"?\$WRITE_ON_HTTPS_PORT"?/);
  assert.doesNotMatch(smoke, /address=:443\b/);
  assert.match(smoke, /^https\(\) \{ curl --connect-to "localhost:443:localhost:\$WRITE_ON_HTTPS_PORT" "\$@"; \}$/m,
    'https() reaches https://localhost on the chosen port, keeping the name, certificate and Origin the app expects');
  smoke.split('\n').forEach(function (l) {
    assert.doesNotMatch(l, /\bcurl\b.*https:\/\/localhost/, 'every request to the app goes through https(): ' + l.trim());
  });
  assert.match(smoke, /published 80 and 443/, 'it checks production still publishes 80 and 443');
  assert.match(fs.readFileSync(path.join(ROOT, '.github/workflows/checks.yml'), 'utf8'), /run: sh deploy\/smoke\.sh/);
});

test('the runbook prepares MUAM\'s KVM4 behind its Traefik, and never the build server or the KVM2', function () {
  var runbook = read('RUNBOOK.md');
  ['Prepare the KVM4', 'deploy', 'traefik-traefik-1', 'docker inspect', 'NetworkMode', 'entrypoint', 'certresolver',
    'COMPOSE_FILE=compose.yaml:compose.traefik.yml', 'compose.traefik-network.yml', 'WRITE_ON_ENTRYPOINT', 'WRITE_ON_CERTRESOLVER',
    'WRITE_ON_TRAEFIK_NETWORK', 'muam-build', 'KVM2', 'Uptime Kuma', '/api/health', 'docker logs traefik-traefik-1',
    'Caddy', 'Install Docker'].forEach(function (s) {
    assert.ok(runbook.indexOf(s) !== -1, 'the runbook says ' + s);
  });
  assert.doesNotMatch(runbook, /CX22|Hetzner Cloud|KVM 1\b|hPanel's firewall|adduser deploy/, 'no new server');
  var adr = fs.readFileSync(path.join(ROOT, 'docs/adr/0006-a-hosted-multi-user-write-on.md'), 'utf8');
  assert.match(adr, /\*\*Amended \d+ December 2026[^*]*\*\*[^\n]*KVM4[^\n]*Traefik/, 'ADR 0006 records the change, dated');
});

test('the runbook copies backups off-site to a sub-account of the existing Storage Box, keyed in root\'s SSH config', function () {
  var runbook = read('RUNBOOK.md');
  ['sub-account', 'base directory', 'External reachability', 'SSH support',
    "ssh-keygen -t ed25519 -N '' -C write_on-backups -f /root/.ssh/write_on_storagebox", '/root/.ssh/config',
    'Host <main>.your-storagebox.de', 'User <sub>', 'Port 23', 'IdentityFile /root/.ssh/write_on_storagebox', 'IdentitiesOnly yes',
    'ssh-copy-id -s', 'ED25519', 'fingerprint', 'OFFSITE="rsync:<sub>@<main>.your-storagebox.de:backups/"',
    'OFFSITE="rclone:'].forEach(function (s) {
    assert.ok(runbook.indexOf(s) !== -1, 'the runbook says ' + s);
  });
  assert.doesNotMatch(runbook, /order a \*\*Storage Box\*\*|BX11|\/root\/\.ssh\/id_ed25519/, 'no new box and no general-purpose key');
  // backup.sh reaches the box with `ssh -p`, leaving the key to the Host entry.
  var backup = read('backup.sh');
  assert.match(backup, /^OFFSITE_SSH_PORT=23$/m);
  assert.match(backup, /rsync -a -e "ssh -p \$OFFSITE_SSH_PORT" "\$backups\/" "\$\{OFFSITE#rsync:\}"/);
});

// Writers' subdomains (issue #175, SD2; docs/adr/0029): the server's pages settings come from
// deploy/.env through the Traefik overlay, and Traefik's HTTP provider reads the writers' hosts
// from port 8081 on drafti.ng's own network. That port is never public: `expose` only in the
// overlay, no Traefik label names it, and for a Traefik on the host network a third overlay
// publishes it on 127.0.0.1 alone.
test('the Traefik overlay passes the pages settings from .env and exposes the provider port, publishing nothing', function () {
  var overlay = read('compose.traefik.yml');
  var server = block(overlay, 'server', '  ');
  ['WRITE_ON_PAGES_DOMAIN: ${WRITE_ON_PAGES_DOMAIN:-}',
    'WRITE_ON_PAGES_MODE: ${WRITE_ON_PAGES_MODE:-per-host}',
    'WRITE_ON_PAGES_ENTRYPOINT: ${WRITE_ON_PAGES_ENTRYPOINT:-${WRITE_ON_ENTRYPOINT:-websecure}}',
    'WRITE_ON_PAGES_RESOLVER: ${WRITE_ON_PAGES_RESOLVER:-${WRITE_ON_CERTRESOLVER:-letsencrypt}}',
    // Only with a pages domain: the server refuses a provider port without one.
    'WRITE_ON_PROVIDER_PORT: ${WRITE_ON_PAGES_DOMAIN:+8081}'].forEach(function (line) {
    assert.ok(server.indexOf('      ' + line + '\n') !== -1, 'the server is given ' + line);
  });
  assert.match(server, /expose:\n\s+- "8081"$/m, 'the provider port is exposed to the network only');
  assert.doesNotMatch(overlay, /ports:/, 'nothing is published on the host');
  overlay.split('\n').filter(function (l) { return /traefik\./.test(l); }).forEach(function (l) {
    assert.doesNotMatch(l, /8081/, 'no Traefik label names the provider port: ' + l.trim());
  });
  assert.doesNotMatch(read('compose.traefik-network.yml'), /8081|ports:/);
});

test('for a Traefik on the host network, an overlay publishes the provider on 127.0.0.1 alone', function () {
  var overlay = read('compose.traefik-host.yml');
  var ports = overlay.match(/^\s+- "[^"]*"$/gm);
  assert.deepEqual(ports.map(function (l) { return l.trim(); }), ['- "127.0.0.1:${WRITE_ON_PROVIDER_HOST_PORT:-8081}:8081"']);
  assert.doesNotMatch(overlay, /0\.0\.0\.0|\[::\]|traefik\.(enable|http)|image:|build:/);
  assert.match(block(overlay, 'server', '  '), /^ {4}ports:$/m);
});

test('the env example names the pages settings, off until the domain is set', function () {
  var env = read('env.example');
  ['WRITE_ON_PAGES_DOMAIN', 'WRITE_ON_PAGES_MODE', 'WRITE_ON_PAGES_ENTRYPOINT', 'WRITE_ON_PAGES_RESOLVER', 'compose.traefik-host.yml'].forEach(function (s) {
    assert.ok(env.indexOf(s) !== -1, 'env.example names ' + s);
  });
  assert.doesNotMatch(env, /^WRITE_ON_PAGES_DOMAIN=/m, 'off by default');
});

// 29 December 2026: the hosted app moved from keepwriti.ng to drafti.ng. The runbook and the example
// settings name the new domain, say how a domain is changed and what that costs, and keep no copy
// of the settings inside the checkout, where it would stop the next `deploy.sh upgrade`.
test('the runbook and the example settings name drafti.ng, and say how the domain is changed', function () {
  var runbook = read('RUNBOOK.md');
  assert.match(read('env.example'), /^WRITE_ON_DOMAIN=drafti\.ng$/m, 'the example settings');
  assert.ok(read('env.example').indexOf('keepwriti') === -1, 'and nowhere the old one');
  var start = runbook.indexOf('## 15. Changing the domain');
  assert.ok(start !== -1, 'the runbook has the section');
  var section = runbook.slice(start, runbook.indexOf('\n## ', start + 1));
  assert.ok(runbook.replace(section, '').split('keepwriti.ng').length - 1 <= 1, 'outside it the old domain is named once, as history');
  ['recovery code', 'passkey', 'deploy.sh backup', '/etc/write_on/env.before-', "sed -i -E 's/^(WRITE_ON_DOMAIN|WRITE_ON_PAGES_DOMAIN)=", 'docker compose up -d',
    '"origin"', 'deploy.sh status', 'Undo', 'Uptime Kuma', '404'].forEach(function (s) {
    assert.ok(section.indexOf(s) !== -1, 'the section says ' + s);
  });
  assert.ok(!/cp \.env \.env\./.test(runbook), 'no copy of the settings is kept in deploy/: an untracked file there stops the next upgrade');
});

test('the runbook turns on writers\' subdomains by hand, each step with its check and its undo', function () {
  var runbook = read('RUNBOOK.md');
  var start = runbook.indexOf('## 14. Writers\' subdomains');
  assert.ok(start !== -1, 'the runbook has the section');
  var section = runbook.slice(start, runbook.indexOf('\n## ', start + 1));
  ['*.drafti.ng', 'A', 'AAAA', 'dig +short A jane.drafti.ng', 'traefik version', 'NetworkMode',
    '--providers.http.endpoint=http://127.0.0.1:8081/traefik', '--providers.http.endpoint=http://write_on-server-1:8081/traefik',
    '--providers.http.pollInterval=30s', 'compose.traefik-host.yml', 'acme.json', 'com.docker.compose.project.working_dir',
    'WRITE_ON_PAGES_DOMAIN=drafti.ng', 'curl -v https://', '/@', '301', 'http://<KVM4 IPv4>:8081/traefik',
    'Undo', 'WRITE_ON_PAGES_MODE=wildcard', 'Cloudflare', 'Gandi', 'Dynadot', 'dnsChallenge', '50', 'docs/adr/0029'].forEach(function (s) {
    assert.ok(section.indexOf(s) !== -1, 'the section says ' + s);
  });
  assert.doesNotMatch(section, /0\.0\.0\.0:8081|traefik\.http\.[^\n]*8081/, 'never the provider port in public');
});

test('the smoke test turns subdomains on behind Traefik: a writer\'s host serves the page, /@name 301s there, and the provider is not public', function () {
  var smoke = read('smoke.sh');
  ['WRITE_ON_PAGES_DOMAIN=localhost', 'compose.traefik-host.yml', '--providers.http.endpoint=http://127.0.0.1:',
    'jane.localhost', '/@jane/settling-in', '301', '/traefik', 'write_on_smoke_default'].forEach(function (s) {
    assert.ok(smoke.indexOf(s) !== -1, 'smoke.sh has ' + s);
  });
  assert.match(smoke, /^writer\(\) \{ curl --connect-to "jane\.localhost:443:localhost:\$WRITE_ON_HTTPS_PORT" "\$@"; \}$/m);
});
