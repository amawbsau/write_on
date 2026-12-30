'use strict';

// The proof (docs/WORKFLOW.md, "The proof"; MUAM's deploy/ci-runner/prove.py in spirit): run every
// check, the slow ones included, on a clean checkout, and write a proof block that names the
// tree it proved. The pull request carries the block; CI's Proof check confirms it names the pull
// request's head and that every required step passed. A new commit makes it stale.
//
// With --merge-main (what `npm run prove` runs; docs/adr/0018) it proves the head merged with
// main: a detached worktree under a temp dir merges origin/main and every step runs there, so
// the branch and its working tree are untouched. The block still names the head's tree (a new
// commit still makes it stale) and records `merged-main` and `merged-tree`; the Proof check
// accepts it while that main commit is on the pull request's base branch, so a later main does
// not make it stale.
//
//   node scripts/prove.js                    # prove HEAD; prints the block
//   node scripts/prove.js --merge-main       # prove HEAD merged with origin/main (--main <rev>)
//   node scripts/prove.js --body pr.md       # and put the block into pr.md (replacing an old one)
//   node scripts/prove.js --skip visual      # leave out a step (the block says so)
//   node scripts/prove.js --verify pr.md     # CI: does pr.md hold a passing proof of HEAD's tree?
//   node scripts/prove.js --verify-event "$GITHUB_EVENT_PATH" --repo pr   # the same, from a pull
//                                            request event, with the pull request checked out in pr/
var fs = require('fs');
var os = require('os');
var path = require('path');
var spawnSync = require('child_process').spawnSync;
var ServerDeps = require('./server-deps.js');

var ROOT = path.resolve(__dirname, '..');
var gitDir = ROOT; // --repo: where the tree to verify is checked out (CI runs main's copy of this script)
var START = '<!-- write-on-proof -->';
var END = '<!-- /write-on-proof -->';

// Each step: a name, the command, and whether a proof may leave it out. Visual needs Chromium's
// Hunspell dictionary and fonts (npm run setup:visual), so it is optional; the rest are required.
// A `desktop` step is asked only of a tree that has the desktop app (hasDesktopApp).
var STEPS = [
  { name: 'lint', cmd: ['npm', 'run', 'lint'] },
  { name: 'coverage', cmd: ['npm', 'run', 'coverage'] },
  { name: 'gates', cmd: ['npm', 'run', 'gates'] },
  { name: 'baseline', cmd: ['npm', 'run', 'baseline'] },
  { name: 'dom', cmd: ['npm', 'run', 'test:dom'] },
  { name: 'browser', cmd: ['npm', 'run', 'test:browser'] },
  { name: 'electron', cmd: ['npm', 'run', 'test:electron'], desktop: true },
  { name: 'package', cmd: ['npm', 'run', 'test:package'], desktop: true },
  { name: 'visual', cmd: ['npm', 'run', 'test:visual'], optional: true }
];

// The merge commit's author, so the merged tree doesn't depend on who proves.
var IDENTITY = ['-c', 'user.name=Write_On proof', '-c', 'user.email=proof@write-on.invalid', '-c', 'commit.gpgsign=false'];
// Installed, not tracked: the merged worktree borrows the checkout's (scripts/server-deps.js).
var INSTALLED = ['node_modules', 'server/node_modules'];
var LOCKFILES = ['package-lock.json', 'server/package-lock.json'];
var SHA = '([0-9a-f]{40}|[0-9a-f]{64})';

