'use strict';

// The offline takes and trims (src/offline-takes.js; stream #187, core-split, ADR 0039): the cuts a
// Trim proposes and how one is applied, the takes offered with no AI, and the checks that keep a
// take distinct. Every expectation is worked by hand from the fixture.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var OfflineTakes = require('../src/offline-takes.js');

function docOf(markdown) {
  return Core.parseWorkingMarkdown(markdown);
}

function withoutIds(proposals) {
  return proposals.map(function (p) {
    return { phrase: p.phrase, rawMatch: p.rawMatch, replacement: p.replacement, wordsSaved: p.wordsSaved, reason: p.reason };
  });
}

/* ---- Trims ---- */

test('A 20 % trim of a 7-word line proposes only the one cut that covers the 1 word asked for', function () {
  var doc = docOf('In order to win, we really tried.');
  var proposals = OfflineTakes.proposeOfflineTrims(doc, 20);
  assert.deepEqual(withoutIds(proposals), [
    { phrase: 'In order to', rawMatch: 'In order to', replacement: 'to', wordsSaved: 2, reason: 'Wordy infinitive' }
  ]);
  assert.equal(proposals[0].blockId, doc.blocks[0].id);
  assert.match(proposals[0].id, /^trim_/);
});

test('A wordy phrase that is swapped comes before a filler that is only cut', function () {
  var doc = docOf('In order to win, we really tried.');
  assert.deepEqual(withoutIds(OfflineTakes.proposeOfflineTrims(doc, 80)), [
    { phrase: 'In order to', rawMatch: 'In order to', replacement: 'to', wordsSaved: 2, reason: 'Wordy infinitive' },
    { phrase: 'really', rawMatch: 'really ', replacement: '', wordsSaved: 1, reason: 'Filler modifier' }
  ]);
});

test('A trim target below 5 % is read as 5 % and one above 80 % as 80 %; no target is 20 %', function () {
  // 19 words: 5 % asks for 1 word, 20 % for 4, 80 % for 15
  var doc = docOf('In order to win, we really tried, due to the fact that it was very, very hard to quit.');
  var phrases = function (pct) {
    return OfflineTakes.proposeOfflineTrims(doc, pct).map(function (p) { return p.phrase; });
  };
  var all = ['due to the fact that', 'In order to', 'really', 'very'];
  assert.deepEqual(phrases(5), ['due to the fact that']);
  assert.deepEqual(phrases(1), phrases(5));
  assert.deepEqual(phrases(80), all);
  assert.deepEqual(phrases(99), all);
  assert.deepEqual(phrases(undefined), phrases(20));
  assert.deepEqual(phrases('x'), phrases(20));
});

test('A trim never reaches into a ghost, a take, code, an image, a heading or a ghosted block', function () {
  var doc = docOf([
    '# In order to win',
    '',
    '{~~in order to~~} {in order to || >to} `in order to` ![in order to](a.png)'
  ].join('\n'));
  assert.deepEqual(OfflineTakes.proposeOfflineTrims(doc, 80), []);
  var ghosted = docOf('In order to win.');
  ghosted.blocks[0].ghosted = true;
  assert.deepEqual(OfflineTakes.proposeOfflineTrims(ghosted, 80), []);
});

test('No draft, or one with no blocks, has nothing to trim', function () {
  assert.deepEqual(OfflineTakes.proposeOfflineTrims(null, 20), []);
  assert.deepEqual(OfflineTakes.proposeOfflineTrims({}, 20), []);
});

test('The same cut twice in a block is proposed once, whatever its case', function () {
  var doc = docOf('In order to win, in order to lose.');
  assert.deepEqual(OfflineTakes.proposeOfflineTrims(doc, 80).map(function (p) { return p.phrase; }), ['In order to']);
});

test('At 30 % or more, a paragraph\'s last sentence of 5 words or more is a candidate; a heading line or a short one is not', function () {
  var doc = docOf('He was quick. She waited a very long time for the late bus today.');
  var at20 = OfflineTakes.proposeOfflineTrims(doc, 20).map(function (p) { return p.phrase; });
  assert.deepEqual(at20, ['very']);
  var at50 = OfflineTakes.proposeOfflineTrims(doc, 50);
  assert.deepEqual(withoutIds(at50).pop(), {
    phrase: 'She waited a very long time for the late bus today.',
    rawMatch: 'She waited a very long time for the late bus today.',
    replacement: '',
    wordsSaved: 11,
    reason: 'Aggressive 50% cut candidate'
  });
  var short = docOf('He ran. She sat down now.');
  assert.deepEqual(OfflineTakes.proposeOfflineTrims(short, 50), []);
  var one = docOf('She waited a very long time for the late bus today.');
  assert.deepEqual(OfflineTakes.proposeOfflineTrims(one, 50).map(function (p) { return p.reason; }), ['Filler modifier']);
});

