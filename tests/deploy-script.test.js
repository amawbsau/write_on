'use strict';

// The owner's everyday commands (deploy/deploy.sh: upgrade, status, backup, rollback, logs, help;
// deploy/RUNBOOK.md, "Everyday commands" and step 12; slice W10), run as the owner runs them,
// without a server: git is real, against a local "origin" with commits to bring in; `docker`,
// `curl`, `rsync`, `id` and `sleep` are stubs on PATH (tests/fixtures/deploy-stubs/), told what to
// answer by STUB_* settings, and writing each call they get to a log the tests read. The real
// deploy/backup.sh runs too, through the stub docker, which makes the backup file.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var childProcess = require('node:child_process');

var ROOT = path.resolve(__dirname, '..');
var STUBS = path.join(__dirname, 'fixtures', 'deploy-stubs');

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
  var root = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-deploy-'));
  var fx = { root: root, origin: path.join(root, 'origin.git'), seed: path.join(root, 'seed'), repo: path.join(root, 'opt', 'write_on'), backups: path.join(root, 'backups'), log: path.join(root, 'calls.log') };
  childProcess.execFileSync('git', ['init', '-q', '--bare', '-b', 'main', fx.origin]);
  childProcess.execFileSync('git', ['clone', '-q', fx.origin, fx.seed], { stdio: 'ignore' });
  fs.mkdirSync(path.join(fx.seed, 'deploy'));
  ['deploy.sh', 'backup.sh'].forEach(function (name) { fs.copyFileSync(path.join(ROOT, 'deploy', name), path.join(fx.seed, 'deploy', name)); });
  ['compose.yaml', 'compose.traefik.yml'].forEach(function (name) { fs.writeFileSync(path.join(fx.seed, 'deploy', name), 'services: {}\n'); });
  fs.writeFileSync(path.join(fx.seed, '.gitignore'), 'deploy/.env\n');
  fs.mkdirSync(path.join(fx.seed, 'server'));
  fs.writeFileSync(path.join(fx.seed, 'server', 'pictures.js'), '// a server that reads versions sharing their pictures\n');
  fs.writeFileSync(path.join(fx.seed, 'write_on.html'), '<!doctype html><title>Write_On</title>first\n');
  git(fx.seed, ['add', '-A']);
  git(fx.seed, ['commit', '-qm', 'The first version']);
  git(fx.seed, ['push', '-q', 'origin', 'main']);
  fs.mkdirSync(path.dirname(fx.repo), { recursive: true });
  childProcess.execFileSync('git', ['clone', '-q', fx.origin, fx.repo], { stdio: 'ignore' });
  fs.writeFileSync(path.join(fx.repo, 'deploy', '.env'), 'WRITE_ON_DOMAIN=write.example\nCOMPOSE_FILE=compose.yaml:compose.traefik.yml\n');
  fs.mkdirSync(fx.backups);
  fx.cwd = path.join(root, 'root-home');
  fs.mkdirSync(fx.cwd);
  fx.first = git(fx.repo, ['rev-parse', 'HEAD']);
  return fx;
}

/** The environment the scripts run in: the stubs first on PATH, told what to answer. */
function stubEnv(fx, stubs) {
  var env = Object.assign({}, process.env, {
    PATH: STUBS + path.delimiter + process.env.PATH,
    STUB_LOG: fx.log,
    STUB_PAGE: path.join(fx.repo, 'write_on.html'),
    WRITE_ON_BACKUPS: fx.backups,
    WRITE_ON_BACKUP_CONF: fx.conf || path.join(fx.root, 'no-backup.conf')
  }, stubs || {});
  delete env.WRITE_ON_DOMAIN;
  delete env.COMPOSE_FILE;
  return env;
}

/** Runs `sh <script> <args>` from fx.cwd (root's home, as cron does, unless set): { code, out, calls }. */
function runScript(fx, script, args, stubs) {
  fs.writeFileSync(fx.log, '');
  fs.rmSync(fx.log + '.d', { recursive: true, force: true });
  var run = childProcess.spawnSync('sh', ['-c', 'sh "$0" "$@" 2>&1 </dev/null', path.join(fx.repo, 'deploy', script)].concat(args), { env: stubEnv(fx, stubs), cwd: fx.cwd, encoding: 'utf8' });
  return { code: run.status, out: run.stdout, calls: fs.readFileSync(fx.log, 'utf8') };
}

/** Runs the script as `sudo sh /opt/write_on/deploy/deploy.sh <args>`, from another folder. */
function deploy(fx, args, stubs) {
  return runScript(fx, 'deploy.sh', args, stubs);
}