function git(args, cwd) {
  var r = spawnSync('git', args, { cwd: cwd || gitDir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}

/** The tree a commit holds: the same after a rebase or merge that leaves the change alike. */
function treeOf(rev, cwd) {
  return git(['rev-parse', rev + '^{tree}'], cwd);
}

/**
 * Whether the commit's tree has the desktop app: anything at electron/, or the electron dependency.
 * Either is enough, so both must go before its steps do. Read from the commit itself, never from the
 * pull request's words.
 */
function hasDesktopApp(rev, cwd) {
  if (git(['ls-tree', '--name-only', rev, '--', 'electron'], cwd)) return true;
  var pkg = JSON.parse(git(['show', rev + ':package.json'], cwd));
  return Boolean(Object.assign({}, pkg.dependencies, pkg.devDependencies).electron);
}

/** The steps a tree is proved by. */
function stepsFor(desktop) {
  return STEPS.filter(function (step) { return desktop || !step.desktop; });
}

/** Whether commit `a` is on `b`'s history (false for a commit this clone doesn't have). */
function isAncestor(a, b, cwd) {
  return spawnSync('git', ['merge-base', '--is-ancestor', a, b], { cwd: cwd || gitDir }).status === 0;
}

/** Uncommitted changes, leaving out the installed folders a merged worktree links to. */
function dirty(cwd) {
  return git(['status', '--porcelain'], cwd).split('\n').filter(function (line) {
    return line && INSTALLED.every(function (dir) { return line !== '?? ' + dir; });
  }).join('\n');
}

function removeWorktree(repo, dir) {
  if (!dir) return;
  spawnSync('git', ['worktree', 'remove', '--force', dir], { cwd: repo });
  fs.rmSync(dir, { recursive: true, force: true });
  spawnSync('git', ['worktree', 'prune'], { cwd: repo });
}

/**
 * Merge `mainRev` into a detached worktree of `repo`'s HEAD. Returns { contained, main } when the
 * head already holds it; { main, conflicts } when the merge conflicts (aborted, nothing left);
 * otherwise { main, dir, tree }, the worktree to prove in (removeWorktree when done).
 */
function mergeMain(repo, mainRev) {
  var main = git(['rev-parse', mainRev + '^{commit}'], repo);
  if (isAncestor(main, 'HEAD', repo)) return { contained: true, main: main };
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-proof-'));
  // mkdtemp makes it 0700; run as root, the LaTeX tests compile as nobody, who must read the helpers.
  fs.chmodSync(dir, 0o755);
  git(['worktree', 'add', '--quiet', '--detach', dir, 'HEAD'], repo);
  var r = spawnSync('git', IDENTITY.concat(['merge', '--no-ff', '--no-edit', '--quiet', main]), { cwd: dir, encoding: 'utf8' });
  if (r.status === 0) return { main: main, dir: dir, tree: treeOf('HEAD', dir) };
  var conflicts = git(['diff', '--name-only', '--diff-filter=U'], dir).split('\n').filter(Boolean);
  spawnSync('git', ['merge', '--abort'], { cwd: dir });
  removeWorktree(repo, dir);
  return { main: main, conflicts: conflicts.length ? conflicts : ['(no file: ' + r.stderr.trim().split('\n')[0] + ')'] };
}

/** Link one installed folder of the checkout into the merged worktree, where the checkout has it. */
function borrow(root, dir, sub) {
  var from = path.join(root, sub);
  if (fs.existsSync(from) && !fs.existsSync(path.join(dir, sub))) fs.symlinkSync(from, path.join(dir, sub), 'junction');
}

/**
 * Borrow the server's dependencies, when the checkout's are current. The merged worktree's lockfile was
 * written just now, so it looks newer than that install, and server-deps.js would run `npm ci` through
 * the link and empty the checkout's: it takes the date of the checkout's lockfile. An install that isn't
 * current isn't borrowed, and the worktree installs its own.
 */
function borrowServerDeps(root, dir) {
  if (ServerDeps.stale(path.join(root, 'server'))) return;
  borrow(root, dir, 'server/node_modules');
  var lock = fs.statSync(path.join(root, 'server/package-lock.json'));
  fs.utimesSync(path.join(dir, 'server/package-lock.json'), lock.atime, lock.mtime);
}

/** Give the merged worktree `root`'s installed dependencies, or install them if main changed the lockfiles. */
function install(dir, root) {
  var changed = spawnSync('git', ['diff', '--quiet', 'HEAD^1', 'HEAD', '--'].concat(LOCKFILES), { cwd: dir }).status !== 0;
  if (changed) {
    console.log('main changed a lockfile: npm ci in the merged worktree');
    return spawnSync('npm', ['ci'], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
  }
  borrow(root, dir, 'node_modules');
  borrowServerDeps(root, dir);
  return true;
}

function runStep(step, cwd) {
  var started = Date.now();
  var shell = process.platform === 'win32';
  var r = spawnSync(step.cmd[0], step.cmd.slice(1), { cwd: cwd || ROOT, stdio: 'inherit', shell: shell });
  return { name: step.name, ok: r.status === 0, seconds: Math.round((Date.now() - started) / 1000) };
}

/** The lines that say what a proof merged: nothing for a proof of the head alone. */
function mergedLines(merged) {
  if (!merged) return [];
  var lines = ['merged-main: `' + merged.main + '`'];
  if (merged.tree) lines.push('merged-tree: `' + merged.tree + '`');
  if (merged.conflicts) lines.push('conflicts: ' + merged.conflicts.map(function (f) { return '`' + f + '`'; }).join(', '));
  return lines;
}

/** The proof block for these results; `merged` ({ main, tree } or { main, conflicts }) when it merged main. */
function block(tree, commit, results, skipped, merged) {
  var lines = [
    START,
    '### Proof',
    '',
    '| Step | Result | Time |',
    '|---|---|---:|'
  ];
  results.forEach(function (r) {
    lines.push('| ' + r.name + ' | ' + (r.ok ? 'pass' : '**FAIL**') + ' | ' + r.seconds + ' s |');
  });
  skipped.forEach(function (name) { lines.push('| ' + name + ' | skipped | |'); });
  lines.push(
    '',
    'tree: `' + tree + '`',
    'commit: `' + commit + '`'
  );
  lines.push.apply(lines, mergedLines(merged));
  lines.push(
    'node: `' + process.version + '` on `' + process.platform + '`, ' + new Date().toISOString(),
    END
  );
  return lines.join('\n');
}

/** Put the block into a pull request body, replacing an earlier proof. */
function withBlock(body, proof) {
  var start = body.indexOf(START);
  var end = body.indexOf(END);
  if (start !== -1 && end > start) return body.slice(0, start) + proof + body.slice(end + END.length);
  return body.replace(/\s*$/, '') + '\n\n' + proof + '\n';
}

/** Why a merged proof's merge doesn't hold: it conflicted, or its main commit isn't on the base branch. */
function mergeProblems(text, onBase) {
  var merged = new RegExp('^merged-main: `' + SHA + '`', 'm').exec(text);
  if (!merged) return [];
  if (/^\| merge-main \| \*\*FAIL\*\* \|/m.test(text)) {
    var files = /^conflicts: (.*)$/m.exec(text);
    if (!files) return ['merge-main failed: installing main\'s dependencies in the merged worktree failed (see the proof\'s log)'];
    return ['merge-main failed: it conflicts with main in ' + files[1].replace(/`/g, '') + ' (merge main, resolve, commit, prove again)'];
  }
  if (!onBase || !onBase(merged[1])) return ['the merged main ' + merged[1].slice(0, 12) + ' is not on the base branch: prove again'];
  return [];
}

/** Why a step's row won't do: a failure always counts; only a step the tree needs must be there and run. */
function stepProblem(step, text, needed) {
  var row = new RegExp('^\\| ' + step.name + ' \\| (pass|skipped|\\*\\*FAIL\\*\\*) \\|', 'm').exec(text);
  if (row && row[1] === '**FAIL**') return 'step ' + step.name + ' failed';
  if (!needed) return null;
  if (!row) return 'step ' + step.name + ' is missing';
  if (row[1] === 'skipped' && !step.optional) return 'step ' + step.name + ' was skipped; it is required';
  return null;
}

/**
 * Why a body's proof does not prove this tree (empty when it does). `onBase(sha)` says whether a
 * commit is on the pull request's base branch; a merged proof needs its main commit to be.
 * `desktop` is hasDesktopApp of the tree: unless it is false, the desktop steps are required.
 */
function proofProblems(body, tree, onBase, desktop) {
  var start = body.indexOf(START);
  var end = body.indexOf(END);
  if (start === -1 || end < start) return ['no proof block: run `npm run prove -- --body <file>` and paste the block'];
  var text = body.slice(start, end);
  var problems = mergeProblems(text, onBase);
  var proved = new RegExp('^tree: `' + SHA + '`', 'm').exec(text);
  if (!proved) problems.push('the proof names no tree');
  else if (proved[1] !== tree) problems.push('the proof is of tree ' + proved[1].slice(0, 12) + ', not this one (' + tree.slice(0, 12) + '): prove again');
  var needed = stepsFor(desktop !== false);
  STEPS.forEach(function (step) {
    var problem = stepProblem(step, text, needed.indexOf(step) !== -1);
    if (problem) problems.push(problem);
  });
  return problems;
}

function verify(body, rev, onBase) {
  var tree = treeOf(rev);
  var problems = proofProblems(body, tree, onBase, hasDesktopApp(rev));
  problems.forEach(function (p) { console.log('Proof: ' + p); });
  console.log(problems.length ? 'Proof check: FAILED' : 'Proof check: passed (tree ' + tree.slice(0, 12) + ')');
  return problems.length ? 1 : 0;
}

function parseArgs(argv) {
  var opts = { skip: [], main: 'origin/main' };
  for (var i = 0; i < argv.length; i += 1) {
    var a = argv[i];
    if (a === '--body') opts.body = argv[++i];
    else if (a === '--merge-main') opts.mergeMain = true;
    else if (a === '--main') opts.main = argv[++i];
    else if (a === '--base') opts.base = argv[++i];
    else if (a === '--skip') opts.skip.push(argv[++i]);
    else if (a === '--verify') opts.verify = argv[++i];
    else if (a === '--verify-event') opts.verifyEvent = argv[++i];
    else if (a === '--repo') opts.repo = argv[++i];
    else throw new Error('unknown argument: ' + a);
  }
  return opts;
}

/** Fetch main (best effort: an offline proof merges the origin/main it has) and merge it into a worktree. */
function mergeForProof(opts) {
  if (opts.main === 'origin/main') {
    var fetched = spawnSync('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: ROOT, encoding: 'utf8' });
    if (fetched.status !== 0) console.warn('Could not fetch origin main; merging the origin/main this clone has.\n' + fetched.stderr);
  }
  var m = mergeMain(ROOT, opts.main);
  if (m.contained) console.log('The head already contains ' + opts.main + ': an ordinary proof.');
  return m;
}

function runSteps(opts, cwd) {
  var steps = stepsFor(hasDesktopApp('HEAD', cwd || ROOT))
    .filter(function (s) { return opts.skip.indexOf(s.name) === -1; });
  var results = steps.map(function (step) {
    console.log('\n=== prove: ' + step.name + ' ===');
    return runStep(step, cwd);
  });
  if (dirty(cwd)) {
    results.push({ name: 'clean-after', ok: false, seconds: 0 });
    console.error('The checks changed tracked files (a stale write_on.html?):\n' + dirty(cwd));
  }
  return results;
}

/** Run the steps on the head, or on the head merged with main; the results and what was merged. */
function proveTree(opts) {
  var m = opts.mergeMain ? mergeForProof(opts) : { contained: true };
  if (m.conflicts) {
    console.error('Merging ' + opts.main + ' conflicts in: ' + m.conflicts.join(', '));
    return { results: [{ name: 'merge-main', ok: false, seconds: 0 }], skipped: [], merged: m };
  }
  if (m.contained) return { results: runSteps(opts), skipped: opts.skip };
  try {
    // The check judges the head's tree, which would ask for steps the merged tree can't run.
    if (hasDesktopApp('HEAD', ROOT) && !hasDesktopApp('HEAD', m.dir)) {
      console.error('main has removed the desktop app: merge main, commit and prove again');
      return { results: [{ name: 'merge-main', ok: false, seconds: 0 }], skipped: [], merged: { main: m.main, tree: m.tree } };
    }
    var results = install(m.dir, ROOT) ? runSteps(opts, m.dir) : [{ name: 'merge-main', ok: false, seconds: 0 }];
    return { results: results, skipped: opts.skip, merged: { main: m.main, tree: m.tree } };
  } finally {
    removeWorktree(ROOT, m.dir);
  }
}

function prove(opts) {
  if (dirty()) {
    console.error('The checkout has uncommitted changes: commit them first, so the proof names what it tested.\n' + dirty());
    return 2;
  }
  var tree = treeOf('HEAD');
  var commit = git(['rev-parse', 'HEAD']);
  var run = proveTree(opts);
  var proof = block(tree, commit, run.results, run.skipped, run.merged);
  console.log('\n' + proof);
  if (opts.body) {
    var bodyPath = path.resolve(opts.body);
    var old = fs.existsSync(bodyPath) ? fs.readFileSync(bodyPath, 'utf8') : '';
    fs.writeFileSync(bodyPath, withBlock(old, proof));
    console.log('\nWrote the proof into ' + bodyPath);
  }
  return run.results.every(function (r) { return r.ok; }) ? 0 : 1;
}

/** Whether a commit is on the base branch: its fetched tip, or the event's base commit. */
function baseCheck(refs) {
  var tips = refs.filter(function (ref) {
    return ref && spawnSync('git', ['rev-parse', '--verify', '--quiet', ref + '^{commit}'], { cwd: gitDir }).status === 0;
  });
  return function (sha) {
    return tips.some(function (tip) { return isAncestor(sha, tip); });
  };
}

function main(argv) {
  var opts = parseArgs(argv);
  if (opts.repo) gitDir = path.resolve(opts.repo);
  if (opts.verify) return verify(fs.readFileSync(opts.verify, 'utf8'), 'HEAD', baseCheck([opts.base || 'origin/main']));
  if (opts.verifyEvent) {
    var event = JSON.parse(fs.readFileSync(opts.verifyEvent, 'utf8'));
    var pr = event.pull_request || {};
    var base = pr.base || {};
    return verify(pr.body || '', pr.head && pr.head.sha ? pr.head.sha : 'HEAD',
      baseCheck([base.ref ? 'origin/' + base.ref : '', base.sha]));
  }
  return prove(opts);
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = {
  block: block,
  withBlock: withBlock,
  proofProblems: proofProblems,
  parseArgs: parseArgs,
  mergeMain: mergeMain,
  install: install,
  removeWorktree: removeWorktree,
  STEPS: STEPS,
  stepsFor: stepsFor,
  hasDesktopApp: hasDesktopApp,
  START: START,
  END: END
};