test('A trim applied ghosts the phrase and puts the replacement after it', function () {
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant('We go in order to win.', { phrase: 'in order to', replacement: 'to' }),
    { text: 'We go {~~in order to~~} to win.', applied: true }
  );
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant('We go in order to win.', { phrase: 'in order to', replacement: '' }),
    { text: 'We go {~~in order to~~} win.', applied: true }
  );
});

test('A trim of words inside bold or italic keeps the ghost and the replacement in that style', function () {
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant('In order to win, we **really tried hard**.', { phrase: 'really ', replacement: '' }),
    { text: 'In order to win, we {~~**really** ~~}**tried hard**.', applied: true }
  );
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant('We **go in order to win** now.', { phrase: 'in order to', replacement: 'to' }),
    { text: 'We **go** {~~**in order to**~~} **to win** now.', applied: true }
  );
});

test('A trim of a phrase the line does not hold, or that sits in a take or a ghost, is not applied', function () {
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant('We go in order to win.', { phrase: 'nowhere', replacement: '' }),
    { text: 'We go in order to win.', applied: false }
  );
  var res = OfflineTakes.applyTrimToVariant('{in order to || >to} go {~~in order to~~}', { phrase: 'in order to', replacement: 'to' });
  assert.equal(res.applied, false);
});

test('A trim is applied once, to the first place the phrase stands', function () {
  assert.equal(
    OfflineTakes.applyTrimToVariant('a in order to b in order to c', { phrase: 'in order to', replacement: '' }).text,
    'a {~~in order to~~} b in order to c'
  );
});

/* ---- Telling a take from what is already there ---- */

test('A take is a replica of the text, or of a take already there, in any dressing', function () {
  ['Clutter', 'clutter', 'CLUTTER.', '"Clutter"', '**Clutter**', 'Clutter (alt)', 'Take: Clutter', 'Option 2: Clutter', 'Clutter [alt]', '<<Clutter>>']
    .forEach(function (dressed) {
      assert.equal(OfflineTakes.isReplicaAlternative(dressed, ['Clutter']), true, dressed);
    });
  assert.equal(OfflineTakes.isReplicaAlternative('Noise', ['Clutter', 'Excess']), false);
  assert.equal(OfflineTakes.isReplicaAlternative('Excess', ['Clutter', 'Excess']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Clutter', 'Clutter'), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Noise', null), false);
});

