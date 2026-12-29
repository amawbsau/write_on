'use strict';

// Publishing the Windows app (scripts/release.js, .github/workflows/release.yml, docs/RELEASING.md).
// GitHub is a stand-in throughout: nothing here reaches it.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var crypto = require('node:crypto');
var spawnSync = require('node:child_process').spawnSync;
var Policy = require('../scripts/page-policy.js');
var Release = require('../scripts/release.js');

var ROOT = path.resolve(__dirname, '..');
var COMMIT = 'a'.repeat(64);
var OTHER = 'b'.repeat(64);
var PAGE = Buffer.from('<!doctype html><title>Write_On é</title>' + Policy.meta() + '<script>start();</script>');
var PACKED = Buffer.from(Policy.byHash(PAGE.toString('utf8'))); // the page as scripts/build-win.js packs it
var NOTES = 'Get it.\n\n```\n@SHA256@\n```\n';
var ZIP = Buffer.from('the zip');

function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }

function refuses(fn, words) {
  assert.throws(fn, function (err) {
    assert.ok(err instanceof Release.Refusal, 'a refusal, not a fault: ' + err.stack);
    assert.match(err.message, words);
    return true;
  });
}

/** An app.asar as Electron's own tool makes it. */
async function asarOf(t, version, page) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-release-test-'));
  t.after(function () { fs.rmSync(dir, { recursive: true, force: true }); });
  var app = path.join(dir, 'app');
  fs.mkdirSync(path.join(app, 'electron'), { recursive: true });
  fs.writeFileSync(path.join(app, 'electron', 'main.js'), '// é main');
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ version: version }));
  fs.writeFileSync(path.join(app, 'write_on.html'), page);
  await require('@electron/asar').createPackage(app, path.join(dir, 'app.asar'));
  return fs.readFileSync(path.join(dir, 'app.asar'));
}

function windowsPush(over) {
  return Object.assign({ id: 7, run_number: 7, event: 'push', head_branch: 'main', head_sha: COMMIT, display_title: 'Merge', status: 'completed', conclusion: 'success', html_url: 'https://runs/7' }, over);
}

/** GitHub with everything in order for COMMIT; `over` replaces an answer or an edge. */
function standIn(asar, over) {
  var answers = Object.assign({
    'git/matching-refs/tags/v1.0.0': [{ ref: 'refs/tags/v1.0.0-old' }],
    'releases?per_page=100&page=1': [],
    checks: { workflow_runs: [{ id: 5, run_number: 5, event: 'push', head_branch: 'main', head_sha: COMMIT, status: 'completed', html_url: 'https://runs/5' }] },
    'actions/runs/5/jobs?per_page=100': { jobs: ['checks', 'journeys', 'deploy'].map(function (name) { return { name: name, conclusion: 'success' }; }) },
    'actions/workflows/windows.yml/runs?branch=main&per_page=100': { workflow_runs: [windowsPush()] },
    'actions/runs/7/artifacts?per_page=100': { artifacts: [{ id: 9, name: 'Write_On-win32-x64.zip', expired: false, digest: 'sha256:' + sha256(ZIP), created_at: '2026-12-26T10:00:00Z' }] }
  }, over && over.answers);
  var edge = {
    calls: [],
    uploaded: null,
    api: function (url, request) {
      if (request) {
        edge.calls.push({ url: url, method: request.method, body: request.body });
        return request.method === 'POST' ? { id: 3 } : { html_url: 'https://releases/v1.0.0', draft: false };
      }
      var key = /^actions\/workflows\/checks\.yml\/runs\?/.test(url) ? 'checks' : url;
      assert.ok(key in answers, 'an address GitHub was not expected to be asked: ' + url);
      return answers[key];
    },
    download: function (url, name) { assert.equal(url, 'actions/artifacts/9/zip'); return '/tmp/' + name; },
    upload: function (id, file, name) {
      edge.calls.push({ url: 'upload', id: id, file: file, name: name });
      return { state: 'uploaded', digest: 'sha256:' + sha256(ZIP) };
    },
    isOnMain: function (commit) { return commit === COMMIT; },
    committed: function (commit, file) {
      assert.equal(commit, COMMIT);
      return { 'package.json': Buffer.from('{"version":"1.0.0"}'), 'docs/releases/1.0.0.md': Buffer.from(NOTES), 'write_on.html': PAGE }[file];
    },
    sha256: function () { return sha256(ZIP); },
    unzip: function () { return asar; }
  };
  return Object.assign(edge, over && over.edge);
}

