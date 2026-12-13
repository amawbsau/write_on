'use strict';

// The one-command upgrade (deploy/upgrade.sh; deploy/RUNBOOK.md, step 12; slice W10), run as the
// owner runs it, without a server: git is real, against a local "origin" with commits to bring
// in; `docker`, `curl`, `id` and `sleep` are stubs on PATH (tests/fixtures/upgrade-stubs/), told
// what to answer by STUB_* settings, and writing each call they get to a log the tests read. The
// real deploy/backup.sh runs too, through the stub docker, which makes the backup file.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var childProcess = require('node:child_process');

var ROOT = path.resolve(__dirname, '..');
var STUBS = path.join(__dirname, 'fixtures', 'upgrade-stubs');

function git(dir, args) {
  return childProcess.execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false'].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** Commits a new write_on.html to the origin: the upgrade brings it in. */
function newCommit(fx, subject, page) {
  fs.writeFileSync(path.join(fx.seed, 'write_on.html'), page);
  git(fx.seed, ['commit', '-qam', subject]);
  git(fx.seed, ['push', '-q', 'origin', 'main']);
}

/** An origin, the owner's checkout of it (as /opt/write_on) with deploy/.env, and a backups folder. */
function fixture() {
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-upgrade-'));
  var fx = { root: root, origin: path.join(root, 'origin.git'), seed: path.join(root, 'seed'), repo: path.join(root, 'opt', 'write_on'), backups: path.join(root, 'backups'), log: path.join(root, 'calls.log') };
  childProcess.execFileSync('git', ['init', '-q', '--bare', '-b', 'main', fx.origin]);
  childProcess.execFileSync('git', ['clone', '-q', fx.origin, fx.seed], { stdio: 'ignore' });
  fs.mkdirSync(path.join(fx.seed, 'deploy'));
  ['upgrade.sh', 'backup.sh'].forEach(function (name) { fs.copyFileSync(path.join(ROOT, 'deploy', name), path.join(fx.seed, 'deploy', name)); });
  fs.writeFileSync(path.join(fx.seed, '.gitignore'), 'deploy/.env\n');
  fs.writeFileSync(path.join(fx.seed, 'write_on.html'), '<!doctype html><title>Write_On</title>first\n');
  git(fx.seed, ['add', '-A']);
  git(fx.seed, ['commit', '-qm', 'The first version']);
  git(fx.seed, ['push', '-q', 'origin', 'main']);
  fs.mkdirSync(path.dirname(fx.repo), { recursive: true });
  childProcess.execFileSync('git', ['clone', '-q', fx.origin, fx.repo], { stdio: 'ignore' });
  fs.writeFileSync(path.join(fx.repo, 'deploy', '.env'), 'WRITE_ON_DOMAIN=write.example\nCOMPOSE_FILE=compose.yaml:compose.traefik.yml\n');
  fs.mkdirSync(fx.backups);
  fx.first = git(fx.repo, ['rev-parse', 'HEAD']);
  return fx;
}

/** Runs the script as `sudo sh /opt/write_on/deploy/upgrade.sh <args>`: { code, out, calls }. */
function upgrade(fx, args, stubs) {
  fs.writeFileSync(fx.log, '');
  var env = Object.assign({}, process.env, {
    PATH: STUBS + path.delimiter + process.env.PATH,
    STUB_LOG: fx.log,
    STUB_PAGE: path.join(fx.repo, 'write_on.html'),
    WRITE_ON_BACKUPS: fx.backups,
    WRITE_ON_BACKUP_CONF: path.join(fx.root, 'no-backup.conf')
  }, stubs || {});
  delete env.WRITE_ON_DOMAIN;
  var run = childProcess.spawnSync('sh', ['-c', 'sh "$0" "$@" 2>&1 </dev/null', path.join(fx.repo, 'deploy', 'upgrade.sh')].concat(args), { env: env, encoding: 'utf8' });
  return { code: run.status, out: run.stdout, calls: fs.readFileSync(fx.log, 'utf8') };
}

function head(fx) {
  return git(fx.repo, ['rev-parse', 'HEAD']);
}

test('an upgrade backs up, pulls, rebuilds, restarts and checks each step, saying so', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', '<!doctype html><title>Write_On</title>second\n');
  newCommit(fx, 'Account settings', '<!doctype html><title>Write_On</title>third\n');
  var run = upgrade(fx, []);
  assert.equal(run.code, 0, run.out);
  var now = head(fx);
  assert.notEqual(now, fx.first);
  assert.equal(now, git(fx.seed, ['rev-parse', 'HEAD']), 'the checkout is at the newest commit');
  var backup = fs.readdirSync(fx.backups);
  assert.equal(backup.length, 1);
  [/^1\. Checks$/m, /✓ Run as root/, /✓ .*opt\/write_on has no local changes/, /✓ The server is running and healthy/,
    new RegExp('✓ Now at ' + fx.first.slice(0, 7) + ' The first version'), /✓ Domain: write\.example/,
    /^2\. Back up$/m, new RegExp('✓ New backup: ' + backup[0] + ' \\(13 bytes\\)'), /Off-site copy: not set up/,
    new RegExp('✓ ' + backup[0].replace('.', '\\.') + ' opens with backup key "b1"'),
    /^3\. Get the latest code$/m, /Read aloud/, /Account settings/, new RegExp('✓ ' + fx.first.slice(0, 7) + ' → ' + now.slice(0, 7)),
    /^4\. Rebuild and restart$/m, /✓ server is running the image just built/, /✓ pdf is running the image just built/,
    /^5\. Check it worked$/m, /✓ https:\/\/write\.example\/api\/health answers ok \(version 1\.2\.3\)/, /✓ The server logged "listening" after the restart/,
    /✓ The page at https:\/\/write\.example\/ is the committed write_on\.html/, /✓ https:\/\/write\.example\/api\/session answers 200/,
    /^6\. Tidy$/m, /✓ Removed unused images: 1\.2GB freed/, /Upgrade complete\.\n$/].forEach(function (line) {
    assert.match(run.out, line);
  });
  assert.match(run.calls, /^docker compose --project-directory \S+\/deploy up -d --build$/m, 'no -f: deploy/.env names the files');
  assert.doesNotMatch(run.calls, /^docker compose .* -f /m);
  assert.match(run.calls, /^docker image prune -f$/m);
});

