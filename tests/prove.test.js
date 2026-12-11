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
