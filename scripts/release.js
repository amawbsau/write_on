'use strict';

// Publishes the Windows app on the Releases page (docs/RELEASING.md): the very file the Windows
// workflow built and tested, never a new build. .github/workflows/release.yml runs it, by hand and
// from main. It checks everything first and refuses in plain words; then it makes a draft release,
// uploads the zip and only then publishes, so a failure half-way leaves a draft and nothing public.
//
// The decisions are pure functions; what touches GitHub (through `gh`), git and the disk is in
// `edges`, so tests/release.test.js runs the whole of it with stand-ins.
var crypto = require('crypto');
var fs = require('fs');
var os = require('os');
var path = require('path');
var spawnSync = require('child_process').spawnSync;
var pagePolicy = require('./page-policy.js');

var CHECKS = ['checks', 'journeys', 'deploy']; // the jobs of checks.yml a release needs
var ARTIFACT = 'Write_On-win32-x64.zip'; // what windows.yml keeps, under the file's own name
var ASAR = 'Write_On-win32-x64/resources/app.asar'; // the app, inside that zip
var PLACEHOLDER = '@SHA256@';
var SHA = /^([0-9a-f]{40}|[0-9a-f]{64})$/;

/** A reason not to release, in words for the person who started it. */
class Refusal extends Error {}

function refuse(message) { throw new Refusal(message); }

/** The release's names for a version. */
function names(version) {
  return { tag: 'v' + version, file: 'Write_On-' + version + '-win32-x64.zip', notes: 'docs/releases/' + version + '.md' };
}

/** The commit to release: the one asked for, or the newest of main. */
function commitOf(asked, newest) {
  var commit = (asked || '').trim().toLowerCase();
  if (!commit) return newest;
  if (!SHA.test(commit)) refuse('The commit has to be its full id (all ' + newest.length + ' letters and digits), or left empty for the newest commit of main.');
  return commit;
}

/** The version a package.json names. */
function versionOf(packageJson) {
  var version = JSON.parse(packageJson).version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) refuse('package.json\'s version is not three numbers with dots between them (1.0.0).');
  return version;
}

/** Refuses a version that has a release (a draft too) or a tag. */
function checkUnused(version, refs, releases) {
  var tag = names(version).tag;
  var release = releases.find(function (r) { return r.tag_name === tag; });
  if (release && release.draft) refuse('There is already a draft release ' + tag + ', left by an earlier try or made by hand. Delete the draft on the Releases page, then run this again.');
  if (release) refuse('Version ' + version + ' is already published. A published version is never replaced: raise the version in package.json (docs/RELEASING.md, "The version").');
  if (refs.some(function (r) { return r.ref === 'refs/tags/' + tag; })) refuse('The tag ' + tag + ' already exists, without a release. Find out what it marks before releasing version ' + version + '.');
}

/** The release's notes with the zip's SHA-256 where they leave a place for it; null stands for no notes. */
function notesWith(notes, version, sha256) {
  var file = names(version).notes;
  if (notes === null) refuse('There are no notes for this version: ' + file + ' isn\'t in this commit.');
  if (!notes.includes(PLACEHOLDER)) refuse('The notes (' + file + ') have no place for the zip\'s SHA-256: write ' + PLACEHOLDER + ' where it goes.');
  return notes.split(PLACEHOLDER).join(sha256);
}

/** The latest of some workflow runs, or undefined. */
function newestRun(runs) {
  return runs.slice().sort(function (a, b) { return b.run_number - a.run_number; })[0];
}

/** The newest run of Checks for this commit as main's, not as a pull request's. */
function checksRun(runs, commit) {
  var run = newestRun(runs.filter(function (r) {
    return r.event === 'push' && r.head_branch === 'main' && r.head_sha === commit;
  }));
  return run || refuse('Checks never ran for this commit on main. Choose the newest commit of main (leave the commit empty).');
}

/** Refuses unless every job a release needs succeeded. */
function checkJobs(jobs, run) {
  var missing = CHECKS.filter(function (name) {
    var found = jobs.filter(function (j) { return j.name === name; });
    return !found.length || found.some(function (j) { return j.conclusion !== 'success'; });
  });
  if (!missing.length) return;
  if (run.status !== 'completed') refuse('Checks hasn\'t finished for this commit. Run this again when it has: ' + run.html_url);
  refuse('Checks didn\'t pass for this commit (' + missing.join(', ') + '): ' + run.html_url + ' If it was cancelled because main moved on, release the newest commit of main instead.');
}

/**
 * Whether a run of windows.yml on main tested this commit. A run started by hand carries main's
 * newest commit as its head whatever it was asked to test, so its title (`run-name`) says which.
 */
function testedCommit(run, commit) {
  if (run.head_branch !== 'main') return false;
  if (run.event === 'push') return run.head_sha === commit;
  return run.event === 'workflow_dispatch' && run.display_title === 'Windows check of ' + commit;
}

