'use strict';

// A code block that holds the working .md's own fences (:::, :::alt, a code fence) reads back as it
// was written, whatever it is wrapped in (stream #188, code-colons), and a wrapper round a code
// fence that never closes still ends at its own ::: line.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var Notes = require('../src/notes.js');

/** What a block is, less its id: what a round trip must keep. */
function shape(b) {
  return { type: b.type, ghosted: Boolean(b.ghosted), wide: Boolean(b.fullwidth), active: b.activeVariant, lang: b.lang || '', takes: b.variants };
}

function block(type, takes, how) {
  var opts = how || {};
  var b = Core.createBlock(type, takes, opts.active || 0, opts.ghosted);
  if (opts.wide) b.fullwidth = true;
  if (opts.lang) b.lang = opts.lang;
  return b;
}

function written(blocks) {
  return Core.serializeWorkingMarkdown(Core.createDocument({ blocks: blocks }));
}

function read(md) {
  return Core.parseWorkingMarkdown(md).blocks.map(shape);
}

function keeps(blocks, message) {
  var md = written(blocks);
  assert.deepEqual(read(md), blocks.map(shape), (message || '') + '\n' + md);
}

/** Drafts as [type, ghosted or wide, text]: short enough to say what a hand-made one reads as. */
function brief(md) {
  return read(md).map(function (b) { return [b.type, b.ghosted ? 'ghost' : b.wide ? 'wide' : '', b.takes.join(' || ')]; });
}

var HELD = [
  ':::', '  :::  ', ':::alt', ':::alt [2]', ':::ghost', '::: {.fullwidth}', '::: note', '---', '***',
  '```\n:::\n```', '````\n:::\n````', '~~~\n:::\n~~~', '```js', '<!-- title: not one -->'
];
var WRAPS = [
  {}, { wide: true }, { ghosted: true }, { takes: true }, { ghosted: true, takes: true }, { wide: true, ghosted: true },
  { wide: true, takes: true }, { wide: true, ghosted: true, takes: true, active: 1, lang: 'js' }
];

test('code holding a line that looks like a fence reads back whole, however it is wrapped', function () {
  HELD.forEach(function (held) {
    [held, 'a\n' + held + '\nb', '\n' + held + '\n'].forEach(function (code) {
      WRAPS.forEach(function (wrap) {
        keeps([block('p', ['before']), block('code', wrap.takes ? [code, 'x'] : [code], wrap), block('p', ['after'])], JSON.stringify(wrap));
      });
    });
  });
});

test('each take of a code block keeps its own fences: one holds :::, others ``` or longer', function () {
  var takes = [':::', '```\ncode\n```', '`````\n:::\n---\n`````', 'plain'];
  WRAPS.forEach(function (wrap) { keeps([block('code', takes, wrap), block('p', ['after'])]); });
});

test('indented and tilde fences by hand hide a ::: too', function () {
  assert.deepEqual(brief(':::ghost\n  ~~~py\n  a\n  :::\n  ~~~\n:::\n\nafter'), [['code', 'ghost', 'a\n:::'], ['p', '', 'after']]);
  assert.deepEqual(brief('::: {.fullwidth}\nOne.\n\n```\n:::\n```\n\nTwo.\n:::\n\nafter'),
    [['p', 'wide', 'One.'], ['code', 'wide', ':::'], ['p', 'wide', 'Two.'], ['p', '', 'after']]);
});

test('a code fence that never closes inside a wrapper ends with the wrapper, not the draft', function () {
  var tails = [
    ['', []],
    ['\n\n```\nx\n```', [['code', '', 'x']]],
    ['\n\n```js\nx\n```\n\nlast', [['code', '', 'x'], ['p', '', 'last']]],
    ['\n\n```\n:::\n```', [['code', '', ':::']]],
    ['\n\n~~~\nx\n~~~', [['code', '', 'x']]],
    ['\n\n```js\nx\n```\n\n:::ghost\ny\n:::', [['code', '', 'x'], ['p', 'ghost', 'y']]],
    ['\n\n:::ghost\n```\nb\n:::', [['code', 'ghost', 'b']]]
  ];
  [[':::ghost', 'ghost'], ['::: {.fullwidth}', 'wide'], [':::alt', '']].forEach(function (open) {
    tails.forEach(function (tail) {
      var md = open[0] + '\n```\na\n:::\n\nmid' + tail[0];
      assert.deepEqual(brief(md), [['code', open[1], 'a'], ['p', '', 'mid']].concat(tail[1]), md);
    });
  });
});

test('two ghosted code fences left open by hand stay two, a blank line under the second', function () {
  assert.deepEqual(brief(':::ghost\n```\na\n:::\n\nmid\n\n:::ghost\n```\n\nb\n:::'),
    [['code', 'ghost', 'a'], ['p', '', 'mid'], ['code', 'ghost', '\nb']]);
});

test('collectFence takes the lines up to the closing :::, and all of them when there is none', function () {
  assert.deepEqual(Notes.collectFence(['::: {.fullwidth}', '```', ':::', '```', ':::', '', 'x'], 0), { inner: ['```', ':::', '```'], next: 5 });
  assert.deepEqual(Notes.collectFence(['::: {.fullwidth}', '```', 'a', '```'], 0), { inner: ['```', 'a', '```'], next: 4 });
  assert.deepEqual(Notes.collectFence([':::alt', ':::ghost', 'a', ':::', ':::'], 0, /^$/), { inner: [':::ghost', 'a'], next: 4 });
});

/* Made-up drafts, the same ones every run ------------------------------------------------- */

function random(seed) {
  var s = seed;
  return function (n) {
    s = (s * 1103515245 + 12345) % 2147483648;
    return Math.floor((s / 2147483648) * n);
  };
}

var CODE_LINES = HELD.concat(['', 'a', '  b', '# c', '| a | b |', '|---|---|', '> q', '~~~', '````', '1. x', '\ttab']);

function madeBlock(pick) {
  var some = function (n, make) { return Array.from({ length: n }, make); };
  var kind = ['code', 'code', 'code', 'p', 'h2', 'quote', 'table'][pick(7)];
  var words = function () { return ['Some words', 'and `code`', '$x^2$ here', 'more *of* it'][pick(4)]; };
  var make = {
    code: function () { return some(1 + pick(6), function () { return CODE_LINES[pick(CODE_LINES.length)]; }).join('\n'); },
    table: function () { return '| a | b |\n|---|---|\n| ::: | ' + words() + ' |'; }
  }[kind] || words;
  var takes = some(pick(2) ? 1 : 1 + pick(4), make);
  return block(kind, takes, {
    active: pick(takes.length), ghosted: pick(3) === 0, wide: pick(3) === 0, lang: kind === 'code' && pick(3) === 0 ? 'js' : ''
  });
}

test('made-up drafts read back as they were written', function () {
  var pick = random(188);
  for (var n = 0; n < 3000; n += 1) {
    keeps(Array.from({ length: 1 + pick(5) }, function () { return madeBlock(pick); }), 'draft ' + n);
  }
});
