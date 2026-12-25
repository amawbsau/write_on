'use strict';

// The AI style review and the smaller guide helpers, by behaviour (stream #187, style-guides-gated).
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Guides = require('../src/style-guides.js');

function draft(paragraphs) {
  return Core.createDocument({
    title: 'Test draft',
    blocks: paragraphs.map(function (p) { return Core.createBlock('p', [p]); })
  });
}

/** A transport that records the request and answers with these findings as an OpenAI reply. */
function replying(items, seen) {
  return async function (_url, opts) {
    if (seen) seen.body = opts.body;
    return { ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: typeof items === 'string' ? items : JSON.stringify(items) } }] }) };
  };
}

function review(doc, items, extra, seen) {
  return Guides.requestAiStyleReview(
    Object.assign({ provider: 'openai', apiKey: 'sk-test-key', model: 'gpt-4o', blocks: doc.blocks, guideIds: ['orwell'] }, extra || {}),
    replying(items, seen)
  );
}

test('the AI review sends the chosen guides and each block with its id, and not a ghosted or empty one', async function () {
  var doc = draft(['We utilise the tool.', '   ', 'Second paragraph.']);
  doc.blocks[2].ghosted = true;
  var seen = {};
  await review(doc, [], { guideIds: ['orwell', 'strunk'] }, seen);
  var sent = JSON.parse(seen.body);
  var text = JSON.stringify(sent);
  assert.ok(/Orwell/.test(text) && /Strunk/.test(text), 'both guides are named in the instructions');
  assert.ok(text.indexOf('[' + doc.blocks[0].id + '] We utilise the tool.') !== -1, 'a block is sent numbered by its id');
  assert.ok(text.indexOf(doc.blocks[1].id) === -1, 'a blank block is not sent');
  assert.ok(text.indexOf('Second paragraph.') === -1, 'a ghosted block is not sent');
});

test('the AI review names a guide it does not know by its id, and falls back to the default guides when none is given', async function () {
  var doc = draft(['We utilise the tool.']);
  var seen = {};
  var res = await review(doc, [], { guideIds: ['no-such-guide'] }, seen);
  assert.ok(seen.body.indexOf('no-such-guide') !== -1);
  assert.deepEqual(res.activeGuideIds, ['no-such-guide']);
  var res2 = await review(doc, [], { guideIds: [] });
  assert.deepEqual(res2.activeGuideIds, ['orwell', 'economist', 'strunk']);
});

test('an AI finding with a suggestion is a swap, and counts the words it saves', async function () {
  var doc = draft(['We make use of the tool daily.']);
  var res = await review(doc, [
    { guideId: 'orwell', blockId: doc.blocks[0].id, ruleLabel: 'Rule 2', phrase: 'make use of', suggestion: 'use', message: 'Shorter.' }
  ]);
  var f = res.findings[0];
  assert.equal(f.kind, 'swap');
  assert.equal(f.action, 'alt');
  assert.equal(f.suggestion, 'use');
  assert.equal(f.wordsSaved, 2);
  assert.equal(f.ruleLabel, 'Rule 2');
  assert.equal(f.message, 'Shorter.');
  assert.equal(f.guideId, 'orwell');
  assert.equal(res.source, 'openai');
});

test('an AI finding with no suggestion is a question that ghosts, with a label and message of its own making', async function () {
  var doc = draft(['We make use of the tool daily.']);
  var res = await review(doc, [{ guideId: 'orwell', blockId: doc.blocks[0].id, phrase: 'make use of', suggestion: '   ' }]);
  var f = res.findings[0];
  assert.equal(f.kind, 'question');
  assert.equal(f.action, 'ghost');
  assert.equal(f.suggestion, '');
  assert.equal(f.ruleLabel, 'AI Desk');
  assert.equal(f.message, 'Style suggestion from ' + f.guideName);
  assert.equal(f.wordsSaved, 3);
});

test('an AI finding never saves a negative number of words', async function () {
  var doc = draft(['Use it.']);
  var res = await review(doc, [{ guideId: 'orwell', blockId: doc.blocks[0].id, phrase: 'use', suggestion: 'make good use of' }]);
  assert.equal(res.findings[0].wordsSaved, 0);
});