/** How to have a commit tested on Windows. */
function startWindows(commit) {
  return 'On the Actions page choose Windows, then Run workflow, with the branch main and ' + commit + ' as the commit to check. When it has passed, run this again.';
}

/** The newest Windows run for this commit, if it passed. */
function windowsRun(runs, commit) {
  var run = newestRun(runs.filter(function (r) { return testedCommit(r, commit); }));
  if (!run) refuse('The app hasn\'t been tested on Windows at this commit (that runs by itself only when a file it is about changes). ' + startWindows(commit));
  if (run.status !== 'completed') refuse('The Windows run for this commit hasn\'t finished. Run this again when it has: ' + run.html_url);
  if (run.conclusion !== 'success') refuse('The newest Windows run for this commit didn\'t pass: ' + run.html_url + ' If it was cancelled, start another. ' + startWindows(commit));
  return run;
}

/** The zip a Windows run kept: the newest, if the run was repeated. */
function testedZip(artifacts, run, commit) {
  var kept = artifacts.filter(function (a) { return a.name === ARTIFACT; })
    .sort(function (a, b) { return b.created_at < a.created_at ? -1 : 1; })[0];
  if (!kept || kept.expired) refuse('The Windows run no longer has its zip (it is kept for 14 days): ' + run.html_url + ' ' + startWindows(commit));
  if (!/^sha256:[0-9a-f]{64}$/.test(kept.digest)) refuse('GitHub gives no SHA-256 for the zip the Windows run kept, so it can\'t be checked: ' + run.html_url);
  return kept;
}

/** Refuses a download that isn't the file GitHub holds. */
function checkDownload(sha256, artifact) {
  if ('sha256:' + sha256 !== artifact.digest) refuse('The downloaded zip isn\'t the one Windows tested: its SHA-256 is ' + sha256 + ', and GitHub\'s record says ' + artifact.digest.slice(7) + '. Run this again.');
}

/**
 * One file at the top of an asar archive, or null. The archive opens with four 32-bit numbers (the
 * second the header's size, the fourth the length of its JSON); the files follow the header.
 */
function asarFile(asar, name) {
  var entry = JSON.parse(asar.toString('utf8', 16, 16 + asar.readUInt32LE(12))).files[name];
  if (!entry || entry.offset === undefined) return null;
  var start = 8 + asar.readUInt32LE(4) + Number(entry.offset);
  return asar.subarray(start, start + entry.size);
}

/** Refuses an app that isn't this version or doesn't hold this commit's page as build-win.js packs it. */
function checkApp(asar, version, page) {
  var packed = asarFile(asar, 'package.json');
  if (!packed || JSON.parse(packed.toString('utf8')).version !== version) refuse('The app in the zip isn\'t version ' + version + '.');
  var packedPage = asarFile(asar, 'write_on.html');
  if (!packedPage || !packedPage.equals(Buffer.from(pagePolicy.byHash(page.toString('utf8'))))) refuse('The page in the zip (write_on.html) isn\'t this commit\'s.');
}

/** Refuses an upload that didn't arrive whole. */
function checkUpload(asset, sha256) {
  if (asset.state !== 'uploaded' || asset.digest !== 'sha256:' + sha256) throw new Error('the uploaded zip isn\'t the one that was sent');
}

/** Every release, drafts included. */
function allReleases(edge) {
  var all = [];
  for (var page = 1; ; page++) {
    var some = edge.api('releases?per_page=100&page=' + page);
    all = all.concat(some);
    if (some.length < 100) return all;
  }
}

/** The run on Windows that tested the commit, once everything GitHub knows about it is in order. */
function checkCommit(edge, commit, version) {
  checkUnused(version, edge.api('git/matching-refs/tags/' + names(version).tag), allReleases(edge));
  var checks = checksRun(edge.api('actions/workflows/checks.yml/runs?branch=main&event=push&per_page=100&head_sha=' + commit).workflow_runs, commit);
  checkJobs(edge.api('actions/runs/' + checks.id + '/jobs?per_page=100').jobs, checks);
  return windowsRun(edge.api('actions/workflows/windows.yml/runs?branch=main&per_page=100').workflow_runs, commit);
}

/** The tested zip, downloaded, checked and given its release name: { file, sha256 }. */
function fetchZip(edge, run, commit, version) {
  var artifact = testedZip(edge.api('actions/runs/' + run.id + '/artifacts?per_page=100').artifacts, run, commit);
  var file = edge.download('actions/artifacts/' + artifact.id + '/zip', names(version).file);
  var sha256 = edge.sha256(file);
  checkDownload(sha256, artifact);
  var asar = edge.unzip(file, ASAR);
  if (!asar) refuse('The zip doesn\'t open, or has no app in it: ' + run.html_url);
  checkApp(asar, version, edge.committed(commit, 'write_on.html'));
  return { file: file, sha256: sha256 };
}

