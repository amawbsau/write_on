'use strict';

// A tagged CriticMarkup file read, and proved to be of the draft it was made from (stream #259, slice
// K8; ADR 0092). Over made-up drafts, and as the app uses it: critic-tags.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Tagged = require('../src/critic-tagged.js');
var Core = require('../src/core.js');
var Critic = require('../src/critic-markup.js');

var MD = '# Top\n\nA {quick || >fast} plan.\n\nThe {~~very~~} end.';

function exported(md, note) {
  var doc = Core.parseWorkingMarkdown(md);
  return Critic.markdown(doc, Core, { paragraphNotes: note ? [{ blockId: doc.blocks[1].id, note: note }] : [] });
}

test('an export gives the writer\'s blocks, and the outline\'s notes on them', function () {
  var is = Tagged.read(exported(MD, 'its job'), Core);
  assert.equal(Core.writeBlocks(is.blocks), MD);
  assert.deepEqual([is.review.text.trim(), is.review.changes], [MD, 0]);
  assert.deepEqual(is.noted, [{ blockId: is.blocks[1].id, note: 'its job' }]);
  assert.deepEqual(is.review.notes, [{ block: 1, note: 'its job' }]);
});

test('with a reviewer\'s marks in it the writer\'s blocks are as they were, and the review has the marks', function () {
  var is = Tagged.read(exported(MD).replace('plan', '{++good ++}plan').replace('end', '{--end--}'), Core);
  assert.equal(Core.writeBlocks(is.blocks), MD);
  assert.equal(is.review.changes, 2);
});

test('a file that isn\'t shown to be of the draft in its last tag gives nothing', function () {
  var file = exported(MD);
  assert.equal(Tagged.read(file.replace(/\{>>wo:all.*/, ''), Core), null, 'no last tag');
  assert.equal(Tagged.read(file.replace('plan', 'plans'), Core), null, 'a letter typed');
  assert.equal(Tagged.read(file.replace('# Top\n\n', ''), Core), null, 'a block cut');
  assert.equal(Tagged.read(file.replace('--}{>>wo:ghost', '--} {>>wo:ghost'), Core), null, 'a tag moved');
  assert.equal(Tagged.read(file.replace('plan', 'plan{>>see wo:take<<}'), Core), null, 'a tag\'s letters in what the reviewer said');
  assert.equal(Tagged.read(file.replace(/\{>>wo:all.*/, exported('Other {a || b}.').match(/\{>>wo:all.*/)[0]), Core), null, 'another draft\'s last tag');
});