test('Nothing, a blank, or a model\'s own chatter is never a take', function () {
  assert.equal(OfflineTakes.isReplicaAlternative(null, []), true);
  assert.equal(OfflineTakes.isReplicaAlternative('   ', []), true);
  assert.equal(OfflineTakes.isReplicaAlternative('[]', []), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Here are some options', []), true);
  assert.equal(OfflineTakes.isReplicaAlternative('[tighter take]', []), true);
  assert.equal(OfflineTakes.isReplicaAlternative('"."', []), true);
});

test('A take\'s label, quotes and markers come off before it is compared', function () {
  assert.equal(OfflineTakes.unwrapTrivialAltDecorator('Take (2): "Clutter" (alt)'), 'Clutter');
  assert.equal(OfflineTakes.unwrapTrivialAltDecorator('<<Option 3 - Noise>>'), 'Noise');
  assert.equal(OfflineTakes.unwrapTrivialAltDecorator('Noise \u2014 put more plainly.'), 'Noise');
  assert.equal(OfflineTakes.normalizeAltComparisonKey('  1. \u201cClutter!\u201d  '), 'clutter');
  assert.equal(OfflineTakes.normalizeAltComparisonKey('<< **Mixed   Case** >>'), 'mixed case');
});

test('Distinct takes keep the first of each, in order, up to three unless told otherwise', function () {
  var candidates = ['Clutter', '"Noise"', 'noise.', { text: 'Hush' }, { option: 'Hum' }, { alternative: 'Buzz' }, null, 5, '', 'Excess'];
  assert.deepEqual(OfflineTakes.filterDistinctAlternatives(candidates, 'Clutter', ['Excess'], 3), ['Noise', 'Hush', 'Hum']);
  assert.deepEqual(OfflineTakes.filterDistinctAlternatives(candidates, 'Clutter', ['Excess'], 10), ['Noise', 'Hush', 'Hum', 'Buzz']);
  assert.deepEqual(OfflineTakes.filterDistinctAlternatives(candidates, 'Clutter', null, 0), ['Noise', 'Hush', 'Hum']);
  assert.deepEqual(OfflineTakes.filterDistinctAlternatives('not a list', 'Clutter', [], 3), []);
});

test('A model\'s bullet, number, quotes and << >> are taken off a take, unless the text itself has them', function () {
  var clean = function (take, target) { return OfflineTakes.filterDistinctAlternatives([take], target, [], 3)[0]; };
  assert.equal(clean('- Hush', 'Noise'), 'Hush');
  assert.equal(clean('2) Hush', 'Noise'), 'Hush');
  assert.equal(clean('* Hush', 'Noise'), 'Hush');
  assert.equal(clean('<<Hush>>', 'Noise'), 'Hush');
  assert.equal(clean('"Hush"', 'Noise'), 'Hush');
  assert.equal(clean('\u201cHush\u201d', 'Noise'), 'Hush');
  assert.equal(clean("'Hush'", 'Noise'), 'Hush');
  assert.equal(clean("'it's'", 'Noise'), "'it's'");
  assert.equal(clean('"Hush"', '"Noise"'), '"Hush"');
  assert.equal(clean('- Hush', '- Noise'), '- Hush');
  assert.equal(clean('<<Hush>>', 'Mark <<Noise>> here'), '<<Hush>>');
});

/* ---- The offline dictionary ---- */

test('A listed word offers its three takes in its own case and ending', function () {
  var take = function (word) { return OfflineTakes.suggestOfflineAlternatives(word, '', '', []); };
  assert.deepEqual(take('thing'), { alternatives: ['detail', 'piece', 'element'], source: 'offline' });
  assert.deepEqual(take('Thing').alternatives, ['Detail', 'Piece', 'Element']);
  assert.deepEqual(take('THING').alternatives, ['DETAIL', 'PIECE', 'ELEMENT']);
  assert.deepEqual(take('thing,').alternatives, ['detail,', 'piece,', 'element,']);
});

test('A plural, an adverb or a past form of a listed word is found by its base', function () {
  var take = function (word) { return OfflineTakes.suggestEchoTakes(word, ''); };
  assert.deepEqual(take('things'), ['details', 'pieces', 'parts']);
  assert.deepEqual(take('sections'), ['parts', 'passages', 'beats']);
  assert.deepEqual(take('thoughts'), ['hunches', 'notions', 'ideas']);
  assert.deepEqual(take('slowly'), ['unhurriedly', 'deliberately', 'sluggishly']);
  assert.deepEqual(take('used'), ['relied on', 'chosen', 'applied']);
  assert.deepEqual(take('zzzq'), []);
});

test('A name every object has is not a word in the list', function () {
  var takes = OfflineTakes.suggestEchoTakes('constructor', '').concat(OfflineTakes.suggestOfflineAlternatives('toString', '', '', []).alternatives);
  takes.forEach(function (take) {
    assert.equal(typeof take, 'string');
  });
});

test('No text, a blank or a word with no take offers nothing', function () {
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('', '', '', []), { alternatives: [], source: 'offline' });
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives(null, '', '', []), { alternatives: [], source: 'offline' });
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('zzzq', '', '', []).alternatives, []);
  assert.deepEqual(OfflineTakes.suggestEchoTakes('', ''), []);
  assert.deepEqual(OfflineTakes.suggestEchoTakes(null, ''), []);
});

test('A word never offers a take the page already shows', function () {
  var shown = OfflineTakes.suggestOfflineAlternatives('thing', '', '', ['detail', 'Piece']).alternatives;
  assert.equal(shown[0], 'element');
  assert.equal(shown.indexOf('detail'), -1);
  assert.equal(shown.indexOf('piece'), -1);
});

test('A phrase is tightened, its opener dropped, and listed words swapped, as genuine edits only', function () {
  var take = function (text, steer) { return OfflineTakes.suggestOfflineAlternatives(text, '', steer, []).alternatives; };
  assert.deepEqual(take('We go in order to win'), ['We go to win', 'We go in order to.']);
  assert.deepEqual(take('There are things to do'), ['Things to do', 'There are details to do', 'There are pieces to do']);
  assert.deepEqual(take('Perhaps the big thing'), ['The big thing', 'Perhaps the sweeping detail', 'Perhaps the substantial detail']);
});

