'use strict';

// The end of a piece (src/finish.js, ADR 0065): when a draft was finished and the last way it went
// out, as two fields of its meta; what its page says; and what the message after a way out says.
var test = require('node:test');
var assert = require('node:assert/strict');
var Finish = require('../src/finish.js');
var DraftLists = require('../src/draft-lists.js');
var Drafts = require('../src/drafts.js');

var CHRISTMAS_EVE = new Date(2026, 11, 24, 15, 30).getTime();

function draft(meta) {
  return { id: 'doc-a', title: 'The case for the slow walk', meta: meta || {}, blocks: [] };
}

test('marking a draft finished says when; moving it back forgets when and keeps where it last went', function () {
  var doc = draft({ wayOut: 'docx' });
  Finish.mark(doc, CHRISTMAS_EVE);
  assert.equal(DraftLists.listOf(doc), 'finished');
  assert.equal(doc.meta.finishedAt, CHRISTMAS_EVE);
  Finish.moveBack(doc);
  assert.equal(DraftLists.listOf(doc), 'drafts');
  assert.deepEqual(doc.meta, { wayOut: 'docx' });
});

test('a draft with no meta can be marked', function () {
  var doc = { id: 'bare' };
  Finish.mark(doc, CHRISTMAS_EVE);
  assert.deepEqual(doc.meta, { finished: true, finishedAt: CHRISTMAS_EVE });
});

test('a way out is kept as its kind, once: the same way again changes nothing, an unknown one is not kept', function () {
  var doc = draft();
  assert.equal(Finish.wentOut(doc, 'docx'), true);
  assert.equal(doc.meta.wayOut, 'docx');
  assert.equal(Finish.wentOut(doc, 'docx'), false, 'nothing to store again');
  assert.equal(Finish.wentOut(doc, 'drafts-zip'), false, 'a backup of every draft is no way out for this one');
  assert.equal(doc.meta.wayOut, 'docx');
  assert.equal(Finish.wentOut(doc, 'share-clean-md'), true);
  assert.equal(doc.meta.wayOut, 'share-clean-md');
  var bare = { id: 'bare' };
  assert.equal(Finish.wentOut(bare, 'page'), true);
  assert.deepEqual(bare.meta, { wayOut: 'page' });
});

test('where a draft went, in words, for every way out the app has', function () {
  var said = {
    docx: 'saved as Word', 'clean-md': 'saved as Markdown', html: 'saved as HTML', tex: 'saved as LaTeX',
    'tex-tufte-book': 'saved as LaTeX', 'tex-tufte-handout': 'saved as LaTeX', 'critic-md': 'saved as CriticMarkup',
    pdf: 'saved as PDF', 'share-docx': 'shared as Word', 'share-clean-md': 'shared as Markdown',
    'copy-text': 'copied as text', 'clean-md-copy': 'copied as Markdown', 'linkedin-copy': 'copied for LinkedIn',
    linkedin: 'posted to LinkedIn', ghost: 'published to your blog', page: 'published as a Write_On page'
  };
  Object.keys(said).forEach(function (kind) { assert.equal(Finish.where(kind), said[kind], kind); });
  assert.equal(Finish.where('working-md'), '', 'saving the working file is not a way out');
  assert.equal(Finish.where('share-working-md'), '');
  assert.equal(Finish.where(undefined), '');
  assert.equal(Finish.where('toString'), '', 'only its own kinds');
});

test('the finished page says when, how long and where it went', function () {
  var doc = draft({ finished: true, finishedAt: CHRISTMAS_EVE, wayOut: 'docx' });
  assert.equal(Finish.line(doc, 342), '24 December 2026 · 342 words · saved as Word');
  doc.meta.wayOut = 'linkedin';
  assert.equal(Finish.line(doc, 1), '24 December 2026 · 1 word · posted to LinkedIn');
  delete doc.meta.wayOut;
  assert.equal(Finish.line(doc, 1204), '24 December 2026 · 1,204 words');
});