test('with nothing new it says so and stops, having backed up; --force rebuilds anyway', function () {
  var fx = fixture();
  var run = upgrade(fx, []);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /✓ New backup: /);
  assert.match(run.out, /Nothing to upgrade: already at [0-9a-f]{7} The first version/);
  assert.doesNotMatch(run.calls, /up -d --build/);
  var forced = upgrade(fx, ['--force']);
  assert.equal(forced.code, 0, forced.out);
  assert.match(forced.calls, /up -d --build/);
  assert.match(forced.out, /Upgrade complete\.\n$/);
});

test('local changes stop it before anything changes, and are listed', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  fs.writeFileSync(path.join(fx.repo, 'write_on.html'), 'edited on the server\n');
  var run = upgrade(fx, []);
  assert.equal(run.code, 1);
  assert.match(run.out, /✗ .*opt\/write_on has local changes/);
  assert.match(run.out, / M write_on\.html/);
  assert.doesNotMatch(run.calls, /backup\.js|up -d/);
  assert.equal(head(fx), fx.first);
  assert.deepEqual(fs.readdirSync(fx.backups), []);
});

test('it must run as root, on a server running and healthy now', function () {
  var fx = fixture();
  var notRoot = upgrade(fx, [], { STUB_UID: '1000' });
  assert.equal(notRoot.code, 1);
  assert.match(notRoot.out, /✗ Not run as root/);
  assert.match(notRoot.out, /sudo sh .*\/deploy\/upgrade\.sh/);
  var unhealthy = upgrade(fx, [], { STUB_STATE: 'running unhealthy' });
  assert.equal(unhealthy.code, 1);
  assert.match(unhealthy.out, /✗ The server isn't running and healthy now \(running unhealthy\)/);
  assert.doesNotMatch(unhealthy.calls, /backup\.js/);
});

test('a backup that is missing, empty or does not open stops it before the code changes', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var missing = upgrade(fx, [], { STUB_BACKUP: 'none' });
  assert.equal(missing.code, 1);
  assert.match(missing.out, /✗ No new backup in /);
  var empty = upgrade(fx, [], { STUB_BACKUP: 'empty' });
  assert.equal(empty.code, 1);
  assert.match(empty.out, /✗ The new backup write_on-\S+\.wob is empty/);
  var failed = upgrade(fx, [], { STUB_BACKUP: 'fail' });
  assert.equal(failed.code, 1);
  assert.match(failed.out, /WRITE_ON_BACKUP_KEYS must be set/);
  assert.match(failed.out, /✗ The backup failed/);
  var unopened = upgrade(fx, [], { STUB_CHECK: 'bad' });
  assert.equal(unopened.code, 1);
  assert.match(unopened.out, /✗ The new backup doesn't open: The backup could not be opened/);
  [missing, empty, failed, unopened].forEach(function (run) {
    assert.match(run.out, /Nothing has changed/);
    assert.doesNotMatch(run.calls, /up -d|fetch/);
  });
  assert.equal(head(fx), fx.first);
});

test('a server too old to check a backup says so and carries on', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var run = upgrade(fx, [], { STUB_CHECK: 'old' });
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /The running server can't check a backup opens yet/);
});