function releaseWith(edge) { return Release.release('', 'refs/heads/main', COMMIT, edge); }

test('with everything in order: a draft on the commit, the tested zip under its release name, then published', async function (t) {
  var edge = standIn(await asarOf(t, '1.0.0', PACKED));
  var done = releaseWith(edge);
  assert.deepEqual(edge.calls, [
    { url: 'releases', method: 'POST', body: { tag_name: 'v1.0.0', target_commitish: COMMIT, name: 'drafti.ng 1.0.0', body: NOTES.replace('@SHA256@', sha256(ZIP)), draft: true } },
    { url: 'upload', id: 3, file: '/tmp/Write_On-1.0.0-win32-x64.zip', name: 'Write_On-1.0.0-win32-x64.zip' },
    { url: 'releases/3', method: 'PATCH', body: { draft: false } }
  ]);
  assert.deepEqual(done, { version: '1.0.0', commit: COMMIT, sha256: sha256(ZIP), tested: 'https://runs/7', url: 'https://releases/v1.0.0' });
});

test('an upload that fails or arrives broken is never published, and the message says a draft is left', async function (t) {
  var asar = await asarOf(t, '1.0.0', PACKED);
  [function () { throw new Error('cut off'); },
    function () { return { state: 'uploaded', digest: 'sha256:' + sha256('other') }; },
    function () { return { state: 'starter', digest: 'sha256:' + sha256(ZIP) }; }].forEach(function (upload) {
    var edge = standIn(asar, { edge: { upload: upload } });
    assert.throws(function () { releaseWith(edge); }, /wasn't finished.*Draft, nothing is public\. Delete the draft/);
    assert.deepEqual(edge.calls.map(function (c) { return c.method; }), ['POST'], 'the draft only, never published');
  });
});

test('every refusal comes before anything is written to GitHub', async function (t) {
  var good = await asarOf(t, '1.0.0', PACKED);
  var without = function (name) {
    return { edge: { committed: function (commit, file) { return file === name ? null : standIn(good).committed(commit, file); } } };
  };
  var cases = [
    [standIn(good, without('docs/releases/1.0.0.md')), /no notes for this version/],
    [standIn(good, { answers: { 'releases?per_page=100&page=1': [{ tag_name: 'v1.0.0' }] } }), /already published/],
    [standIn(good, { answers: { 'actions/runs/5/jobs?per_page=100': { jobs: [] } } }), /Checks didn't pass/],
    [standIn(good, { answers: { 'actions/workflows/windows.yml/runs?branch=main&per_page=100': { workflow_runs: [] } } }), /hasn't been tested on Windows/],
    [standIn(good, { edge: { sha256: function () { return sha256('other'); } } }), /isn't the one Windows tested/],
    [standIn(good, { edge: { unzip: function () { return null; } } }), /doesn't open/],
    [standIn(await asarOf(t, '1.0.1', PAGE)), /isn't version 1\.0\.0/],
    [standIn(await asarOf(t, '1.0.0', PAGE)), /write_on\.html\) isn't this commit's/],
    [standIn(await asarOf(t, '1.0.0', 'another page')), /write_on\.html\) isn't this commit's/]
  ];
  cases.forEach(function (c) {
    refuses(function () { releaseWith(c[0]); }, c[1]);
    assert.deepEqual(c[0].calls, []);
  });
});

test('only from main, and only a commit that is on main, by its full id', function () {
  var edge = standIn(null);
  refuses(function () { Release.release('', 'refs/heads/other', COMMIT, edge); }, /Run this from main/);
  refuses(function () { Release.release(OTHER, 'refs/heads/main', COMMIT, edge); }, /isn't on main/);
  assert.equal(Release.commitOf('', COMMIT), COMMIT);
  assert.equal(Release.commitOf(undefined, COMMIT), COMMIT);
  assert.equal(Release.commitOf(' ' + OTHER.toUpperCase() + ' ', COMMIT), OTHER);
  assert.equal(Release.commitOf('c'.repeat(40), COMMIT), 'c'.repeat(40));
  ['main', 'v1.0.0', 'aaaaaaa', '--upload-pack=x', COMMIT + '\nx'].forEach(function (asked) {
    refuses(function () { Release.commitOf(asked, COMMIT); }, /full id \(all 64/);
  });
});

test('the version is three numbers', function () {
  assert.equal(Release.versionOf('{"version":"1.0.12"}'), '1.0.12');
  ['{"version":"1.0"}', '{"version":"1.0.0-beta"}', '{}'].forEach(function (text) {
    refuses(function () { Release.versionOf(text); }, /three numbers/);
  });
});

test('a version with a release, a draft or a tag is refused, each in its own words', function () {
  Release.checkUnused('1.0.1', [{ ref: 'refs/tags/v1.0.10' }], [{ tag_name: 'v1.0.0' }]);
  refuses(function () { Release.checkUnused('1.0.0', [], [{ tag_name: 'v1.0.0', draft: false }]); }, /already published.*raise the version/);
  refuses(function () { Release.checkUnused('1.0.0', [], [{ tag_name: 'v1.0.0', draft: true }]); }, /Delete the draft/);
  refuses(function () { Release.checkUnused('1.0.0', [{ ref: 'refs/tags/v1.0.0' }], []); }, /tag v1\.0\.0 already exists/);
});

test('releases past the first hundred are looked at too', async function (t) {
  var edge = standIn(await asarOf(t, '1.0.0', PACKED), { answers: {
    'releases?per_page=100&page=1': Array.from({ length: 100 }, function (_, i) { return { tag_name: 'v2.0.' + i }; }),
    'releases?per_page=100&page=2': [{ tag_name: 'v1.0.0' }]
  } });
  refuses(function () { releaseWith(edge); }, /already published/);
});

test('notes need a place for the SHA-256, and every place is filled', function () {
  assert.equal(Release.notesWith('@SHA256@ and @SHA256@', '1.0.0', 'abc'), 'abc and abc');
  refuses(function () { Release.notesWith('No place.', '1.0.0', 'abc'); }, /no place for the zip's SHA-256/);
  refuses(function () { Release.notesWith(null, '1.0.0', 'abc'); }, /docs\/releases\/1\.0\.0\.md/);
});

test('Checks counts only as main\'s own run of the commit, the newest one, with all three jobs passed', function () {
  var run = { run_number: 4, event: 'push', head_branch: 'main', head_sha: COMMIT, status: 'completed', html_url: 'https://runs/4' };
  var newer = Object.assign({}, run, { run_number: 6 });
  assert.equal(Release.checksRun([run, newer], COMMIT), newer);
  [{ event: 'pull_request' }, { head_branch: 'other' }, { head_sha: OTHER }].forEach(function (over) {
    refuses(function () { Release.checksRun([Object.assign({}, run, over)], COMMIT); }, /never ran for this commit on main/);
  });
  var jobs = function (journeys) {
    return [{ name: 'checks', conclusion: 'success' }, { name: 'deploy', conclusion: 'success' }].concat(journeys);
  };
  Release.checkJobs(jobs([{ name: 'journeys', conclusion: 'success' }]), run);
  [[], [{ name: 'journeys', conclusion: 'failure' }], [{ name: 'journeys', conclusion: 'skipped' }],
    [{ name: 'journeys', conclusion: 'success' }, { name: 'journeys', conclusion: 'cancelled' }]].forEach(function (journeys) {
    refuses(function () { Release.checkJobs(jobs(journeys), run); }, /didn't pass for this commit \(journeys\)/);
  });
  refuses(function () { Release.checkJobs(jobs([{ name: 'journeys', conclusion: null }]), Object.assign({}, run, { status: 'in_progress' })); }, /hasn't finished/);
});

test('a Windows run counts only if it tested this commit: by a push to main, or by hand with the commit in its title', function () {
  var push = windowsPush();
  var byHand = windowsPush({ event: 'workflow_dispatch', head_sha: OTHER, display_title: 'Windows check of ' + COMMIT });
  assert.equal(Release.windowsRun([push], COMMIT), push);
  assert.equal(Release.windowsRun([byHand], COMMIT), byHand);
  [windowsPush({ event: 'pull_request' }), windowsPush({ head_branch: 'other' }), windowsPush({ head_sha: OTHER }),
    windowsPush({ event: 'workflow_dispatch', display_title: 'Windows check of ' + OTHER }),
    windowsPush({ event: 'workflow_dispatch', display_title: 'Windows' }),
    Object.assign({}, byHand, { head_branch: 'other' })].forEach(function (run) {
    refuses(function () { Release.windowsRun([run], COMMIT); }, new RegExp('hasn\'t been tested on Windows.*choose Windows, then Run workflow.*' + COMMIT));
  });
});

test('the newest Windows run decides, even when an older one passed', function () {
  var older = windowsPush();
  refuses(function () { Release.windowsRun([older, windowsPush({ run_number: 8, conclusion: 'failure' })], COMMIT); }, /newest Windows run for this commit didn't pass/);
  refuses(function () { Release.windowsRun([older, windowsPush({ run_number: 8, status: 'queued', conclusion: null })], COMMIT); }, /hasn't finished/);
});

test('the zip is the run\'s newest, still kept, with a SHA-256 to hold it to', function () {
  var zip = { id: 1, name: 'Write_On-win32-x64.zip', expired: false, digest: 'sha256:' + sha256(ZIP), created_at: '2026-12-26T10:00:00Z' };
  var repeated = Object.assign({}, zip, { id: 2, created_at: '2026-12-26T11:00:00Z' });
  var run = windowsPush();
  assert.equal(Release.testedZip([zip, repeated], run, COMMIT).id, 2);
  assert.equal(Release.testedZip([repeated, zip], run, COMMIT).id, 2);
  [[], [Object.assign({}, zip, { name: 'logs' })], [Object.assign({}, zip, { expired: true })]].forEach(function (artifacts) {
    refuses(function () { Release.testedZip(artifacts, run, COMMIT); }, /no longer has its zip.*choose Windows, then Run workflow/);
  });
  [null, undefined, 'sha512:00'].forEach(function (digest) {
    refuses(function () { Release.testedZip([Object.assign({}, zip, { digest: digest })], run, COMMIT); }, /no SHA-256/);
  });
});

test('a file is read out of an archive as Electron\'s own tool packs it', async function (t) {
  var asar = await asarOf(t, '1.0.0', PACKED);
  assert.deepEqual(Release.asarFile(asar, 'write_on.html'), PACKED);
  assert.equal(Release.asarFile(asar, 'missing.html'), null);
  assert.equal(Release.asarFile(asar, 'electron'), null, 'a folder');
});

// The whole script as the workflow runs it: a real repository, zip and archive, and a `gh` that
// answers from a file and writes down what it was asked.
var GH = [
  '#!' + process.execPath,
  'var fs = require("fs"); var dir = process.env.FAKE_GH; var args = process.argv.slice(2);',
  'var data = JSON.parse(fs.readFileSync(dir + "/answers.json", "utf8"));',
  'var url = args[1]; var at = args.indexOf("--input");',
  'var sent = at < 0 ? null : args[at + 1] === "-" ? JSON.parse(fs.readFileSync(0, "utf8")) : fs.readFileSync(args[at + 1]).length;',
  'fs.appendFileSync(dir + "/calls.jsonl", JSON.stringify({ args: args, sent: sent }) + "\\n");',
  'if (/\\/zip$/.test(url)) { process.stdout.write(fs.readFileSync(dir + "/kept.zip")); }',
  'else {',
  '  var key = Object.keys(data).find(function (k) { return url.includes(k); });',
  '  if (!key) { console.error("HTTP 502 for\\n" + url); process.exit(1); }',
  '  process.stdout.write(JSON.stringify(data[key]));',
  '}'
].join('\n');

async function workflowRun(t, change) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-release-run-'));
  t.after(function () { fs.rmSync(dir, { recursive: true, force: true }); });
  var repo = path.join(dir, 'repo');
  var app = path.join(dir, 'kept', 'Write_On-win32-x64', 'resources');
  var bin = path.join(dir, 'bin');
  [path.join(repo, 'docs', 'releases'), app, bin].forEach(function (d) { fs.mkdirSync(d, { recursive: true }); });
  fs.writeFileSync(path.join(repo, 'package.json'), '{"version":"1.0.0"}');
  fs.writeFileSync(path.join(repo, 'write_on.html'), PAGE);
  fs.writeFileSync(path.join(repo, 'docs', 'releases', '1.0.0.md'), NOTES);
  function run(program, args, cwd) {
    var r = spawnSync(program, args, { cwd: cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, program + ' ' + args.join(' ') + ': ' + r.stderr);
    return r.stdout.trim();
  }
  run('git', ['init', '-q'], repo);
  run('git', ['add', '.'], repo);
  run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'x'], repo);
  var commit = run('git', ['rev-parse', 'HEAD'], repo);
  fs.writeFileSync(path.join(app, 'app.asar'), await asarOf(t, '1.0.0', PACKED));
  run('python3', ['-m', 'zipfile', '-c', path.join(dir, 'kept.zip'), 'Write_On-win32-x64'], path.join(dir, 'kept'));
  var hash = sha256(fs.readFileSync(path.join(dir, 'kept.zip')));
  var answers = {
    'matching-refs': [],
    'releases?per_page': [],
    'checks.yml/runs': { workflow_runs: [{ id: 5, run_number: 5, event: 'push', head_branch: 'main', head_sha: commit, status: 'completed', html_url: 'https://runs/5' }] },
    '/jobs': { jobs: ['checks', 'journeys', 'deploy'].map(function (name) { return { name: name, conclusion: 'success' }; }) },
    'windows.yml/runs': { workflow_runs: [windowsPush({ head_sha: commit })] },
    '/artifacts': { artifacts: [{ id: 9, name: 'Write_On-win32-x64.zip', expired: false, digest: 'sha256:' + hash, created_at: '2026-12-26T10:00:00Z' }] },
    'uploads.github.com': { state: 'uploaded', digest: 'sha256:' + hash },
    'releases': { id: 3, html_url: 'https://releases/v1.0.0' }
  };
  if (change) change(answers, dir);
  fs.writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(answers));
  fs.writeFileSync(path.join(bin, 'gh'), GH, { mode: 0o755 });
  var env = Object.assign({}, process.env, {
    PATH: bin + path.delimiter + process.env.PATH, FAKE_GH: dir, RUNNER_TEMP: dir, GITHUB_STEP_SUMMARY: path.join(dir, 'summary.md'),
    GITHUB_REPOSITORY: 'o/r', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: commit, COMMIT: ''
  });
  var r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'release.js')], { cwd: repo, env: env, encoding: 'utf8' });
  var calls = fs.readFileSync(path.join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  return {
    status: r.status, out: r.stdout + r.stderr, summary: fs.readFileSync(path.join(dir, 'summary.md'), 'utf8'),
    writes: calls.filter(function (c) { return c.args.includes('--method'); }), commit: commit, hash: hash, zip: path.join(dir, 'kept.zip')
  };
}

test('the script as the workflow runs it: gh, git and unzip, from the checks to the published release', { skip: process.platform === 'win32' && 'its stand-in for gh needs a shebang' }, async function (t) {
  var r = await workflowRun(t);
  assert.equal(r.status, 0, r.out);
  assert.match(r.summary, /1\.0\.0 is published/);
  assert.ok(r.summary.includes(r.hash) && r.summary.includes(r.commit));
  assert.deepEqual(r.writes.map(function (c) { return [c.args[c.args.indexOf('--method') + 1], c.args[1]]; }), [
    ['POST', 'repos/o/r/releases'],
    ['POST', 'https://uploads.github.com/repos/o/r/releases/3/assets?name=Write_On-1.0.0-win32-x64.zip'],
    ['PATCH', 'repos/o/r/releases/3']
  ]);
  assert.equal(r.writes[0].sent.target_commitish, r.commit);
  assert.equal(r.writes[0].sent.draft, true);
  assert.ok(r.writes[0].sent.body.includes(r.hash));
  assert.equal(r.writes[1].sent, fs.statSync(r.zip).size, 'the whole zip');
  assert.deepEqual(r.writes[2].sent, { draft: false });
});

test('the script fails the job and says why: a refusal, a damaged zip, and GitHub not answering', { skip: process.platform === 'win32' && 'its stand-in for gh needs a shebang' }, async function (t) {
  var refused = await workflowRun(t, function (answers) { answers['releases?per_page'] = [{ tag_name: 'v1.0.0', draft: true }]; });
  assert.equal(refused.status, 1);
  assert.match(refused.summary, /### Not released\n\nThere is already a draft/);
  assert.match(refused.out, /^::error title=Not released::There is already/m);
  var damaged = await workflowRun(t, function (answers, dir) {
    fs.writeFileSync(path.join(dir, 'kept.zip'), 'not a zip');
    answers['/artifacts'].artifacts[0].digest = 'sha256:' + sha256('not a zip');
  });
  assert.match(damaged.summary, /The zip doesn't open/);
  var silent = await workflowRun(t, function (answers) { delete answers['uploads.github.com']; delete answers.releases; });
  assert.equal(silent.status, 1);
  assert.match(silent.summary, /### The release failed\n\nGitHub answered: HTTP 502/);
  assert.match(silent.out, /^::error title=The release failed::GitHub answered: HTTP 502 for%0A/m, 'on one line');
  [refused, damaged].forEach(function (r) { assert.deepEqual(r.writes, []); });
  assert.equal(silent.writes.length, 1);
});

test('the Release workflow: by hand only, one job that may write releases and read runs, no secret, no other action, never cancelled', function () {
  var yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8').replace(/ +#.*$/gm, '');
  assert.match(yml, /\non:\n {2}workflow_dispatch:\n {4}inputs:\n {6}commit:\n(?: {8}.*\n)+\nconcurrency:\n {2}group: release\n {2}cancel-in-progress: false\n/, 'one trigger, one input, one group');
  assert.match(yml, /\npermissions: \{\}\n\njobs:\n {2}release:\n/);
  assert.match(yml, /\n {4}permissions:\n {6}contents: write\n {6}actions: read\n {4}steps:/);
  assert.equal(yml.match(/permissions:/g).length, 2);
  assert.equal(yml.match(/^ {2}[\w-]+:$/gm).filter(function (key) { return key !== '  workflow_dispatch:'; }).length, 1, 'one job');
  assert.match(yml, /\n {4}timeout-minutes: \d+\n/);
  assert.doesNotMatch(yml, /secrets|continue-on-error/);
  assert.deepEqual(yml.match(/uses: .*/g), ['uses: actions/checkout@v7', 'uses: actions/setup-node@v7']);
  assert.match(yml, /persist-credentials: false/);
  assert.deepEqual(yml.match(/\$\{\{.*?\}\}/g), ['${{ github.token }}', '${{ inputs.commit }}'], 'and both reach the shell through env');
  assert.match(yml, /\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n {10}COMMIT: \$\{\{ inputs\.commit \}\}\n {8}run: node scripts\/release\.js\n$/);
  assert.equal(yml.match(/run:/g).length, 1);
});

test('windows.yml keeps what a release reads: the commit in the title of a run by hand, and the zip under its own name', function () {
  var yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'windows.yml'), 'utf8');
  assert.ok(yml.includes("run-name: ${{ github.event_name == 'workflow_dispatch' && format('Windows check of {0}', inputs.ref || github.sha) || '' }}"));
  assert.match(yml, /path: dist\/Write_On-win32-x64\.zip\n\s+archive: false/);
});

test('each version\'s notes name its own zip and leave a place for its SHA-256', function () {
  var dir = path.join(ROOT, 'docs', 'releases');
  fs.readdirSync(dir).forEach(function (file) {
    var version = file.replace(/\.md$/, '');
    var notes = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.ok(notes.includes(Release.PLACEHOLDER), file);
    var zips = notes.match(/Write_On-[\d.]+-win32-x64\.zip/g) || [];
    assert.ok(zips.length && zips.every(function (zip) { return zip === Release.names(version).file; }), file + ' names ' + zips.join(', '));
  });
});
