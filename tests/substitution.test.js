'use strict';

// A {~~…~~} pair that holds ~> is plain typed text (the cut, removal 15; ADR 0008): CriticMarkup's
// substitution, written as the app writes a ghost. Read as a ghost, both its words would drop out of
// every export unseen. Every other ghost reads and writes as before.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Runs = require('../src/inline-runs.js');
var Find = require('../src/find.js');
var Tables = require('../src/tables.js');
var Offline = require('../src/offline-takes.js');
var Critic = require('../src/critic-plain.js');
var Words = require('../src/words.js');
var Alternatives = require('../src/alternatives.js');
var Docx = require('../src/docx.js');
var Latex = require('../src/latex.js');

var SUB = '{~~old~>new~~}';
var TWO = 'A ' + SUB + ' and {~~a~>b~~} end.';

function kinds(md) { return Core.parseInlineTokens(md).map(function (t) { return t.kind; }); }
function shown(md) { return Runs.parseInlineRuns(md).map(function (r) { return r.text; }).join(''); }
function marked(md) { return Runs.parseInlineRuns(md).filter(function (r) { return r.strike || r.italic || r.bold; }); }
function doc(md) { return Core.parseWorkingMarkdown(md, { title: 'T' }); }

test('a pair with ~> is text: no ghost, and the words stay in the clean text', function () {
  ['{~~old~>new~~}', '{~~~>new~~}', '{~~old~>~~}', '{~~a || b~>c~~}', '{~~x^[n]~>y~~}', '{~~one\ntwo~>three~~}'].forEach(function (md) {
    var line = 'It is ' + md + ' now.';
    assert.deepEqual(kinds(line), ['text'], md);
    assert.equal(Core.resolveInlineClean(line), line, md);
    assert.equal(Core.serializeInlineTokens(Core.parseInlineTokens(line)), line, md);
  });
});

test('every other ghost reads as before, one that begins with > among them', function () {
  [['{~~very~~}', 'very'], ['{~~>5%~~}', '>5%'], ['{~~a ~ > b~~}', 'a ~ > b'], ['{~~x~~y~~}', 'x~~y']].forEach(function (pair) {
    var tokens = Core.parseInlineTokens('It is ' + pair[0] + ' now.');
    assert.deepEqual(tokens.map(function (t) { return t.kind; }), ['text', 'ghost', 'text'], pair[0]);
    assert.equal(tokens[1].text, pair[1]);
    assert.equal(Core.serializeInlineTokens(tokens), 'It is ' + pair[0] + ' now.');
  });
  assert.equal(Core.resolveInlineClean('It is {~~very~~} cheap.'), 'It is cheap.');
  assert.deepEqual(kinds(SUB + ' {~~gone~~} ' + SUB), ['text', 'ghost', 'text']);
});

test('shown as typed: nothing struck or slanted, two marks in a line included', function () {
  [SUB, TWO, '{~~*old*~>**new**~~}', TWO + ' ~~', '**bold ' + TWO + '**'].forEach(function (md) {
    assert.equal(shown(md).replace(/\*\*(?=bold|$)/g, ''), md.replace(/\*\*(?=bold|$)/g, ''), md);
    assert.equal(Runs.parseInlineRuns(md).filter(function (r) { return r.strike || r.italic; }).length, 0, md);
  });
  assert.deepEqual(marked(TWO), []);
  assert.deepEqual(Runs.parseInlineRuns(SUB + ' ~~struck~~').filter(function (r) { return r.strike; }).map(function (r) { return r.text; }), ['struck']);
  assert.equal(shown('a  b ' + SUB), 'a  b ' + SUB);
  assert.equal(shown('[' + TWO + '](http://x.y)'), TWO);
});

test('counted, found and replaced as typed text', function () {
  assert.equal(Words.plainText(TWO), TWO);
  assert.equal(Core.countWords(TWO), Words.countWords(TWO));
  var found = Find.findInText(TWO, '~>', {});
  assert.equal(found.length, 2);
  assert.equal(Find.findInText(SUB, 'old', {}).length, 1);
  assert.equal(Find.findInText('{~~a || b~>c~~}', '||', {}).length, 1);
  assert.equal(Find.findInText('**odd **words ' + SUB, 'new', {}).length, 1);
});

test('the working .md and back, and every export, keep the marks', function () {
  var md = '# Title\n\n' + TWO + '\n\n{++added++} {--cut--} {>>note<<} {==highlight==}\n';
  var draft = doc(md);
  assert.equal(Core.serializeWorkingMarkdown(draft), '<!-- title: T -->\n\n' + md);
  assert.equal(Core.serializeCleanMarkdown(draft), md);
  assert.equal(Critic.markdown(draft, Core), md);
  var word = Buffer.from(Docx.exportDocxBytes(draft)).toString('utf8');
  assert.ok(word.indexOf('{~~old~&gt;new~~}') !== -1);
  assert.doesNotMatch(word, /<w:strike\/>/);
  assert.match(Latex.exportLatex(draft), /old/);
});

test('words with ~> in them are not ghosted: they would not read back as a ghost', function () {
  assert.equal(Core.newGhostHolds('A ', 'x ~> y', ' b'), false);
  assert.equal(Core.newGhostHolds('A ', 'very', ' b'), true);
  assert.equal(Core.newGhostHolds('A ', '>5%', ' b'), true);
  var trim = Offline.applyTrimToVariant('Go from a ~> b today.', { phrase: 'a ~> b', replacement: '' });
  assert.deepEqual(trim, { text: 'Go from a ~> b today.', applied: false });
  assert.match(Alternatives.notGhostedNote('a ~> b'), /~> in them/);
  assert.doesNotMatch(Alternatives.notGhostedNote('a ~~} b'), /~> in them/);
});

test('typing over a table cell keeps real ghosts, and takes a substitution as words', function () {
  assert.equal(Tables.putOver('a ' + SUB + ' b', 0, 'a {~~o'.length, 'Z'), null);
  assert.deepEqual(Tables.putOver('a {~~g~~} b', 0, 11, 'Z'), { text: '{~~g~~}Z', caret: 8 });
});
