'use strict';

// The reader's report (writing help item 12): what the prompt asks, how the answer is read, and
// the rules held in code whatever the provider answers: at most five comments, each pinned to a
// phrase found in the draft, and no replacement wording.
var test = require('node:test');
var assert = require('node:assert/strict');
var Report = require('../src/readers-report.js');

var PARAS = [
  { id: 'b1', text: 'Houses' },
  { id: 'b2', text: 'Timber houses last longer than brick houses. Here is why.' },
  { id: 'b3', text: 'This matters because “damp” rots walls.' }
];

function plain(x) {
  return JSON.parse(JSON.stringify(x));
}

test('the prompt sends the draft and asks for what it says and up to five pinned comments, no wording', function () {
  var p = Report.prompts(PARAS);
  assert.match(p.user, /Timber houses last longer than brick houses\. Here is why\.\n\nThis matters/);
  assert.match(p.system, /what is this piece saying/i);
  assert.match(p.system, /five/);
  assert.match(p.system, /exact/i);
  assert.match(p.system, /never/i);
  assert.match(p.system, /JSON/);
  assert.equal(Report.MAX_COMMENTS, 5);
});

test('the answer is read as JSON, in a code fence or with words around it', function () {
  var body = { saying: 'Timber outlasts brick.', comments: [{ quote: 'Here is why', comment: 'Does it say why?' }] };
  assert.deepEqual(plain(Report.parse(JSON.stringify(body))), body);
  assert.deepEqual(plain(Report.parse('Sure:\n```json\n' + JSON.stringify(body) + '\n```')), body);
  assert.deepEqual(plain(Report.parse('Here it is: ' + JSON.stringify(body) + ' Hope it helps.')), body);
});

test('an answer that is not a report reads as nothing', function () {
  assert.equal(Report.parse(''), null);
  assert.equal(Report.parse(null), null);
  assert.equal(Report.parse('No idea.'), null);
  assert.equal(Report.parse('{not json}'), null);
  assert.equal(Report.parse('[1, 2]'), null);
  assert.deepEqual(plain(Report.parse('{"saying": 3, "comments": "x"}')), { saying: '', comments: [] });
});

test('a comment is kept only when its quoted phrase is found in the draft, and pinned to its paragraph', function () {
  var res = Report.pin({
    saying: 'Timber outlasts brick.',
    comments: [
      { quote: 'Here is why', comment: 'Does the next paragraph say why?' },
      { quote: 'stone lasts forever', comment: 'Not in the draft.' },
      { quote: '  damp rots walls ', comment: 'Which walls?' },
      { quote: 'TIMBER HOUSES', comment: 'Case differs, still found.' },
      { quote: '', comment: 'No quote.' },
      { comment: 'No quote at all.' }
    ]
  }, PARAS);
  assert.deepEqual(plain(res.comments.map(function (c) { return [c.blockId, c.quote]; })),
    [['b2', 'Here is why'], ['b3', 'damp rots walls'], ['b2', 'TIMBER HOUSES']]);
  assert.equal(res.unfound, 3);
  assert.equal(res.saying, 'Timber outlasts brick.');
  assert.ok(res.comments.every(function (c) { return c.key; }));
});

test('at most five comments are kept, the same one only once', function () {
  var many = [];
  for (var i = 0; i < 8; i += 1) many.push({ quote: 'houses', comment: 'Comment ' + i });
  many.unshift({ quote: 'houses', comment: 'Comment 0' });
  var res = Report.pin({ saying: '', comments: many }, PARAS);
  assert.equal(res.comments.length, 5);
  assert.deepEqual(res.comments.map(function (c) { return c.comment; }),
    ['Comment 0', 'Comment 1', 'Comment 2', 'Comment 3', 'Comment 4']);
});

