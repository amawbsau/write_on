'use strict';

// The app's sample draft (src/welcome.js): the one a first launch keeps in the Library, and how a
// copy nobody has touched is known, the sample before the cut included (removal 20, docs/CUT.md).
// What works from it on the page: sample-draft.e2e.test.js and sample-draft.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
globalThis.WriteOnBytes = require('../src/bytes.js');
var Drawings = require('../src/drawings.js');
var Welcome = require('../src/welcome.js');
var before = require('./helpers/sample-first.js').MARKDOWN;

var TITLE = 'Leave the Bread Alone';

function sample() { return Welcome.createWelcomeDocument(); }
function sampleBefore() { return Core.parseWorkingMarkdown(before, { title: 'Settling Into the Right Words' }); }
function written(doc) { return Core.serializeWorkingMarkdown(doc); }
function reread(doc) { return Core.parseWorkingMarkdown(written(doc)); }
function stored(doc) { return JSON.parse(JSON.stringify(doc)); }

function tokens(doc, kind) {
  return doc.blocks.reduce(function (out, b) {
    return out.concat(b.variants.reduce(function (all, v) { return b.type === 'code' ? all : all.concat(Core.parseInlineTokens(v)); }, []));
  }, []).filter(function (t) { return t.kind === kind; });
}

test('the sample is titled by its heading, with its headings in order', function () {
  var doc = sample();
  assert.equal(doc.title, TITLE);
  var headings = doc.blocks.filter(function (b) { return /^h\d$/.test(b.type); }).map(function (b) { return b.type + ':' + b.variants[0]; });
  assert.deepEqual(headings, ['h1:' + TITLE, 'h2:What the dough is doing', 'h3:The method', 'h2:What the draft is doing', 'h3:In the cupboard', 'h3:Out of the tin']);
  assert.notEqual(sample().id, doc.id, 'each its own draft');
});

