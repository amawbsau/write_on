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
  var froms = read('Dockerfile').match(/^FROM .*$/gm);
  var images = read('compose.yaml').match(/^\s+image: .*$/gm).filter(function (l) { return !/write_on-server:local/.test(l); });
  froms.concat(images).forEach(function (line) {
    assert.match(line, /(node|caddy):\d+\.\d+\.\d+-[a-z-]+@sha256:[0-9a-f]{64}$/, line.trim());
  });
  assert.equal(froms.length, 1);
  assert.equal(images.length, 1);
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
  assert.match(caddy, /"443:443"/);
  assert.match(caddy, /condition: service_healthy/);
  assert.match(read('Caddyfile'), /reverse_proxy server:8080/);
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
  ['make-secrets.sh', 'backup.sh', 'smoke.sh'].forEach(function (name) {
    var text = read(name);
    assert.match(text, /^#!\/bin\/sh\n/, name);
    assert.match(text, /^set -eu$/m, name);
  });
});

test('the runbook covers each step the owner takes, with the commands the server provides', function () {
  var runbook = read('RUNBOOK.md');
  ['Dynadot', 'DNS', 'Install Docker', 'make-secrets.sh', 'docker compose up -d --build', '"listening"', '"drafts":"sealed"',
    'node invite.js --admin', 'node backup.js', 'node restore.js', 'node rekey.js', 'backup.sh', 'Storage Box', 'S3-compatible',
    'rclone', 'rsync', 'password manager', 'Upgrading', 'Rotating', 'Deleted accounts and backups', 'If something breaks'].forEach(function (s) {
    assert.ok(runbook.indexOf(s) !== -1, 'the runbook says ' + s);
  });
  ['server/backup.js', 'server/restore.js', 'server/invite.js', 'server/rekey.js'].forEach(function (f) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  });
});

// The owner's hosting (issue #23, slice W7b): a Hostinger KVM 1 of its own, not MUAM's KVM 4,
// whose Traefik holds ports 80 and 443; off-site copies on a sub-account of MUAM's existing
// Hetzner Storage Box, reached through a Host entry in root's SSH config.
test('the runbook creates the server the owner chose: a Hostinger KVM 1 with a deploy user and no root or password log-in', function () {
  var runbook = read('RUNBOOK.md');
  ['Hostinger', 'KVM 1', 'hPanel', 'Ubuntu 24.04', '`write-on`', 'TCP 22', 'TCP 80', 'TCP 443', 'UDP 443', 'KVM 4', 'Traefik',
    'adduser deploy', 'usermod -aG sudo deploy', 'ssh deploy@', '/etc/ssh/sshd_config.d/00-write-on.conf',
    'PermitRootLogin no', 'PasswordAuthentication no', 'sshd -t'].forEach(function (s) {
    assert.ok(runbook.indexOf(s) !== -1, 'the runbook says ' + s);
  });
  assert.ok(runbook.indexOf('ssh deploy@') < runbook.indexOf('PermitRootLogin no'), 'it checks deploy can log in before turning root log-in off');
  assert.doesNotMatch(runbook, /CX22|Hetzner Cloud/, 'the old server choice is gone');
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