function upgrade(fx, args, stubs) {
  return deploy(fx, ['upgrade'].concat(args), stubs);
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
  assert.match(notRoot.out, /sudo sh .*\/deploy\/deploy\.sh upgrade/);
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

test('a failing health check prints the way back, and rollback takes it', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var run = upgrade(fx, [], { STUB_HEALTH: 'fail' });
  assert.equal(run.code, 1);
  var backup = fs.readdirSync(fx.backups)[0];
  assert.match(run.out, /✗ https:\/\/write\.example\/api\/health didn't answer ok within 120 seconds/);
  assert.match(run.out, new RegExp('sudo git -C \\S+/opt/write_on checkout ' + fx.first));
  assert.match(run.out, /sudo docker compose up -d --build/);
  assert.match(run.out, new RegExp('restore\\.js /backups/' + backup.replace('.', '\\.') + ' --replace'));
  assert.match(run.out, new RegExp('sudo sh \\S+/deploy/deploy\\.sh rollback ' + fx.first));
  assert.doesNotMatch(run.calls, /restore\.js \S+ --replace/, 'the database is never restored without asking');

  var back = deploy(fx, ['rollback', fx.first]);
  assert.equal(back.code, 0, back.out);
  assert.equal(head(fx), fx.first);
  assert.match(back.calls, /up -d --build/);
  assert.match(back.out, /Rolled back to [0-9a-f]{7} The first version/);
  assert.match(back.out, /✓ The page at https:\/\/write\.example\/ is the committed write_on\.html/);
  assert.match(back.out, new RegExp('restore the newest backup:[\\s\\S]*restore\\.js /backups/' + backup.replace('.', '\\.') + ' --replace'));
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
  assert.match(page.out, /deploy\.sh rollback /);
  var fx2 = fixture();
  newCommit(fx2, 'Read aloud', 'second\n');
  var build = upgrade(fx2, [], { STUB_UP: 'fail' });
  assert.equal(build.code, 1);
  assert.match(build.out, /✗ The rebuild or restart failed/);
  assert.match(build.out, /deploy\.sh rollback /);
});

test('a cached rebuild with new image ids and the same content, recreating nothing, passes', function () {
  // The owner's server (slice W10c): Docker gave a rebuild that changed nothing new image ids, so
  // the tags no longer named the containers' images, and Compose rightly recreated nothing.
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  fs.writeFileSync(path.join(fx.backups, 'write_on-20261213T031700Z.wob'), 'last night\'s');
  var run = upgrade(fx, [], { STUB_IMAGES: 'rebuilt' });
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /✓ pdf is running the current build \(unchanged since the last start\)/);
  assert.match(run.out, /✓ server is running the current build \(unchanged since the last start\)/);
  assert.match(run.out, /✓ The server didn't need restarting \(its image is unchanged\)/);
  assert.match(run.out, /✓ https:\/\/write\.example\/api\/session answers 200/);
  assert.match(run.out, /Upgrade complete\.\n$/);
  assert.doesNotMatch(run.out, /✗/);
  assert.doesNotMatch(run.calls, /--force-recreate/);
  assert.match(run.calls, /^curl -s --max-time 10 --unix-socket \/var\/run\/docker\.sock http:\/\/docker\/images\/write_on-pdf:local\/json\?manifests=1$/m, 'the platform images, from Docker\'s API');
  var forced = upgrade(fx, ['--force'], { STUB_IMAGES: 'rebuilt' });
  assert.equal(forced.code, 0, forced.out);
  assert.match(forced.out, /✓ The server didn't need restarting/);
});

test('a container left on an older image is recreated once, then checked again', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var run = upgrade(fx, [], { STUB_IMAGES: 'stale' });
  assert.equal(run.code, 0, run.out);
  ['pdf', 'server'].forEach(function (service) {
    assert.match(run.out, new RegExp('• ' + service + ' was running an older image: recreating it'));
    assert.match(run.out, new RegExp('✓ ' + service + ' is running the image just built'));
    assert.equal(run.calls.split('\n').filter(function (line) { return /up -d --no-deps --force-recreate /.test(line) && line.endsWith(' ' + service); }).length, 1, service + ' recreated once');
  });
  assert.match(run.out, /✓ The server logged "listening" after the restart/);
  assert.match(run.out, /Upgrade complete\.\n$/);
});

test('a container still on an older image after recreating it is a failure with the way back', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var run = upgrade(fx, [], { STUB_IMAGES: 'stuck' });
  assert.equal(run.code, 1);
  assert.match(run.out, /✗ pdf isn't running the image just built, even after recreating it: sudo docker compose ps says more\./);
  assert.match(run.out, /deploy\.sh rollback /);
  assert.match(run.out, new RegExp('sudo git -C \\S+/opt/write_on checkout ' + fx.first));
  assert.equal((run.calls.match(/--force-recreate pdf$/gm) || []).length, 1, 'recreated once only');
  assert.doesNotMatch(run.out, /^5\. Check it worked$/m);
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

test('help (and no command) lists the commands, one line each; an unknown command or option is refused', function () {
  var fx = fixture();
  [[], ['help'], ['--help']].forEach(function (args) {
    var help = deploy(fx, args);
    assert.equal(help.code, 0);
    assert.match(help.out, /^Usage: sudo sh \/opt\/write_on\/deploy\/deploy\.sh <command>/);
    ['upgrade [--force] [--dry-run]', 'status', 'backup', 'rollback <commit>', 'logs [n]', 'help'].forEach(function (c) {
      assert.match(help.out, new RegExp('^  ' + c.replace(/[[\]]/g, '\\$&') + ' ', 'm'), c);
    });
    assert.equal(help.calls, '');
  });
  var bad = deploy(fx, ['deploy']);
  assert.equal(bad.code, 2);
  assert.match(bad.out, /Unknown command: deploy/);
  var badOption = upgrade(fx, ['--now']);
  assert.equal(badOption.code, 2);
  assert.match(badOption.out, /Unknown option for upgrade: --now/);
  assert.equal(deploy(fx, ['rollback']).code, 2);
  assert.equal(deploy(fx, ['logs', 'many']).code, 2);
});

test('status checks everything and changes nothing, saying all is well', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  var backup = path.join(fx.backups, 'write_on-20261213T031700Z.wob');
  fs.writeFileSync(backup, 'sealed backup');
  fx.conf = path.join(fx.root, 'backup.conf');
  fs.writeFileSync(fx.conf, 'OFFSITE="rsync:u1-sub1@u1.your-storagebox.de:backups/"\n');
  fs.writeFileSync(path.join(fx.backups, '.last-offsite'), '');
  var run = deploy(fx, ['status'], { STUB_CADDY: '1' });
  assert.equal(run.code, 0, run.out);
  [/^1\. Code$/m, new RegExp('✓ Checked out: ' + fx.first.slice(0, 7) + ' The first version \\(branch main\\)'),
    /origin\/main has 1 newer commit\(s\): sudo sh \S+deploy\.sh upgrade brings them in/, /Read aloud/,
    /^2\. Containers$/m, /✓ pdf is running and healthy/, /✓ server is running and healthy/, /✓ caddy is running$/m,
    /^3\. The site$/m, /✓ https:\/\/write\.example\/api\/health answers ok/, /✓ The page at https:\/\/write\.example\/ is the committed write_on\.html/,
    /✓ https:\/\/write\.example\/api\/session answers 200/,
    /^4\. Backups$/m, /✓ Newest backup: write_on-20261213T031700Z\.wob \(13 bytes, 0 hours old\)/, /✓ Disk: [\d.]+ GB free of [\d.]+ GB/,
    /✓ Off-site copies: set up \(rsync to u1-sub1@u1\.your-storagebox\.de:backups\/\), the last 0 hours ago/, /All well\.\n$/].forEach(function (line) {
    assert.match(run.out, line);
  });
  assert.equal(head(fx), fx.first, 'the code is not pulled');
  assert.doesNotMatch(run.calls, /backup\.js|up -d|prune|restart|stop|rsync/, 'nothing is changed');
  assert.deepEqual(fs.readdirSync(fx.backups), ['.last-offsite', 'write_on-20261213T031700Z.wob']);
});

test('status reports each problem and carries on, then exits 1', function () {
  var fx = fixture();
  var backup = path.join(fx.backups, 'write_on-20261210T031700Z.wob');
  fs.writeFileSync(backup, 'sealed backup');
  var old = new Date(Date.now() - 50 * 3600 * 1000);
  fs.utimesSync(backup, old, old);
  var stale = path.join(fx.root, 'stale.html');
  fs.writeFileSync(stale, 'an older page\n');
  var run = deploy(fx, ['status'], { STUB_STATE_PDF: 'exited ', STUB_HEALTH: 'fail', STUB_PAGE: stale });
  assert.equal(run.code, 1);
  [/✓ Up to date with origin\/main/, /✗ pdf isn't running and healthy \(exited \)/, /✓ server is running and healthy/,
    /✗ https:\/\/write\.example\/api\/health didn't answer ok\./, /✗ The page at https:\/\/write\.example\/ isn't the committed write_on\.html/,
    /✓ https:\/\/write\.example\/api\/session answers 200/,
    /✗ The newest backup, write_on-20261210T031700Z\.wob, is 50 hours old: the nightly one hasn't run/,
    /• Off-site copies: not set up/, /4 problem\(s\) above\.\n$/].forEach(function (line) {
    assert.match(run.out, line);
  });
  fs.rmSync(backup);
  var none = deploy(fx, ['status']);
  assert.equal(none.code, 1);
  assert.match(none.out, /✗ No backup in /);
});

test('backup backs up on its own and confirms it, the off-site copy included', function () {
  var fx = fixture();
  fx.conf = path.join(fx.root, 'backup.conf');
  fs.writeFileSync(fx.conf, 'OFFSITE="rsync:u1-sub1@u1.your-storagebox.de:backups/"\n');
  var run = deploy(fx, ['backup']);
  assert.equal(run.code, 0, run.out);
  var made = fs.readdirSync(fx.backups).filter(function (n) { return /\.wob$/.test(n); });
  assert.equal(made.length, 1);
  assert.ok(fs.existsSync(path.join(fx.backups, '.last-offsite')), 'when the copy finished is noted');
  [/✓ Run as root/, new RegExp('✓ New backup: ' + made[0].replace('.', '\\.') + ' \\(13 bytes\\)'),
    /✓ Off-site copy: u1-sub1@u1\.your-storagebox\.de:backups\//, /opens with backup key "b1"/, /Backup complete: /].forEach(function (line) {
    assert.match(run.out, line);
  });
  assert.match(run.calls, /^rsync -a -e ssh -p 23 \S+\/ u1-sub1@u1\.your-storagebox\.de:backups\/$/m);
  assert.doesNotMatch(run.calls, /fetch|up -d/);
  var failed = deploy(fx, ['backup'], { STUB_BACKUP: 'none' });
  assert.equal(failed.code, 1);
  assert.match(failed.out, /✗ No new backup in /);
});

test('rollback refuses a commit that isn\'t there, and a failed check after it is a failure', function () {
  var fx = fixture();
  var missing = deploy(fx, ['rollback', 'abcdef1']);
  assert.equal(missing.code, 1);
  assert.match(missing.out, /✗ No commit abcdef1 in /);
  assert.doesNotMatch(missing.calls, /up -d/);
  var unhealthy = deploy(fx, ['rollback', fx.first], { STUB_HEALTH: 'fail' });
  assert.equal(unhealthy.code, 1);
  assert.match(unhealthy.out, /✗ https:\/\/write\.example\/api\/health didn't answer ok within 120 seconds/);
});

test('logs shows the last lines of the server\'s log, 100 unless given', function () {
  var fx = fixture();
  var some = deploy(fx, ['logs', '3']);
  assert.equal(some.code, 0, some.out);
  assert.equal(some.out, 'server-1  | log line 1\nserver-1  | log line 2\nserver-1  | log line 3\n');
  var all = deploy(fx, ['logs']);
  assert.equal(all.out.split('\n').filter(Boolean).length, 100);
  assert.match(all.calls, /logs --no-color --tail 100 server$/m);
});

test('the stub docker fails, as Compose does, on a relative COMPOSE_FILE from the wrong folder', function () {
  var fx = fixture();
  fs.writeFileSync(fx.log, '');
  var run = childProcess.spawnSync('docker', ['compose', '--project-directory', path.join(fx.repo, 'deploy'), 'config', '--services'], { env: stubEnv(fx), cwd: fx.cwd, encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /compose file "compose\.yaml" set by COMPOSE_FILE environment variable is invalid: stat \S+\/root-home\/compose\.yaml: no such file or directory/);
});

test('status, upgrade, backup and the nightly backup.sh work from any folder, with COMPOSE_FILE in deploy/.env', function () {
  // The owner ran `sudo sh /opt/write_on/deploy/deploy.sh upgrade --force` from /opt/write_on, and
  // cron runs backup.sh from root's home: Compose read COMPOSE_FILE from deploy/.env but looked
  // for compose.yaml in the folder it was run from (slice W10b).
  var fx = fixture();
  fs.writeFileSync(path.join(fx.root, 'backup-old.wob'), '');
  [fx.repo, fx.cwd].forEach(function (cwd) {
    fx.cwd = cwd;
    var status = deploy(fx, ['status']);
    assert.doesNotMatch(status.out, /is invalid/, status.out);
    assert.match(status.out, /✓ server is running and healthy/);
    var upgraded = upgrade(fx, ['--force']);
    assert.equal(upgraded.code, 0, upgraded.out);
    assert.match(upgraded.out, /✓ The server is running and healthy/);
    var backedUp = deploy(fx, ['backup']);
    assert.equal(backedUp.code, 0, backedUp.out);
    var nightly = runScript(fx, 'backup.sh', []);
    assert.equal(nightly.code, 0, nightly.out);
    assert.match(nightly.out, /Backed up to \/backups\/write_on-\S+\.wob/);
  });
});

test('status and upgrade say plainly that the nightly backup or its off-site copy has stopped', function () {
  var fx = fixture();
  newCommit(fx, 'Read aloud', 'second\n');
  fx.conf = path.join(fx.root, 'backup.conf');
  fs.writeFileSync(fx.conf, 'OFFSITE="rsync:u1-sub1@u1.your-storagebox.de:backups/"\n');
  var backup = path.join(fx.backups, 'write_on-20261210T031700Z.wob');
  fs.writeFileSync(backup, 'sealed backup');
  var unknown = deploy(fx, ['status']);
  assert.equal(unknown.code, 0, unknown.out);
  assert.match(unknown.out, /• Off-site copies: set up \(.*\); none has finished since this check was added/);
  var copied = path.join(fx.backups, '.last-offsite');
  fs.writeFileSync(copied, '');
  [[backup, 50], [copied, 74]].forEach(function (f) {
    var at = new Date(Date.now() - f[1] * 3600 * 1000);
    fs.utimesSync(f[0], at, at);
  });
  var status = deploy(fx, ['status']);
  assert.equal(status.code, 1);
  assert.match(status.out, /✗ The newest backup, \S+, is 50 hours old/);
  assert.match(status.out, /✗ The last off-site copy is 74 hours old\./);
  assert.match(status.out, /2 problem\(s\) above/);
  var run = upgrade(fx, []);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /^1\. Checks$[\s\S]*✗ The newest backup, \S+, is 50 hours old[\s\S]*^2\. Back up$/m);
  assert.match(run.out, /✗ Before this upgrade the newest backup was 50 hours old, and the last off-site copy was 74 hours old: the nightly backup needs looking at.*\nUpgrade complete\./);
  var well = deploy(fx, ['status']);
  assert.equal(well.code, 0, well.out);
});

test('going back to a server from before pictures were kept once puts them back first, or changes nothing', function () {
  var fx = fixture();
  git(fx.seed, ['rm', '-q', 'server/pictures.js']);
  git(fx.seed, ['commit', '-qm', 'As the server before']);
  git(fx.seed, ['push', '-q', 'origin', 'main']);
  assert.equal(upgrade(fx, []).code, 0);
  var before = head(fx);
  fs.mkdirSync(path.join(fx.seed, 'server'), { recursive: true });
  fs.writeFileSync(path.join(fx.seed, 'server', 'pictures.js'), '//\n');
  git(fx.seed, ['add', '-A']);
  newCommit(fx, 'Pictures kept once', 'second\n');
  var failing = upgrade(fx, [], { STUB_HEALTH: 'fail' });
  assert.match(failing.out, new RegExp('To go back to [^\\n]*\\n\\s+sudo sh \\S+/deploy\\.sh rollback ' + before));
  assert.doesNotMatch(failing.out, /sudo git -C \S+ checkout/, 'going back by hand would skip a step');
  var now = head(fx);
  assert.notEqual(now, before);
  var refused = deploy(fx, ['rollback', before], { STUB_UNDO: 'fail' });
  assert.equal(refused.code, 1);
  assert.match(refused.out, /✗ The pictures couldn't be put back: .*9000 MB free/);
  assert.match(refused.calls, /start server$/m);
  assert.doesNotMatch(refused.calls, /up -d/);
  assert.equal(head(fx), now, 'the code is not changed');
  var back = deploy(fx, ['rollback', before]);
  assert.equal(back.code, 0, back.out);
  assert.match(back.calls, /stop server\n[\s\S]*pictures\.js --undo\n[\s\S]*up -d --build/);
  assert.equal(head(fx), before);
  assert.match(back.out, /That server can't open backups made since pictures were kept once/);
  assert.doesNotMatch(back.out, /restore the newest backup/);
  var onward = upgrade(fx, []);
  assert.equal(onward.code, 0, onward.out);
  assert.doesNotMatch(deploy(fx, ['rollback', now]).calls, /pictures\.js/, 'a server that reads them needs nothing');
});