test('wording the AI wrote is cut from a comment: quoted words not in the draft, or a "Try:" line', function () {
  var res = Report.pin({
    saying: 'It argues for timber. A better title: "Why Timber Wins".',
    comments: [
      { quote: 'Here is why', comment: 'This promises a reason. Try "Here is the reason" instead.' },
      { quote: 'damp rots walls', comment: 'Rewrite: Damp ruins brick walls.' },
      { quote: 'Timber houses', comment: 'You say “brick houses” later; is the contrast the point?' }
    ]
  }, PARAS);
  assert.deepEqual(res.comments.map(function (c) { return c.comment; }), [
    'This promises a reason.',
    'You say “brick houses” later; is the contrast the point?'
  ]);
  assert.equal(res.saying, 'It argues for timber.');
  assert.equal(res.wordingCut, 3);
});

test('a reader report with nothing in it pins nothing', function () {
  var res = Report.pin(null, PARAS);
  assert.deepEqual(plain(res), { saying: '', comments: [], unfound: 0, wordingCut: 0 });
});

test('place finds kept comments again after the draft changes; those whose words went are counted', function () {
  var kept = Report.pin({ saying: 'x', comments: [{ quote: 'Here is why', comment: 'Why?' }, { quote: 'damp', comment: 'Damp?' }] }, PARAS).comments;
  var edited = [{ id: 'n1', text: 'Damp rots walls. Here is the reason.' }];
  var placed = Report.place(kept, edited);
  assert.deepEqual(placed.comments.map(function (c) { return [c.blockId, c.quote]; }), [['n1', 'damp']]);
  assert.equal(placed.gone, 1);
});

test('the toast line says what came back and what was left out', function () {
  assert.equal(Report.note({ comments: [1, 2], unfound: 0, wordingCut: 0 }), 'Reader’s report: 2 comments');
  assert.equal(Report.note({ comments: [1], unfound: 2, wordingCut: 1 }),
    'Reader’s report: 1 comment. 2 left out: their words aren’t in this draft. 1 suggested wording cut');
  assert.equal(Report.note(null), 'The AI sent no report: try again');
});

test('missing parts are read as empty: no paragraphs, no comments, a comment that is not one', function () {
  assert.match(Report.prompts().user, /The draft:/);
  assert.deepEqual(plain(Report.place()), { comments: [], gone: 0 });
  assert.deepEqual(plain(Report.place([{ quote: 'x', comment: 'y' }])), { comments: [], gone: 1 });
  var res = Report.pin({ saying: 'Says.', comments: [null, { quote: 'x', comment: 'y' }] });
  assert.deepEqual(plain(res), { saying: 'Says.', comments: [], unfound: 1, wordingCut: 0 });
});

test('a reply is read as a report, or says why it can’t be: cut off, no text, not a report (WH12b)', function () {
  var good = '```json\n{"saying":"Timber lasts.","comments":[]}\n```';
  assert.deepEqual(Report.read({ text: good, cutOff: false }), { body: { saying: 'Timber lasts.', comments: [] }, why: '' });
  var prose = 'Here is my report:\n{"saying":"Timber lasts.","comments":[]}\nI hope it helps.';
  assert.equal(Report.read({ text: prose, cutOff: false }).body.saying, 'Timber lasts.');

  var cut = Report.read({ text: '{"saying":"Timber la', cutOff: true });
  assert.equal(cut.body, null);
  assert.match(cut.why, /cut off/i);

  var empty = Report.read({ text: '  ', cutOff: false });
  assert.equal(empty.body, null);
  assert.match(empty.why, /no text/i);

  var odd = Report.read({ text: 'I cannot help with that.', cutOff: false });
  assert.equal(odd.body, null);
  assert.match(odd.why, /no report/i);

  assert.match(Report.read(null).why, /no text/i);
});

test('a whole report read from a reply that was also cut off is still shown (WH12b)', function () {
  var read = Report.read({ text: '{"saying":"Timber lasts.","comments":[]}', cutOff: true });
  assert.equal(read.body.saying, 'Timber lasts.');
  assert.equal(read.why, '');
});
