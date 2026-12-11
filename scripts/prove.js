'use strict';

// The proof (docs/WORKFLOW.md, "The proof"; MUAM's deploy/ci-runner/prove.py in spirit): run every
// check, the slow ones included, on a clean checkout, and write a proof block that names the
// tree it proved. The pull request carries the block; CI's Proof check confirms it names the pull
// request's head and that every required step passed. A new commit makes it stale.
//
//   node scripts/prove.js                    # prove HEAD; prints the block
//   node scripts/prove.js --body pr.md       # and put the block into pr.md (replacing an old one)
//   node scripts/prove.js --skip visual      # leave out a step (the block says so)
//   node scripts/prove.js --verify pr.md     # CI: does pr.md hold a passing proof of HEAD's tree?
//   node scripts/prove.js --verify-event "$GITHUB_EVENT_PATH" --repo pr   # the same, from a pull
//                                            request event, with the pull request checked out in pr/
var fs = require('fs');
var path = require('path');
var spawnSync = require('child_process').spawnSync;

var ROOT = path.resolve(__dirname, '..');
var gitDir = ROOT; // --repo: where the tree to verify is checked out (CI runs main's copy of this script)
var START = '<!-- write-on-proof -->';
var END = '<!-- /write-on-proof -->';

// Each step: a name, the command, and whether a proof may leave it out. Visual needs Chromium's
// Hunspell dictionary and fonts (npm run setup:visual), so it is optional; the rest are required.
var STEPS = [
  { name: 'lint', cmd: ['npm', 'run', 'lint'] },
  { name: 'coverage', cmd: ['npm', 'run', 'coverage'] },
  { name: 'gates', cmd: ['npm', 'run', 'gates'] },
  { name: 'baseline', cmd: ['npm', 'run', 'baseline'] },
  { name: 'dom', cmd: ['npm', 'run', 'test:dom'] },
  { name: 'browser', cmd: ['npm', 'run', 'test:browser'] },
  { name: 'electron', cmd: ['npm', 'run', 'test:electron'] },
  { name: 'package', cmd: ['npm', 'run', 'test:package'] },
  { name: 'visual', cmd: ['npm', 'run', 'test:visual'], optional: true }
];

function git(args) {
  var r = spawnSync('git', args, { cwd: gitDir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}

/** The tree a commit holds: the same after a rebase or merge that leaves the change alike. */
function treeOf(rev) {
  return git(['rev-parse', rev + '^{tree}']);
}

function dirty() {
  return git(['status', '--porcelain']);
}

function runStep(step) {
  var started = Date.now();
  var shell = process.platform === 'win32';
  var r = spawnSync(step.cmd[0], step.cmd.slice(1), { cwd: ROOT, stdio: 'inherit', shell: shell });
  return { name: step.name, ok: r.status === 0, seconds: Math.round((Date.now() - started) / 1000) };
}

/** The proof block for these results. */
function block(tree, commit, results, skipped) {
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
    'commit: `' + commit + '`',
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

/** Why a body's proof does not prove this tree (empty when it does). */
function proofProblems(body, tree) {
  var start = body.indexOf(START);
  var end = body.indexOf(END);
  if (start === -1 || end < start) return ['no proof block: run `npm run prove -- --body <file>` and paste the block'];
  var text = body.slice(start, end);
  var problems = [];
  var proved = /tree: `([0-9a-f]{40}|[0-9a-f]{64})`/.exec(text);
  if (!proved) problems.push('the proof names no tree');
  else if (proved[1] !== tree) problems.push('the proof is of tree ' + proved[1].slice(0, 12) + ', not this one (' + tree.slice(0, 12) + '): prove again');
  STEPS.forEach(function (step) {
    var row = new RegExp('^\\| ' + step.name + ' \\| (pass|skipped|\\*\\*FAIL\\*\\*) \\|', 'm').exec(text);
    if (!row) problems.push('step ' + step.name + ' is missing');
    else if (row[1] === '**FAIL**') problems.push('step ' + step.name + ' failed');
    else if (row[1] === 'skipped' && !step.optional) problems.push('step ' + step.name + ' was skipped; it is required');
  });
  return problems;
}

function verify(body, tree) {
  var problems = proofProblems(body, tree);
  problems.forEach(function (p) { console.log('Proof: ' + p); });
  console.log(problems.length ? 'Proof check: FAILED' : 'Proof check: passed (tree ' + tree.slice(0, 12) + ')');
  return problems.length ? 1 : 0;
}

function parseArgs(argv) {
  var opts = { skip: [] };
  for (var i = 0; i < argv.length; i += 1) {
    var a = argv[i];
    if (a === '--body') opts.body = argv[++i];
    else if (a === '--skip') opts.skip.push(argv[++i]);
    else if (a === '--verify') opts.verify = argv[++i];
    else if (a === '--verify-event') opts.verifyEvent = argv[++i];
    else if (a === '--repo') opts.repo = argv[++i];
    else throw new Error('unknown argument: ' + a);
  }
  return opts;
}

function prove(opts) {
  if (dirty()) {
    console.error('The checkout has uncommitted changes: commit them first, so the proof names what it tested.\n' + dirty());
    return 2;
  }
  var tree = treeOf('HEAD');
  var commit = git(['rev-parse', 'HEAD']);
  var steps = STEPS.filter(function (s) { return opts.skip.indexOf(s.name) === -1; });
  var results = steps.map(function (step) {
    console.log('\n=== prove: ' + step.name + ' ===');
    return runStep(step);
  });
  if (dirty()) {
    results.push({ name: 'clean-after', ok: false, seconds: 0 });
    console.error('The checks changed tracked files (a stale write_on.html?):\n' + dirty());
  }
  var proof = block(tree, commit, results, opts.skip);
  console.log('\n' + proof);
  if (opts.body) {
    var bodyPath = path.resolve(opts.body);
    var old = fs.existsSync(bodyPath) ? fs.readFileSync(bodyPath, 'utf8') : '';
    fs.writeFileSync(bodyPath, withBlock(old, proof));
    console.log('\nWrote the proof into ' + bodyPath);
  }
  return results.every(function (r) { return r.ok; }) ? 0 : 1;
}

function main(argv) {
  var opts = parseArgs(argv);
  if (opts.repo) gitDir = path.resolve(opts.repo);
  if (opts.verify) return verify(fs.readFileSync(opts.verify, 'utf8'), treeOf('HEAD'));
  if (opts.verifyEvent) {
    var event = JSON.parse(fs.readFileSync(opts.verifyEvent, 'utf8'));
    var pr = event.pull_request || {};
    return verify(pr.body || '', treeOf(pr.head && pr.head.sha ? pr.head.sha : 'HEAD'));
  }
  return prove(opts);
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { block: block, withBlock: withBlock, proofProblems: proofProblems, STEPS: STEPS, START: START, END: END };
