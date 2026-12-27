'use strict';

// The proof block (scripts/prove.js): what it records, and what CI's Proof check accepts.
var test = require('node:test');
var assert = require('node:assert/strict');
var Prove = require('../scripts/prove.js');

var TREE = 'a'.repeat(40);
var COMMIT = 'b'.repeat(40);

function results(overrides) {
  return Prove.STEPS.filter(function (s) { return !s.optional; }).map(function (s) {
    return { name: s.name, ok: !(overrides && overrides[s.name] === false), seconds: 1 };
  });
}

test('a passing proof of this tree is accepted, optional steps skipped or not', function () {
  var proof = Prove.block(TREE, COMMIT, results(), ['visual']);
  assert.deepEqual(Prove.proofProblems('Description\n\n' + proof, TREE), []);
});

test('SHA-256 repositories (64-character ids, as this one) prove alike', function () {
  var tree = 'e'.repeat(64);
  var proof = Prove.block(tree, 'f'.repeat(64), results(), ['visual']);
  assert.deepEqual(Prove.proofProblems(proof, tree), []);
  assert.match(Prove.proofProblems(proof, 'a'.repeat(64))[0], /not this one/);
});

test('a proof of another tree is stale', function () {
  var proof = Prove.block(TREE, COMMIT, results(), ['visual']);
  assert.match(Prove.proofProblems(proof, 'c'.repeat(40))[0], /not this one/);
});

test('a failed, missing or skipped required step is refused', function () {
  var failed = Prove.block(TREE, COMMIT, results({ browser: false }), ['visual']);
  assert.deepEqual(Prove.proofProblems(failed, TREE), ['step browser failed']);
  var skipped = Prove.block(TREE, COMMIT, results().filter(function (r) { return r.name !== 'package'; }), ['package', 'visual']);
  assert.deepEqual(Prove.proofProblems(skipped, TREE), ['step package was skipped; it is required']);
  var missing = Prove.block(TREE, COMMIT, results().filter(function (r) { return r.name !== 'lint'; }), ['visual']);
  assert.deepEqual(Prove.proofProblems(missing, TREE), ['step lint is missing']);
});

test('a body without a proof, or a proof without a tree, is refused', function () {
  assert.match(Prove.proofProblems('Just a description', TREE)[0], /no proof block/);
  var noTree = Prove.START + '\n' + Prove.END;
  assert.ok(Prove.proofProblems(noTree, TREE).indexOf('the proof names no tree') !== -1);
});

test('withBlock appends a proof, then replaces it rather than adding a second', function () {
  var first = Prove.withBlock('Description\n', Prove.block(TREE, COMMIT, results(), []));
  var second = Prove.withBlock(first, Prove.block('d'.repeat(40), COMMIT, results(), []));
  assert.equal(second.split(Prove.START).length, 2, 'one block');
  assert.ok(second.startsWith('Description\n\n'));
  assert.match(second, /tree: `d{40}`/);
});

// Proving the head merged with main (docs/adr/0018): the block still names the head's tree, so a
// new commit makes it stale, and records what was merged; a later main doesn't make it stale.
var MAIN = 'c'.repeat(40);
var MERGED_TREE = 'd'.repeat(40);
function onBase(sha) { return sha === MAIN; }

test('a merged proof names the head tree and what it merged, and verifies while that main is on the base', function () {
  var proof = Prove.block(TREE, COMMIT, results(), ['visual'], { main: MAIN, tree: MERGED_TREE });
  assert.match(proof, /^tree: `a{40}`$/m, 'tree is the head tree');
  assert.match(proof, /^merged-main: `c{40}`$/m);
  assert.match(proof, /^merged-tree: `d{40}`$/m);
  assert.deepEqual(Prove.proofProblems(proof, TREE, onBase), []);
});

test('a merged proof is stale on a new head commit, not on a later main', function () {
  var proof = Prove.block(TREE, COMMIT, results(), ['visual'], { main: MAIN, tree: MERGED_TREE });
  assert.match(Prove.proofProblems(proof, 'e'.repeat(40), onBase)[0], /not this one/);
  function laterMain(sha) { return sha === MAIN; } // main has moved on; MAIN is still on it
  assert.deepEqual(Prove.proofProblems(proof, TREE, laterMain), []);
});

test('a merged proof whose main commit is not on the base branch is refused, and so is one nothing can check', function () {
  var proof = Prove.block(TREE, COMMIT, results(), ['visual'], { main: MAIN, tree: MERGED_TREE });
  assert.match(Prove.proofProblems(proof, TREE, function () { return false; })[0], /merged main .* is not on the base branch/);
  assert.match(Prove.proofProblems(proof, TREE)[0], /merged main .* is not on the base branch/);
});

test('an old-format proof (no merge) still verifies, with or without a base check', function () {
  var proof = Prove.block(TREE, COMMIT, results(), ['visual']);
  assert.doesNotMatch(proof, /merged-/);
  assert.deepEqual(Prove.proofProblems(proof, TREE), []);
  assert.deepEqual(Prove.proofProblems(proof, TREE, function () { return false; }), []);
});

test('a conflict with main is one failed merge-main row naming the files, and is refused', function () {
  var proof = Prove.block(TREE, COMMIT, [{ name: 'merge-main', ok: false, seconds: 0 }], [],
    { main: MAIN, conflicts: ['src/app.js', 'README.md'] });
  assert.match(proof, /^\| merge-main \| \*\*FAIL\*\* \|/m);
  assert.match(proof, /^conflicts: `src\/app.js`, `README.md`$/m);
  assert.doesNotMatch(proof, /merged-tree/);
  var problems = Prove.proofProblems(proof, TREE, onBase);
  assert.equal(problems[0], 'merge-main failed: it conflicts with main in src/app.js, README.md (merge main, resolve, commit, prove again)');
});

test('parseArgs takes --merge-main, --main and --base', function () {
  var opts = Prove.parseArgs(['--merge-main', '--main', 'abc', '--base', 'origin/x', '--body', 'pr.md']);
  assert.equal(opts.mergeMain, true);
  assert.equal(opts.main, 'abc');
  assert.equal(opts.base, 'origin/x');
  assert.equal(opts.body, 'pr.md');
  assert.equal(Prove.parseArgs([]).main, 'origin/main');
});

test('npm run prove proves the head merged with main by default', function () {
  var pkg = require('../package.json');
  assert.equal(pkg.scripts.prove, 'node scripts/prove.js --merge-main');
});

test('the Proof workflow checks out full history, so the verifier can see main', function () {
  var yml = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '.github', 'workflows', 'proof.yml'), 'utf8');
  assert.match(yml, /path: pr\n\s+fetch-depth: 0/);
});

test('no Proof run is ever cancelled for another: a cancelled one that is the newest on a head blocks its merge', function () {
  var yml = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '.github', 'workflows', 'proof.yml'), 'utf8');
  assert.doesNotMatch(yml, /^\s*(concurrency|cancel-in-progress):/m);
  assert.match(yml, /types: \[opened, synchronize, reopened, edited, ready_for_review\]/, 'and it still judges every change of the head or the description');
});