test('A long phrase also offers its first 72 % as a shorter take, with its closing mark, unless steered', function () {
  var text = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa!';
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives(text, '', '', []).alternatives, [
    'Alpha beta gamma delta epsilon zeta eta theta!'
  ]);
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives(text, '', 'bolder', []).alternatives, []);
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('Alpha beta gamma delta epsilon, zeta', '', '', []).alternatives, [
    'Alpha beta gamma delta epsilon.'
  ]);
});

test('Echo Radar offers the word\'s takes in its case, none the same as the word', function () {
  assert.deepEqual(OfflineTakes.suggestEchoTakes('Thing', 'A <<Thing>> here'), ['Detail', 'Piece', 'Element']);
});

/* ---- Level and context ---- */

test('A take is for a word, a phrase, a sentence or a paragraph by the text and where it was asked for', function () {
  assert.equal(OfflineTakes.inferAlternativeLevel('clear', 'inline'), 'word');
  assert.equal(OfflineTakes.inferAlternativeLevel('**clear**', 'inline'), 'word');
  assert.equal(OfflineTakes.inferAlternativeLevel('', 'inline'), 'word');
  assert.equal(OfflineTakes.inferAlternativeLevel('a clear plain way', 'inline'), 'phrase');
  assert.equal(OfflineTakes.inferAlternativeLevel('a clear plain way.', 'inline'), 'sentence');
  assert.equal(OfflineTakes.inferAlternativeLevel('a clear \u201cquote.\u201d', 'inline'), 'phrase');
  assert.equal(OfflineTakes.inferAlternativeLevel('one two three four five six seven', 'inline'), 'sentence');
  assert.equal(OfflineTakes.inferAlternativeLevel('clear', 'block'), 'paragraph');
});

function contextDoc() {
  var doc = docOf('# Title\n\nOne.\n\nTwo here.\n\nThree {~~hidden~~} ok.\n\nFour.\n\nFive.\n\nSix.');
  doc.title = 'The Title';
  return doc;
}

test('A take\'s context marks the target in its block, with two blocks each side and the title', function () {
  var doc = contextDoc();
  var context = OfflineTakes.buildAlternativeContext(doc, { mode: 'inline', blockId: doc.blocks[3].id, targetText: 'ok' });
  assert.equal(context, 'Title: The Title\n\nOne.\n\nTwo here.\n\nThree <<ok>>.\n\nFour.\n\nFive.');
  assert.equal(context.indexOf('hidden'), -1, 'a ghost is never sent');
  assert.equal(context.indexOf('Six.'), -1, 'only two blocks after');
});

test('A block\'s whole text is marked when the take is for the block or the target is not in it', function () {
  var doc = docOf('One.\n\nTwo here.');
  var id = doc.blocks[1].id;
  assert.equal(OfflineTakes.buildAlternativeContext(doc, { mode: 'block', blockId: id, targetText: 'Two here.' }), 'Title: Untitled\n\nOne.\n\n<<Two here.>>');
  assert.equal(OfflineTakes.buildAlternativeContext(doc, { mode: 'inline', blockId: id, targetText: 'absent' }), 'Title: Untitled\n\nOne.\n\n<<Two here.>>');
  assert.equal(OfflineTakes.buildAlternativeContext(doc, { mode: 'inline', blockId: id, targetText: 'here' }), 'Title: Untitled\n\nOne.\n\nTwo <<here>>.');
});

test('A take\'s context from tokens marks the token and reads each other take as the option shown', function () {
  var doc = docOf('One.');
  var tokens = Core.parseInlineTokens('We {pick || >choose} the {~~old~~} way ');
  var index = tokens.findIndex(function (t) { return t.kind === 'alt'; });
  var context = OfflineTakes.buildAlternativeContext(doc, { mode: 'inline', tokens: tokens, tokenIndex: index, targetText: 'choose' });
  assert.equal(context, 'We <<choose>> the way');
  assert.equal(
    OfflineTakes.buildAlternativeContext(doc, { mode: 'inline', tokens: [{ kind: 'alt', options: ['a', 'b'], active: 5 }, { kind: 'text', value: 'x' }, null], tokenIndex: 1, targetText: 'x' }),
    'b<<x>>'
  );
  assert.equal(
    OfflineTakes.buildAlternativeContext(doc, { mode: 'inline', tokens: [{ kind: 'text', value: 'x' }, { kind: 'alt' }, { kind: 'note' }], tokenIndex: 0, targetText: 'x' }),
    '<<x>>'
  );
});