test('a draft finished before there was a date says how long alone, and one from a later version only what is understood', function () {
  assert.equal(Finish.line(draft({ finished: true }), 342), '· 342 words');
  assert.equal(Finish.line(draft({ finished: true, finishedAt: 'yesterday', wayOut: 'hologram' }), 0), '· 0 words');
  assert.equal(Finish.line({ id: 'bare' }, 3), '· 3 words');
});

test('the message after a way out says what was saved, copied or sent, and how long it is', function () {
  assert.equal(Finish.said({ kind: 'docx', name: 'the-case-for-the-slow-walk.docx' }, 342), 'Saved the-case-for-the-slow-walk.docx · 342 words');
  assert.equal(Finish.said({ kind: 'docx' }, 342), 'Saved as Word · 342 words', 'the desktop save dialog chose the name');
  assert.equal(Finish.said({ kind: 'share-docx', name: 'walk.docx' }, 1), 'Shared walk.docx · 1 word');
  assert.equal(Finish.said({ kind: 'copy-text' }, 342), 'Copied as text · 342 words');
  assert.equal(Finish.said({ kind: 'clean-md-copy' }, 342), 'Copied as Markdown · 342 words');
  assert.equal(Finish.said({ kind: 'linkedin' }, 342), 'Posted to LinkedIn · 342 words');
  assert.equal(Finish.said({ kind: 'ghost', name: 'blog.example' }, 342), 'Published to blog.example · 342 words');
  assert.equal(Finish.said({ kind: 'ghost' }, 342), 'Published to your blog · 342 words');
  assert.equal(Finish.said({ kind: 'page' }, 342), 'Published as a Write_On page · 342 words');
  assert.equal(Finish.said({ kind: 'drafts-zip' }, 342), '', 'nothing to say for what is no way out');
});

test('"Mark as finished" is offered only for a draft on the Drafts list', function () {
  assert.equal(Finish.offered(draft()), true);
  assert.equal(Finish.offered(draft({ finished: true })), false);
  assert.equal(Finish.offered(draft({ deletedAt: 5 })), false);
  assert.equal(Finish.offered(null), false);
});

test('both fields are kept through Source, and only as what they are', function () {
  assert.deepEqual(Finish.metaFields({ finishedAt: CHRISTMAS_EVE, wayOut: 'docx', other: 1 }), { finishedAt: CHRISTMAS_EVE, wayOut: 'docx' });
  assert.deepEqual(Finish.metaFields({ finishedAt: '2026', wayOut: 7 }), {});
  assert.deepEqual(Finish.metaFields({ finishedAt: 0, wayOut: '' }), {});
  assert.deepEqual(Finish.metaFields({ wayOut: 'hologram' }), { wayOut: 'hologram' }, 'a later version\'s way out is kept, though not said');
  assert.deepEqual(Finish.metaFields({ wayOut: new Array(60).join('x') }), {}, 'a kind is a short word');
  assert.deepEqual(Finish.metaFields(null), {});
  var kept = Drafts.keptThroughSource({ finished: true, finishedAt: CHRISTMAS_EVE, wayOut: 'page' }, {});
  assert.equal(kept.finishedAt, CHRISTMAS_EVE);
  assert.equal(kept.wayOut, 'page');
  assert.equal(kept.finished, true);
});

test('a channel copy starts unfinished, with no way out of its own', function () {
  assert.deepEqual(Drafts.copiedToSibling({ finished: true, finishedAt: CHRISTMAS_EVE, wayOut: 'page' }), {});
});

// Read-only while finished (OQ-09 B; ADR 0065, amended 25 December 2026).

function piece(meta) {
  return { id: 'doc-a', title: 'The slow walk', blocks: [{ id: 'b1', type: 'p', variants: ['Most mornings.'], activeVariant: 0 }], overflow: [], meta: meta || {} };
}