test('the text holds each thing it is there to show', function () {
  var doc = sample();
  var alts = tokens(doc, 'alt');
  assert.deepEqual(alts.map(function (t) { return t.options.length; }), [3, 2, 2, 2, 2]);
  assert.deepEqual(alts.map(function (t) { return t.chordGroup; }), [undefined, undefined, '1', '1', '1'], 'three of them linked');
  assert.equal(tokens(doc, 'ghost').length, 1);
  assert.deepEqual(tokens(doc, 'note').map(function (t) { return t.style; }), ['side', 'margin', 'side']);
  assert.equal(tokens(doc, 'newthought').length, 1);
  assert.deepEqual(doc.blocks.filter(function (b) { return b.variants.length > 1; }).map(function (b) { return [b.type, b.variants.length, b.activeVariant]; }), [['p', 2, 1]]);
  ['quote', 'table', 'ol', 'ul', 'hr', 'code'].forEach(function (type) {
    assert.ok(doc.blocks.some(function (b) { return b.type === type; }), type);
  });
  assert.ok(doc.blocks.some(function (b) { return b.type === 'ul' && b.indent === 1; }), 'a list in a list');
  var md = written(doc);
  [/\*\*Write\*\*/, / \*fine\*/, /~~Knead for ten minutes\.~~/, /\[drafti\.ng\]\(https:\/\/drafti\.ng\)/, /Do less\.\\\n/, /\$300 \/ 500\$/, /\$\$\\frac/, /\[@slowloaf, p\. 4\]/].forEach(function (shape) {
    assert.match(md, shape);
  });
  assert.equal(doc.overflow.length, 2);
  assert.match(doc.meta.overflowNotes, /Another title\?/);
  assert.match(doc.meta.references, /@book\{slowloaf/);
});

test('the figure is one of the app\'s drawings, and small', function () {
  var doc = sample();
  assert.deepEqual(Drawings.idsIn(doc), ['two-doughs']);
  var svg = Drawings.svgOf(doc.meta.images['two-doughs'].dataUri);
  assert.equal(Drawings.ground(svg), 'paper', 'on the page\'s own paper, so it follows light and dark');
  assert.doesNotMatch(svg, /@font-face|<image/, 'no face and no picture in it');
  assert.ok(svg.length < 4096, svg.length + ' bytes');
});

test('saved as its .md and opened again nothing is lost, and nothing is kept outside the text', function () {
  var doc = sample();
  var again = reread(doc);
  assert.equal(written(again), written(doc));
  assert.equal(again.title, TITLE);
  assert.deepEqual(again.meta, doc.meta, 'its meta is all in the file');
  var plain = Core.createDocument().meta;
  assert.deepEqual(Object.keys(doc.meta).filter(function (k) { return !(k in plain); }), ['references'], 'no field of its own');
});

test('its words fit every device and both looks, and name nothing that has been cut', function () {
  var md = written(sample()).split('<!-- writeon-images -->')[0];
  assert.doesNotMatch(md, /dotted|wavy|squiggl|\bdots\b/i, 'a take is an underlined phrase in both looks');
  assert.doesNotMatch(md, /\btour\b|tutorial|\bbrief\b|\bboard\b|channel|publish\b/i);
  assert.match(md, /click or tap/);
  assert.match(md, /With a keyboard, Ctrl\+K \(⌘K on a Mac\)/, 'the one key it names, for whoever has keys');
  assert.equal((md.match(/Ctrl|⌘|Alt\+|Shift\+/g) || []).length, 2);
});

test('an untouched sample is known, the one before it too, as made, as stored and as reopened (removal 20)', function () {
  [sample(), sampleBefore()].forEach(function (doc) {
    assert.equal(Welcome.untouched(doc), true, doc.title);
    assert.equal(Welcome.untouched(stored(doc)), true, 'stored');
    assert.equal(Welcome.untouched(reread(doc)), true, 'reopened');
  });
});

test('either sample edited is a draft like any other: a word, a take kept, the title, a card, the figure', function () {
  [sample, sampleBefore].forEach(function (make) {
    var word = make();
    word.blocks[1].variants[0] += ' More.';
    assert.equal(Welcome.untouched(word), false);
    var kept = make();
    kept.blocks[1].variants[0] = kept.blocks[1].variants[0].replace(/\{([^|]*?) \|\|[^}]*\}/, '$1');
    assert.equal(Welcome.untouched(kept), false);
    var named = make();
    named.title = 'Mine now';
    assert.equal(Welcome.untouched(named), false);
    var card = make();
    card.overflow.pop();
    assert.equal(Welcome.untouched(card), false);
  });
  var drawn = sample();
  drawn.meta.images['two-doughs'].dataUri = 'data:image/svg+xml;base64,PHN2Zy8+';
  assert.equal(Welcome.untouched(drawn), false, '“Edit drawing” changes the picture and no word of the text');
  var other = Core.parseWorkingMarkdown('# ' + TITLE + '\n\nA piece of my own.', { title: TITLE });
  assert.equal(Welcome.untouched(other), false, 'a title alone is not the sample');
  assert.equal(Welcome.untouched(Core.createDocument({ title: 'Harbour' })), false);
});

test('what a writer marks beside the text is not a change to a sample', function () {
  var doc = sample();
  Object.assign(doc.meta, { tags: ['bread'], clearWriting: true, backedClaims: ['375'] });
  assert.equal(Welcome.untouched(doc), true);
});

test('opened as a page script, welcome.js reads core.js from the page and sets WriteOnWelcome; in Node it requires it', function () {
  var vm = require('node:vm');
  var file = require.resolve('../src/welcome.js');
  var ctx = { WriteOnCore: { parseWorkingMarkdown: function (md, opts) { return { md: md, title: opts.title }; } } };
  ctx.globalThis = ctx;
  vm.runInNewContext(require('node:fs').readFileSync(file, 'utf8'), ctx, { filename: file });
  assert.equal(ctx.WriteOnWelcome.createWelcomeDocument().title, TITLE);

  var core = globalThis.WriteOnCore;
  var kept = require.cache[file];
  delete require.cache[file];
  delete globalThis.WriteOnCore;
  try {
    assert.equal(require('../src/welcome.js').createWelcomeDocument().title, TITLE);
  } finally {
    globalThis.WriteOnCore = core;
    require.cache[file] = kept;
  }
});