test('A target with no block of its own, or no target, is marked alone or is empty', function () {
  var doc = docOf('One.');
  assert.equal(OfflineTakes.buildAlternativeContext(doc, { targetText: '**bold**' }), '<<bold>>');
  assert.equal(OfflineTakes.buildAlternativeContext(doc, {}), '');
  assert.equal(OfflineTakes.buildAlternativeContext(null, undefined), '');
});

test('A context longer than 1,400 characters is cut around the marked target', function () {
  var long = [];
  for (var i = 0; i < 6; i += 1) long.push(('Word' + i + ' ').repeat(120).trim() + '.');
  var doc = docOf(long.join('\n\n'));
  var id = doc.blocks[3].id;
  var context = OfflineTakes.buildAlternativeContext(doc, { mode: 'block', blockId: id, targetText: 'x' });
  assert.equal(context.length <= 1400, true);
  assert.ok(context.indexOf('<<Word3') !== -1);
  var lastBlock = OfflineTakes.buildAlternativeContext(doc, { mode: 'block', blockId: doc.blocks[5].id, targetText: 'x' });
  assert.equal(lastBlock.length <= 1400, true);
  assert.ok(lastBlock.slice(-1) === '.' || lastBlock.slice(-2) === '>>');
});

/* ---- The old flat reading of a line with stray marks ---- */

test('A line whose marks read only the old flat way is trimmed inside the run that holds the phrase', function () {
  var trim = function (line, replacement) {
    return OfflineTakes.applyTrimToVariant(line, { phrase: 'in order to', replacement: replacement }).text;
  };
  assert.equal(Core.readsFlat('*a in order to** b*'), true);
  assert.equal(trim('*a in order to** b*', 'to'), '*a *{~~*in order to*~~} *to** b*');
  assert.equal(trim('*a in order to** b*', ''), '*a *{~~*in order to*~~}* b*');
  assert.equal(trim('*in order to** b*', 'to'), '{~~*in order to*~~} *to** b*');
  assert.equal(trim('*in order to** b*', ''), '{~~*in order to*~~}* b*');
});

/* ---- Endings: the rule, not a word list ---- */

test('A word with an ending takes the listed word\'s takes in that ending', function () {
  var take = function (word) { return OfflineTakes.suggestEchoTakes(word, ''); };
  assert.deepEqual(take('easies'), ['effortlesses', 'lights', 'directs'], '-s, and -es after s, sh, ch, x, z');
  assert.deepEqual(take('manies'), ['dozens of', 'plenty of', 'a handful of'], 'a take of several words is left as it is');
  assert.deepEqual(take('reallies'), ['genuinelies', 'trulies', 'plainlies'], '-ies for a take that ends in a consonant and y');
  assert.deepEqual(take('greatly'), ['remarkably', 'vividly', 'decisively'], '-le becomes -ly');
  assert.deepEqual(take('reallyly'), ['genuinelily', 'trulily', 'plainlily'], '-y becomes -ily');
  assert.deepEqual(take('showed'), ['revealed', 'surfaced', 'proved'], '-e takes -d, any other ending -ed');
  assert.deepEqual(take('closed'), ['finished', 'sealed'], 'a take of several words is left out');
});

// FW-12 (stream #259, F2): the Lab ghosts the filler it found, not the same words used as a noun.
test('a trim can pass over an occurrence its finding did not mean', function () {
  var text = 'In every kind of weather it is kind of cold.';
  var second = function (value, idx) { return idx > 20; };
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant(text, { phrase: 'kind of', replacement: '', accept: second }),
    { text: 'In every kind of weather it is {~~kind of~~} cold.', applied: true }
  );
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant(text, { phrase: 'kind of', replacement: '', accept: function () { return false; } }),
    { text: text, applied: false }
  );
  assert.deepEqual(
    OfflineTakes.applyTrimToVariant('A {~~kind of~~} day, kind of.', { phrase: 'kind of', replacement: '', accept: function () { return true; } }),
    { text: 'A {~~kind of~~} day, {~~kind of~~}.', applied: true }
  );
});