test('a finished draft is locked; a draft on Drafts, a deleted one and none are not', function () {
  var doc = piece();
  assert.equal(Finish.locked(doc), false);
  Finish.mark(doc, CHRISTMAS_EVE);
  assert.equal(Finish.locked(doc), true);
  doc.meta.deletedAt = CHRISTMAS_EVE;
  assert.equal(Finish.locked(doc), false, 'a deleted draft is on no page');
  assert.equal(Finish.locked(null), false);
  assert.match(Finish.READ_ONLY.text, /^This piece is finished\. Move back to Drafts to change it\.$/);
  assert.equal(Finish.READ_ONLY.back, 'Move back to Drafts');
});

test('the piece is its title, its paragraphs, its figures and its references: a change to any is a change', function () {
  var doc = piece({ finished: true, images: { i1: { dataUri: 'a' } }, references: [{ key: 'solnit' }] });
  var was = Finish.kept(doc);
  assert.equal(Finish.changed(was, doc), false);
  [
    function (d) { d.title = 'Another'; },
    function (d) { d.blocks[0].variants[0] = 'Most evenings.'; },
    function (d) { d.blocks.push({ id: 'b2', type: 'p', variants: [''], activeVariant: 0 }); },
    function (d) { d.meta.images.i1.dataUri = 'b'; },
    function (d) { d.meta.references = []; }
  ].forEach(function (change) {
    var copy = JSON.parse(JSON.stringify(doc));
    change(copy);
    assert.equal(Finish.changed(was, copy), true);
  });
});

test('where it went, its cards, its plan and what was set aside are not the piece', function () {
  var doc = piece({ finished: true });
  var was = Finish.kept(doc);
  doc.meta.wayOut = 'docx';
  doc.meta.sourceCards = [{ id: 'c1' }];
  doc.meta.board = { cards: [] };
  doc.overflow.push({ id: 'o1', text: 'Set aside.' });
  doc.updatedAt = CHRISTMAS_EVE;
  assert.equal(Finish.changed(was, doc), false);
});

test('nothing kept, no draft or another draft: nothing has changed', function () {
  var doc = piece({ finished: true });
  assert.equal(Finish.changed(null, doc), false);
  assert.equal(Finish.changed(Finish.kept(doc), null), false);
  var other = piece({ finished: true });
  other.id = 'doc-b';
  other.title = 'Other';
  assert.equal(Finish.changed(Finish.kept(doc), other), false);
});

test('a changed piece is put back whole, in the same object: what changed with the text goes back with it', function () {
  var doc = piece({ finished: true, sourceCards: [{ id: 'c1' }] });
  var was = Finish.kept(doc);
  doc.blocks.push({ id: 'b2', type: 'quote', variants: ['Quoted.'], activeVariant: 0 });
  doc.meta.sourceCards[0].quoted = true;
  doc.stray = 1;
  var back = Finish.putBack(was, doc);
  assert.equal(back, doc);
  assert.equal(doc.blocks.length, 1);
  assert.deepEqual(doc.meta.sourceCards, [{ id: 'c1' }]);
  assert.equal('stray' in doc, false);
  assert.equal(Finish.changed(was, doc), false);
});

test('in a finished page a key that types or deletes is refused, Tab moves on, and reading keys and shortcuts are left alone', function () {
  function key(name, mods) { return Object.assign({ key: name }, mods || {}); }
  ['a', ' ', 'É', 'Enter', 'Backspace', 'Delete'].forEach(function (name) {
    assert.equal(Finish.keyIn(key(name)), 'refused', name);
  });
  assert.equal(Finish.keyIn(key('Enter', { shiftKey: true })), 'refused');
  assert.equal(Finish.keyIn(key('Tab')), 'tab');
  ['ArrowDown', 'ArrowLeft', 'Home', 'End', 'PageDown', 'Escape', 'Shift', 'F5'].forEach(function (name) {
    assert.equal(Finish.keyIn(key(name)), '', name);
  });
  assert.equal(Finish.keyIn(key('c', { ctrlKey: true })), '', 'copy');
  assert.equal(Finish.keyIn(key('f', { metaKey: true })), '', 'find');
  assert.equal(Finish.keyIn(key('Enter', { altKey: true })), '', 'a shortcut is answered where shortcuts are');
  assert.equal(Finish.keyIn({}), '', 'a key with no name (an input method\'s) is left to the input that follows');
});