/** Draft, upload, publish. Whatever fails after the draft leaves it a draft. */
function publish(edge, commit, version, zip, notes) {
  var name = names(version);
  var draft = edge.api('releases', { method: 'POST', body: { tag_name: name.tag, target_commitish: commit, name: 'drafti.ng ' + version, body: notes, draft: true } });
  try {
    checkUpload(edge.upload(draft.id, zip.file, name.file), zip.sha256);
    return edge.api('releases/' + draft.id, { method: 'PATCH', body: { draft: false } });
  } catch (err) {
    throw new Error('The release wasn\'t finished: ' + err.message + '. Look at ' + name.tag + ' on the Releases page: if it says Draft, nothing is public. Delete the draft and run this again.', { cause: err });
  }
}

/** The whole of it: checks, then publishes. `asked` is the commit typed in, `ref` and `newest` the run's own. */
function release(asked, ref, newest, edge) {
  if (ref !== 'refs/heads/main') refuse('Run this from main: choose the branch main under Run workflow.');
  var commit = commitOf(asked, newest);
  if (!edge.isOnMain(commit)) refuse('That commit isn\'t on main. Only what is merged is released.');
  var version = versionOf(edge.committed(commit, 'package.json').toString('utf8'));
  var written = edge.committed(commit, names(version).notes);
  var notes = written && written.toString('utf8');
  notesWith(notes, version, ''); // refuse before the download, not after it
  var run = checkCommit(edge, commit, version);
  var zip = fetchZip(edge, run, commit, version);
  var published = publish(edge, commit, version, zip, notesWith(notes, version, zip.sha256));
  return { version: version, commit: commit, sha256: zip.sha256, tested: run.html_url, url: published.html_url };
}

/** What the run's summary says of a release. */
function summary(done) {
  return ['### drafti.ng ' + done.version + ' is published', '', done.url, '',
    '- Commit: `' + done.commit + '`', '- SHA-256: `' + done.sha256 + '`', '- Tested on Windows: ' + done.tested, ''].join('\n');
}

/** GitHub, git and the disk. `repo` is owner/name; `newest` main's newest commit; `dir` takes the zip. */
function edges(repo, newest, dir) {
  function command(program, args, options) {
    var r = spawnSync(program, args, Object.assign({ maxBuffer: 1024 * 1024 * 1024 }, options));
    if (r.error) throw r.error;
    return r;
  }
  function gh(args, options) {
    var r = command('gh', ['api'].concat(args), options);
    if (r.status !== 0) throw new Error('GitHub answered: ' + String(r.stderr).trim());
    return r.stdout;
  }
  return {
    api: function (url, request) {
      var args = ['repos/' + repo + '/' + url];
      if (!request) return JSON.parse(gh(args));
      return JSON.parse(gh(args.concat('--method', request.method, '--input', '-'), { input: JSON.stringify(request.body) }));
    },
    download: function (url, name) {
      var file = path.join(dir, name);
      var out = fs.openSync(file, 'w');
      try { gh(['repos/' + repo + '/' + url], { stdio: ['ignore', out, 'pipe'] }); } finally { fs.closeSync(out); }
      return file;
    },
    upload: function (id, file, name) {
      return JSON.parse(gh(['https://uploads.github.com/repos/' + repo + '/releases/' + id + '/assets?name=' + name,
        '--method', 'POST', '-H', 'Content-Type: application/zip', '--input', file]));
    },
    isOnMain: function (commit) {
      return command('git', ['merge-base', '--is-ancestor', commit, newest]).status === 0;
    },
    committed: function (commit, file) {
      var r = command('git', ['show', commit + ':' + file]);
      return r.status === 0 ? r.stdout : null;
    },
    sha256: function (file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); },
    unzip: function (file, entry) {
      if (command('unzip', ['-tqq', file]).status !== 0) return null;
      var r = command('unzip', ['-p', file, entry]);
      return r.status === 0 ? r.stdout : null;
    }
  };
}

function main(env) {
  var say = function (text) { if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, text + '\n'); };
  try {
    var dir = fs.mkdtempSync(path.join(env.RUNNER_TEMP || os.tmpdir(), 'write-on-release-'));
    var done = release(env.COMMIT, env.GITHUB_REF, env.GITHUB_SHA, edges(env.GITHUB_REPOSITORY, env.GITHUB_SHA, dir));
    say(summary(done));
    console.log('Published ' + done.url);
    return 0;
  } catch (err) {
    var title = err instanceof Refusal ? 'Not released' : 'The release failed';
    say('### ' + title + '\n\n' + err.message);
    console.log('::error title=' + title + '::' + err.message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'));
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.env);

module.exports = {
  Refusal: Refusal, PLACEHOLDER: PLACEHOLDER, names: names, commitOf: commitOf, versionOf: versionOf, checkUnused: checkUnused, notesWith: notesWith,
  checksRun: checksRun, checkJobs: checkJobs, windowsRun: windowsRun, testedZip: testedZip, asarFile: asarFile, release: release
};
