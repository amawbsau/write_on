'use strict';

// The tutorial draft (slice T2 of issue #21's tutorial): its text by context, a real draft in the
// working .md format with real takes, ghosts and an Overflow card, and finding one to open again.
var test = require('node:test');
var assert = require('node:assert/strict');
var Tutorial = require('../src/tutorial.js');
var Core = require('../src/core.js');
var Lab = require('../src/lab.js');
var Preflight = require('../src/preflight.js');

function ctx(extra) {
  return Object.assign({ touch: false, mac: false, file: false, canShare: false }, extra || {});
}

var CONTEXTS = [
  ctx(), ctx({ mac: true }), ctx({ touch: true }), ctx({ touch: true, mac: true, canShare: true }),
  ctx({ file: true }), ctx({ touch: true, file: true, canShare: true })
];

function parse(c) {
  return Core.parseWorkingMarkdown(Tutorial.markdown(c), { title: Tutorial.TITLE });
}

function words(text) {
  return text.split(/\s+/).filter(Boolean).length;
}

test('the draft parses with a word take, a paragraph take, a ghosted phrase and paragraph, and an Overflow card', function () {
  CONTEXTS.forEach(function (c) {
    var doc = parse(c);
    assert.equal(doc.title, 'Learn Write_On by doing');
    var source = doc.blocks.map(function (b) { return b.variants.join('\n'); }).join('\n');
    assert.match(source, /\{[^}]*\|\|[^}]*\}/, 'a word take');
    assert.ok(doc.blocks.some(function (b) { return b.variants.length === 2; }), 'a paragraph with two takes');
    assert.match(source, /\{~~[^}]+~~\}/, 'a ghosted phrase');
    assert.ok(doc.blocks.some(function (b) { return b.ghosted; }), 'a ghosted paragraph');
    assert.equal(doc.overflow.length, 1, 'one card already waiting in Overflow');
    assert.equal(doc.blocks[0].type, 'h1');
    assert.equal(Core.serializeWorkingMarkdown(parse(c)).length > 0, true);
  });
});

test('five lessons, in order, each with what it is for and what to do', function () {
  var doc = parse(ctx());
  var headings = doc.blocks.filter(function (b) { return b.type === 'h2'; }).map(function (b) { return b.variants[0]; });
  assert.deepEqual(headings, ['1. Takes', '2. Ghosting', '3. Overflow', '4. The Lab', '5. Publishing', 'Where next']);
});

test('the practice text sets off what each lesson teaches', function () {
  var doc = parse(ctx());
  var lab = Lab.analyzeLab(doc);
  assert.ok(lab.counts.veryLongSentences >= 1, 'a winding sentence');
  assert.ok(lab.counts.filler >= 1, 'filler');
  assert.ok(lab.counts.passive >= 1, 'a passive');
  var open = Preflight.find({ blocks: doc.blocks, tokens: Core.parseInlineTokens });
  assert.ok(open.length >= 2, 'Publish… has takes still open to list');
});

test('by touch it names no key; with a fine pointer, ⌘ on a Mac and Ctrl elsewhere', function () {
  [ctx({ touch: true }), ctx({ touch: true, mac: true, file: true, canShare: true })].forEach(function (c) {
    var md = Tutorial.markdown(c);
    assert.doesNotMatch(md, /Ctrl|⌘|Alt\+|Shift\+|⌥|⇧/);
    assert.match(md, /\btap\b/i);
  });
  var mac = Tutorial.markdown(ctx({ mac: true }));
  assert.match(mac, /⌘/);
  assert.doesNotMatch(mac, /Ctrl/);
  var pc = Tutorial.markdown(ctx());
  assert.match(pc, /Ctrl\+Shift\+G/);
  assert.match(pc, /Alt\+\]/);
  assert.doesNotMatch(pc, /⌘|\btap\b/i);
});

test('the Ghost CORS line only from a file, Share only where it can share', function () {
  assert.match(Tutorial.markdown(ctx({ file: true })), /Ghost refuses this page\? How to allow it/);
  assert.doesNotMatch(Tutorial.markdown(ctx()), /refuses this page/);
  assert.match(Tutorial.markdown(ctx({ canShare: true })), /Share Markdown/);
  assert.doesNotMatch(Tutorial.markdown(ctx()), /Share/);
});

test('the publishing lesson and the closing say where things are today', function () {
  [ctx(), ctx({ touch: true })].forEach(function (c) {
    var publishing = Tutorial.lessons(c)[4];
    assert.match(publishing.why, /copies a draft, saves it or sends it to your blog or LinkedIn/, 'Publish also copies and saves');
    assert.doesNotMatch(publishing.steps.join(' '), /above Send/, 'Publish opens on Copy or save a file, which has no Send');
    assert.match(publishing.steps[0], /its foot counts what’s still open/);
  });
  assert.match(Tutorial.markdown(ctx()), /Time-Lapse and read aloud are in Tools;/);
  var touch = Tutorial.markdown(ctx({ touch: true }));
  assert.match(touch, /Time-Lapse and read aloud are in Tools or More;/, 'by touch, Tools may be More');
});

test('one name per thing (DR4), short lessons, under about 600 words', function () {
  CONTEXTS.forEach(function (c) {
    var md = Tutorial.markdown(c);
    assert.doesNotMatch(md, /alternative|Margin Notes|Spoken Ear|Thesis X-Ray/i);
    var prose = md.split('<!-- overflow -->')[0];
    assert.ok(words(prose) <= 620, 'about 600 words: ' + words(prose));
    Tutorial.lessons(c).forEach(function (lesson) {
      var n = words(lesson.steps.join(' '));
      assert.ok(n < 60, lesson.heading + ': ' + n + ' words of instructions');
      assert.ok(lesson.steps.length >= 2);
    });
  });
  assert.equal(Tutorial.lessons(ctx()).length, 5);
});

test('find opens a draft on the Drafts shelf by its exact title, never a finished or deleted one', function () {
  var tut = { id: 'a', title: Tutorial.TITLE, meta: {} };
  var finished = { id: 'b', title: Tutorial.TITLE, meta: { finished: true } };
  var deleted = { id: 'c', title: Tutorial.TITLE, meta: { deletedAt: 5 } };
  var renamed = { id: 'd', title: 'Learn Write_On by doing, mine', meta: {} };
  assert.equal(Tutorial.find([finished, deleted, renamed, tut]), tut);
  assert.equal(Tutorial.find([finished, deleted, renamed]), null);
  assert.equal(Tutorial.find([]), null);
  assert.equal(Tutorial.find(null), null);
});