test('an AI finding for a guide it does not know is shown under the first chosen guide', async function () {
  var doc = draft(['We utilise the tool.']);
  var res = await review(doc, [{ guideId: 'made-up', blockId: doc.blocks[0].id, phrase: 'utilise', suggestion: 'use' }], { guideIds: ['strunk'] });
  assert.equal(res.findings[0].guideId, 'strunk');
});

test('an AI finding for an unknown guide with no guide chosen is shown under the first guide the app has', async function () {
  var doc = draft(['We utilise the tool.']);
  var res = await review(doc, [{ guideId: 'made-up', blockId: doc.blocks[0].id, phrase: 'utilise', suggestion: 'use' }], { guideIds: ['also-unknown'] });
  assert.equal(res.findings[0].guideId, Guides.STYLE_GUIDES[0].id);
});

test('AI findings missing a phrase or a block, or not objects, are left out', async function () {
  var doc = draft(['We utilise the tool.']);
  var id = doc.blocks[0].id;
  var res = await review(doc, [null, 'text', { blockId: id }, { phrase: 'utilise' }, { guideId: 'orwell', blockId: id, phrase: 'utilise', suggestion: 'use' }]);
  assert.equal(res.findings.length, 1);
  assert.equal(res.findings[0].phrase, 'utilise');
});

test('when the AI finds nothing usable, the review shows the offline findings with the AI as its source', async function () {
  var doc = draft(['We utilise the synergy of our approach.']);
  var offline = Guides.analyzeStyleGuides(doc, ['orwell']);
  var res = await review(doc, []);
  assert.equal(res.source, 'openai');
  assert.deepEqual(res.findings.map(function (f) { return f.phrase; }), offline.findings.map(function (f) { return f.phrase; }));
  assert.deepEqual(res.scorecard, offline.scorecard);
  assert.ok(res.model);
});

test('a reply that is not a list of findings leaves the offline review in place', async function () {
  var doc = draft(['We utilise the synergy of our approach.']);
  var res = await review(doc, 'I could not find anything.');
  assert.ok(res.findings.length > 0);
  assert.equal(res.source, 'openai');
});

test('without a provider or a key the review stays offline, but a local model needs no key', async function () {
  var doc = draft(['We utilise the synergy of our approach.']);
  var none = await Guides.requestAiStyleReview({ blocks: doc.blocks }, replying([]));
  assert.equal(none.source, 'offline');
  var noKey = await Guides.requestAiStyleReview({ provider: 'openai', blocks: doc.blocks }, replying([]));
  assert.equal(noKey.source, 'offline');
  var local = await Guides.requestAiStyleReview({ provider: 'ollama', blocks: doc.blocks, guideIds: ['orwell'] }, replying([]));
  assert.equal(local.source, 'ollama');
  var bare = await Guides.requestAiStyleReview();
  assert.equal(bare.source, 'offline');
  assert.deepEqual(bare.findings, []);
});

test('the budget trimmer proposes nothing without a target, or when the draft is already within it', function () {
  var doc = draft(['We utilise the synergy of our approach in order to leverage value.']);
  assert.deepEqual(Guides.proposeBudgetTrims(doc, 0), []);
  assert.deepEqual(Guides.proposeBudgetTrims(doc, 'abc'), []);
  assert.deepEqual(Guides.proposeBudgetTrims(doc, -5), []);
  assert.deepEqual(Guides.proposeBudgetTrims(doc, 10000), []);
});

test('the budget trimmer proposes cuts until it has found enough words, and stops there', function () {
  var doc = draft(['In order to utilise the synergy we need to leverage a very large number of basically unnecessary words, and in order to be clear we say so.']);
  var cuts = Guides.proposeBudgetTrims(doc, 5);
  assert.ok(cuts.length >= 1);
  var saved = cuts.reduce(function (n, c) { return n + (c.wordsSaved || 1); }, 0);
  var last = cuts[cuts.length - 1].wordsSaved || 1;
  var over = Core.computeDocumentStats(doc).activeWords - 5;
  assert.ok(saved - last < over || cuts.length === 1, 'it stops as soon as the cuts are enough');
});