test('a failing health check prints the way back, and --rollback takes it', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var run = upgrade(fx, [], { STUB_HEALTH: 'fail' });
  assert.equal(run.code, 1);
  var backup = fs.readdirSync(fx.backups)[0];
  assert.match(run.out, /✗ https:\/\/write\.example\/api\/health didn't answer ok within 120 seconds/);
  assert.match(run.out, new RegExp('sudo git -C \\S+/opt/write_on checkout ' + fx.first));
  assert.match(run.out, /sudo docker compose up -d --build/);
  assert.match(run.out, new RegExp('restore\\.js /backups/' + backup.replace('.', '\\.') + ' --replace'));
  assert.match(run.out, new RegExp('sudo sh \\S+/deploy/upgrade\\.sh --rollback ' + fx.first));
  assert.doesNotMatch(run.calls, /restore\.js \S+ --replace/, 'the database is never restored without asking');

  var back = upgrade(fx, ['--rollback', fx.first]);
  assert.equal(back.code, 0, back.out);
  assert.equal(head(fx), fx.first);
  assert.match(back.calls, /up -d --build/);
  assert.match(back.out, /Rolled back to [0-9a-f]{7} The first version/);
  assert.doesNotMatch(back.calls, /restore\.js \S+ --replace/);

  // The next upgrade comes back to main from where the rollback left the checkout.
  var again = upgrade(fx, []);
  assert.equal(again.code, 0, again.out);
  assert.equal(head(fx), git(fx.seed, ['rev-parse', 'HEAD']));
  assert.match(git(fx.repo, ['symbolic-ref', '--short', 'HEAD']), /^main$/);
});

test('a page that differs from the committed write_on.html, or a failed build, is a failure with the way back', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var stale = path.join(fx.root, 'stale.html');
  fs.writeFileSync(stale, 'an older page\n');
  var page = upgrade(fx, [], { STUB_PAGE: stale });
  assert.equal(page.code, 1);
  assert.match(page.out, /✗ The page at https:\/\/write\.example\/ isn't the committed write_on\.html/);
  assert.match(page.out, /--rollback /);
  var fx2 = fixture();
  newCommit(fx2, 'Read aloud', 'second\n');
  var build = upgrade(fx2, [], { STUB_UP: 'fail' });
  assert.equal(build.code, 1);
  assert.match(build.out, /✗ The rebuild or restart failed/);
  assert.match(build.out, /--rollback /);
});

test('--dry-run checks, fetches and lists what would change, and changes nothing', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var run = upgrade(fx, ['--dry-run']);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /^1\. Checks$/m);
  assert.match(run.out, /Read aloud/);
  assert.match(run.out, /Nothing was changed \(--dry-run\)/);
  assert.doesNotMatch(run.calls, /backup\.js|up -d|prune/);
  assert.equal(head(fx), fx.first);
  assert.deepEqual(fs.readdirSync(fx.backups), []);
});

test('--help says what it does; an unknown option is refused', function () {
  var fx = fixture();
  var help = upgrade(fx, ['--help']);
  assert.equal(help.code, 0);
  assert.match(help.out, /^Usage: sudo sh \/opt\/write_on\/deploy\/upgrade\.sh/);
  ['--dry-run', '--force', '--rollback <commit>'].forEach(function (o) { assert.ok(help.out.indexOf(o) !== -1, o); });
  assert.equal(help.calls, '');
  var bad = upgrade(fx, ['--now']);
  assert.equal(bad.code, 2);
  assert.match(bad.out, /Unknown option: --now/);
});