test('an alternative that follows a text takes "a" or "an" from the take it shows', function () {
  var tokens = [
    { kind: 'text', value: 'It is a ' },
    { kind: 'alt', options: ['apple', 'pear'], active: 0 },
    { kind: 'text', value: ' and a ' },
    { kind: 'alt', options: ['pear', 'orange'], active: 1 }
  ];
  var all = Guides.syncArticlesInTokens(tokens);
  assert.equal(all.changed, true);
  assert.equal(all.tokens[0].value, 'It is an ');
  assert.equal(all.tokens[2].value, ' and an ');
  var one = Guides.syncArticlesInTokens(tokens, 3);
  assert.equal(one.tokens[0].value, 'It is a ');
  assert.equal(one.tokens[2].value, ' and an ');
  assert.equal(tokens[0].value, 'It is a ', 'the tokens given are not changed');
  assert.deepEqual(Guides.syncArticlesInTokens(null), { tokens: [], changed: false });
});

test('a ghost before an alternative is read as showing nothing when "a" or "an" is chosen', function () {
  var tokens = [
    { kind: 'text', value: 'Take a ' },
    { kind: 'ghost', value: 'big ' },
    { kind: 'alt', options: ['orange'], active: 0 }
  ];
  var out = Guides.syncArticlesInTokens(tokens);
  assert.equal(out.changed, false);
});

test('an option takes a capital where it starts a sentence and its first take is capitalised', function () {
  var tokens = [
    { kind: 'text', value: 'Done. ' },
    { kind: 'alt', options: ['Quickly', 'soon'], active: 0 },
    { kind: 'text', value: ' we go.' }
  ];
  assert.equal(Guides.adaptOptionCaseForContext(tokens, 1, 'soon'), 'Soon');
  assert.equal(Guides.adaptOptionCaseForContext(tokens, 1, 'Soon'), 'Soon');
  assert.equal(Guides.adaptOptionCaseForContext(tokens, 0, 'soon'), 'soon', 'a text is not an alternative');
  assert.equal(Guides.adaptOptionCaseForContext(tokens, 1, ''), '');
  assert.equal(Guides.adaptOptionCaseForContext(null, 1, null), '');
});

test('an option keeps its case in the middle of a sentence, and after an opening quote or ghost it still starts one', function () {
  var mid = [
    { kind: 'text', value: 'We go ' },
    { kind: 'alt', options: ['Quickly', 'soon'], active: 0 }
  ];
  assert.equal(Guides.adaptOptionCaseForContext(mid, 1, 'soon'), 'soon');
  var opening = [
    { kind: 'text', value: '"' },
    { kind: 'ghost', value: 'x' },
    { kind: 'alt', options: ['Quickly'], active: 0 }
  ];
  assert.equal(Guides.adaptOptionCaseForContext(opening, 2, 'soon'), 'Soon');
});

test('a side note before an option is read past, and a new thought\'s words are read as words', function () {
  function soonAfter(token) {
    return Guides.adaptOptionCaseForContext([token, { kind: 'text', value: ' ' }, { kind: 'alt', options: ['Quickly', 'soon'], active: 1 }], 2, 'soon');
  }
  assert.equal(soonAfter({ kind: 'note', style: 'side', text: 'an aside' }), 'Soon');
  assert.equal(soonAfter({ kind: 'newthought', text: 'The day' }), 'soon');
});

test('the ear script gives a block with no sentence marks one cue, and a blank block none', function () {
  var cues = Guides.buildEarScript(draft(['no marks here', '   ']));
  assert.deepEqual(cues.map(function (c) { return c.text; }), ['no marks here']);
});

test('the Lab guide marks nothing for a draft without blocks and no lens', function () {
  assert.deepEqual(Guides.analyzeLabGuideLenses(null, []).findings, []);
  assert.deepEqual(Guides.analyzeLabGuideLenses(draft(['Fine.']), undefined).findings, []);
});

test('needsIndefiniteAn is false for nothing', function () {
  assert.equal(Guides.needsIndefiniteAn(null), false);
  assert.equal(Guides.needsIndefiniteAn('   '), false);
});

test('the guides report nothing for a missing draft', function () {
  assert.deepEqual(Guides.buildEarScript(null), []);
  assert.deepEqual(Guides.analyzeCadence(null), { blocks: [], monotonousBlocks: 0 });
});
