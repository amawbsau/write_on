'use strict';

// A draft brought up to date from its text (src/source-text.js; stream #188, `source-keeps`).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var Core = require('../src/core.js');
var SourceText = require('../src/source-text.js');

function block(id, type, text, more) {
  return Object.assign({ id: id, type: type, ghosted: false, variants: [].concat(text), activeVariant: 0 }, more);
}

function draft(blocks, more) {
  return Object.assign({ id: 'd', title: 'T', blocks: blocks, overflow: [], meta: { images: {} } }, more);
}

function para(id, text) { return block(id, 'p', text); }

/** The draft after its text is changed by `edit`, and a copy of it from before. */
function edited(doc, edit) {
  var was = JSON.parse(JSON.stringify(doc));
  var before = SourceText.shown(doc, SourceText.textOf(doc));
  SourceText.replace(doc, before, Core.parseWorkingMarkdown(edit(before.text)));
  return { doc: doc, was: was };
}

function swap(from, to) {
  return function (text) {
    assert.ok(text.indexOf(from) !== -1, 'the text has ' + JSON.stringify(from));
    return text.replace(from, to);
  };
}

function ids(list) { return list.map(function (item) { return item.id; }); }
function known(list) { return ids(list).map(function (id) { return /^(blk|ov)_/.test(id) ? 'new' : id; }); }
function words(list) { return list.map(function (b) { return b.variants[b.activeVariant]; }); }

test('text that didn\'t change leaves every paragraph, card and the title as they are', function () {
  var doc = draft([para('a', 'One  '), para('gap', ''), para('b', '[x]: https://a.example'), para('c', '[see][x]')], {
    title: '', overflow: [{ id: 'k', text: ' A card \n', createdAt: 4 }, { id: 'blank', text: ' ', createdAt: 5 }]
  });
  var got = edited(doc, function (text) { return text; });
  assert.deepEqual(got.doc, got.was);
});

test('a paragraph whose text is the same is the same object; one edited in place keeps its id and what the text can\'t say', function () {
  var a = para('a', 'One  ');
  var b = block('b', 'p', 'Two.', { later: 'kept' });
  var doc = edited(draft([a, b, para('c', 'Three.')]), swap('Two.', '## Two')).doc;
  assert.equal(doc.blocks[0], a, 'its spaces too, which the text reads without');
  assert.deepEqual(doc.blocks[1], block('b', 'h2', 'Two', { later: 'kept' }));
  assert.deepEqual(ids(doc.blocks), ['a', 'b', 'c']);
});

test('what the text says of a paragraph comes and goes with it: its takes, ghost, width, level, number and language', function () {
  var doc = draft([
    block('t', 'p', ['One.', 'Uno.'], { activeVariant: 1 }), block('g', 'p', 'Two.', { ghosted: true }),
    block('w', 'p', 'Three.', { fullwidth: true }), block('n', 'ol', 'Four.', { start: 3 }), block('m', 'ol', 'Five.', { indent: 1 }),
    block('k', 'code', 'six', { lang: 'js' })
  ]);
  var same = edited(doc, function (text) { return text + '\nLast.\n'; });
  assert.deepEqual(same.doc.blocks.slice(0, 6), same.was.blocks);
  var plain = edited(doc, function () { return 'One.\n\nTwo.\n\nThree.\n\n1. Four.\n\n2. Five.\n\n```\nsix\n```\n\nLast.\n'; }).doc;
  assert.deepEqual(plain.blocks.slice(0, 6), [
    block('t', 'p', 'One.'), block('g', 'p', 'Two.'), block('w', 'p', 'Three.'), block('n', 'ol', 'Four.'), block('m', 'ol', 'Five.'), block('k', 'code', 'six')
  ]);
});

test('paragraphs added, taken out and moved: the rest keep their ids, and the new ones get their own', function () {
  var list = function () { return draft([para('a', 'One.'), para('b', 'Two.'), para('c', 'Three.'), para('d', 'Four.')]); };
  assert.deepEqual(known(edited(list(), swap('Three.', 'New.\n\nAnd new.\n\nThree.')).doc.blocks), ['a', 'b', 'new', 'new', 'c', 'd']);
  assert.deepEqual(known(edited(list(), swap('Two.\n\n', '')).doc.blocks), ['a', 'c', 'd']);
  assert.deepEqual(known(edited(list(), function () { return 'Four.\n\nOne.\n\nTwo.\n\nThree.\n'; }).doc.blocks), ['d', 'a', 'b', 'c']);
  // As many old as new between two kept ones are the same ones; otherwise which is which can't be told.
  assert.deepEqual(known(edited(list(), swap('Two.\n\nThree.', '2.\n\n3!')).doc.blocks), ['a', 'b', 'c', 'd']);
  assert.deepEqual(known(edited(list(), swap('Two.\n\nThree.', '2.\n\n3!\n\n4?')).doc.blocks), ['a', 'new', 'new', 'new', 'd']);
  assert.deepEqual(known(edited(list(), function () { return ''; }).doc.blocks), ['new'], 'an emptied text is one empty paragraph');
});

test('two paragraphs with the same words are told apart by their place', function () {
  var doc = edited(draft([para('a', 'Again.'), para('b', 'Then.'), para('c', 'Again.')]), swap('Again.\n\n', '')).doc;
  assert.deepEqual(ids(doc.blocks), ['b', 'c']);
});

test('an empty paragraph, which the text doesn\'t show, stays after its neighbour, or takes what is written there', function () {
  var list = function () { return draft([para('e0', ''), para('a', 'One.'), para('e1', ''), para('e2', ''), para('b', 'Two.')]); };
  assert.deepEqual(ids(edited(list(), swap('Two.', 'Two!')).doc.blocks), ['e0', 'a', 'e1', 'e2', 'b']);
  assert.deepEqual(ids(edited(list(), swap('One.\n\n', '')).doc.blocks), ['e0', 'e1', 'e2', 'b']);
  var filled = edited(list(), swap('Two.', 'Why.\n\nTwo.')).doc;
  assert.deepEqual(ids(filled.blocks), ['e0', 'a', 'e1', 'e2', 'b']);
  assert.deepEqual(words(filled.blocks), ['', 'One.', 'Why.', '', 'Two.']);
  var begun = edited(draft([block('h', 'h1', ''), para('p', '')], { title: '' }), function () { return '# Walk\n\nOut.\n\nBack.\n'; }).doc;
  assert.deepEqual(words(begun.blocks), ['Walk', 'Out.', 'Back.'], 'a blank draft written in Source has no paragraph left over');
  assert.equal(begun.title, 'Walk');
});

test('a paragraph the text reads as two is kept as the one it is, until one of them changes', function () {
  var doc = draft([para('a', 'One.'), para('two', 'Up.\n\nDown.'), para('b', 'Three.')]);
  var got = edited(doc, swap('Three.', 'Four.'));
  assert.deepEqual(got.doc.blocks[1], got.was.blocks[1]);
  assert.deepEqual(ids(got.doc.blocks), ['a', 'two', 'b']);
  var split = edited(doc, swap('Down.', 'Under.')).doc;
  assert.deepEqual(words(split.blocks), ['One.', 'Up.', 'Under.', 'Four.']);
});

test('where a paragraph only reads as itself alone, the words are the text\'s and the rest keep their ids', function () {
  var doc = draft([para('a', 'One.'), para('r', '[see][x]'), para('l', '[x]: https://a.example'), para('b', 'Two.')]);
  var got = edited(doc, swap('Two.', 'Three.')).doc;
  assert.deepEqual(words(got.blocks), ['One.', '[see](https://a.example)', 'Three.']);
  assert.equal(got.blocks[0].id, 'a');
});

test('cards are told as paragraphs are, and a card with nothing in it stays', function () {
  var doc = draft([para('a', 'One.')], {
    overflow: [{ id: 'k1', text: 'A gull.', createdAt: 1, later: 1 }, { id: 'k0', text: '', createdAt: 2 }, { id: 'k2', text: 'A rope.\n\nCoiled.', createdAt: 3 }]
  });
  var got = edited(doc, swap('A gull.', 'Two gulls.'));
  assert.deepEqual(got.doc.overflow, [Object.assign({}, got.was.overflow[0], { text: 'Two gulls.' }), got.was.overflow[1], got.was.overflow[2]]);
  assert.deepEqual(ids(edited(doc, swap('Two gulls.\n\n', '')).doc.overflow), ['k0', 'k2']);
  assert.deepEqual(edited(draft([para('a', 'One.')], { overflow: undefined }), swap('One.', 'Two.')).doc.overflow, []);
});

test('a card or paragraph added to the draft while Source was open, which the text never showed, stays', function () {
  var doc = draft([para('a', 'One.'), para('b', 'Two.')], { overflow: [{ id: 'k1', text: 'A gull.' }] });
  var before = SourceText.shown(doc, SourceText.textOf(doc));
  doc.overflow.unshift({ id: 'k9', text: 'Sent from the Lab.' });
  doc.blocks.push(para('z', 'From a card.'));
  SourceText.replace(doc, before, Core.parseWorkingMarkdown(before.text.replace('A gull.', 'Two gulls.').replace('One.', 'One!')));
  assert.deepEqual(ids(doc.overflow), ['k9', 'k1']);
  assert.equal(doc.overflow[1].text, 'Two gulls.');
  assert.deepEqual(ids(doc.blocks), ['a', 'b', 'z']);

  // The draft replaced by another device's copy of it: other ids, the same words.
  var before2 = SourceText.shown(doc, SourceText.textOf(doc));
  doc.blocks = [para('a2', 'One!'), para('b2', 'Two.'), para('z2', 'From a card.')];
  SourceText.replace(doc, before2, Core.parseWorkingMarkdown(before2.text.replace('Two.', 'Two?')));
  assert.deepEqual(words(doc.blocks), ['One!', 'Two?', 'From a card.']);
});

test('the title is the text\'s only when the text\'s changed', function () {
  assert.equal(edited(draft([para('a', 'One.')], { title: ' Mine ' }), swap('One.', 'Two.')).doc.title, ' Mine ');
  assert.equal(edited(draft([para('a', 'One.')], { title: 'Mine' }), swap('title: Mine', 'title: Yours')).doc.title, 'Yours');
  assert.equal(edited(draft([block('h', 'h1', 'Mine')], { title: 'Mine' }), swap('Mine', 'Yours')).doc.title, 'Yours');
});

/* Every field a draft can hold ------------------------------------------------------------------- */

// Read from the app's own code, so a field added later is tested the day it is written: every
// `meta.<name>` in src/, and the names a module keeps its field under (metaFields, STORED_META).
// Names that are the text's, or not a draft's meta, are said here and nowhere else.
var SAID = ['overflowNotes', 'references', 'images'];
var NOT_A_DRAFTS = ['textContent', 'className'];

function sources() {
  var dir = path.join(__dirname, '..', 'src');
  return fs.readdirSync(dir).filter(function (name) { return /\.js$/.test(name); }).map(function (name) {
    return fs.readFileSync(path.join(dir, name), 'utf8');
  });
}

function namesIn(texts, pattern) {
  var seen = {};
  texts.forEach(function (text) {
    Array.from(text.matchAll(pattern)).forEach(function (m) { seen[m[1]] = true; });
  });
  return Object.keys(seen);
}

function metaNames() {
  var texts = sources();
  var bodies = texts.map(function (text) { return (/function metaFields\([\s\S]*?\n {2}\}/.exec(text) || [''])[0]; });
  return namesIn(texts, /\b[mM]eta\.([A-Za-z]\w*)/g)
    .concat(namesIn(bodies, /\b(?:out|m)\.([A-Za-z]\w*) =/g), namesIn(bodies, /\{ ([a-zA-Z]\w*): /g), namesIn(texts, /^ {4}\['(\w+)', (?:function|isObject|Array\.isArray)/gm))
    .filter(function (name, i, all) { return all.indexOf(name) === i && NOT_A_DRAFTS.indexOf(name) === -1; });
}

test('the fields are found in the code: the ones known today are among them', function () {
  var names = metaNames();
  ['targetWords', 'botOptions', 'sessionStats', 'historySnapshots', 'ghostPost', 'featureImageRef', 'paragraphNotes', 'backedClaims', 'board', 'brief',
    'clearWriting', 'deletedAt', 'deletedCards', 'experiments', 'fileMark', 'finished', 'finishedAt', 'folder', 'pageMark', 'pieceKind', 'readers',
    'sibling', 'sourceCards', 'tags', 'wayOut'].concat(SAID).forEach(function (name) {
    assert.ok(names.indexOf(name) !== -1, name + ' is found');
  });
});

test('every field of a draft survives a change to its text, but the ones the text says', function () {
  metaNames().filter(function (name) { return SAID.indexOf(name) === -1; }).concat('aFieldOfALaterVersion').forEach(function (name) {
    [{ held: [name] }, name, 7, 0, true, false, null, [], ''].forEach(function (value) {
      var doc = draft([para('a', 'One.'), para('b', 'Two.')]);
      doc.meta[name] = value;
      var got = edited(doc, swap('One.', 'Three.'));
      assert.deepEqual(got.doc.meta, got.was.meta, 'meta.' + name + ' as ' + JSON.stringify(value));
    });
  });
  ['createdAt', 'updatedAt', 'editedAt', 'filePath', 'aFieldOfALaterVersion'].forEach(function (name) {
    var doc = draft([para('a', 'One.')]);
    doc[name] = 'held';
    assert.equal(edited(doc, swap('One.', 'Two.')).doc[name], 'held', name);
  });
});

/* A draft brought up to date from the server (stream #188, `sync-keeps`) */

/** A draft as another device has it: read from its text, so with ids of its own. */
function elsewhere(doc) {
  return Core.parseWorkingMarkdown(SourceText.textOf(doc), { id: doc.id, title: doc.title, meta: JSON.parse(JSON.stringify(doc.meta)) });
}

test('a draft from the server: its title, words and meta are taken whole; ids, creation date, file and empty paragraphs stay', function () {
  var doc = draft([para('a', 'One.'), para('gap', ''), para('b', 'Two.'), para('c', 'Three.')], {
    createdAt: 5, filePath: '/work/a.md', later: 1, meta: { images: {}, folder: 'Here', tags: ['old'] },
    overflow: [{ id: 'k', text: 'A gull.', createdAt: 4 }, { id: 'l', text: 'A rope.', createdAt: 4 }]
  });
  var a = doc.blocks[0];
  var there = elsewhere(doc);
  there.title = '';
  there.blocks[1].variants[0] = 'Two, edited there.';
  there.overflow.shift();
  there.meta = { images: {}, folder: 'There' };
  assert.equal(SourceText.takeIn(doc, there), doc, 'the same draft, changed in place');
  assert.equal(doc.blocks[0], a);
  assert.deepEqual(ids(doc.blocks), ['a', 'gap', 'b', 'c']);
  assert.deepEqual(words(doc.blocks), ['One.', '', 'Two, edited there.', 'Three.']);
  assert.deepEqual(doc.overflow, [{ id: 'l', text: 'A rope.', createdAt: 4 }]);
  assert.deepEqual([doc.title, doc.meta, doc.createdAt, doc.filePath, doc.later], ['', { images: {}, folder: 'There' }, 5, '/work/a.md', 1]);
});

/** Numbers from 0 up to `n`, the same for the same seed. */
function dice(seed) {
  var x = seed;
  return function (n) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    return (x >>> 8) % n;
  };
}

test('five hundred made-up edits elsewhere: the words are the server\'s, and each paragraph and card the edit left alone is the one it was', function () {
  for (var seed = 1; seed <= 500; seed += 1) {
    var roll = dice(seed);
    var made = 0;
    var fresh = function () { made += 1; return 'Line ' + seed + '-' + made + '.'; };
    var types = ['p', 'p', 'h2', 'ul', 'ol', 'quote'];
    var blocks = [];
    for (var i = 0, n = 1 + roll(7); i < n; i += 1) blocks.push(block('b' + i, types[roll(types.length)], roll(5) ? fresh() : [fresh(), fresh()]));
    var cards = [];
    for (var c = 0, m = roll(4); c < m; c += 1) cards.push({ id: 'c' + c, text: fresh(), createdAt: c });
    var doc = draft(blocks, { overflow: cards, createdAt: 9 });
    var idOf = {};
    doc.blocks.forEach(function (b) { idOf[b.variants[0]] = b.id; });
    doc.overflow.forEach(function (k) { idOf[k.text] = k.id; });

    var there = elsewhere(doc);
    for (var e = 0, edits = 1 + roll(4); e < edits; e += 1) {
      var at = roll(there.blocks.length);
      var edit = roll(5);
      if (edit === 0) there.blocks[at].variants[0] = fresh();
      if (edit === 1) there.blocks.splice(at, 0, Core.createBlock('p', [fresh()]));
      if (edit === 2 && there.blocks.length > 1) there.blocks.splice(at, 1);
      if (edit === 3) there.blocks.push(there.blocks.splice(at, 1)[0]);
      if (edit === 4) there.overflow.splice(roll(there.overflow.length + 1), roll(2), { id: 'x' + e, text: fresh(), createdAt: 1 });
    }
    // As it is fetched: what the text says, read anew.
    var text = SourceText.textOf(there);
    SourceText.takeIn(doc, Core.parseWorkingMarkdown(text, { title: there.title, meta: there.meta }));
    assert.equal(SourceText.textOf(doc), text, 'seed ' + seed);
    var all = ids(doc.blocks.concat(doc.overflow));
    assert.equal(new Set(all).size, all.length, 'no id twice, seed ' + seed);
    // An item's kind can change with its neighbours only where a list is; its words name it here.
    doc.blocks.forEach(function (b) { if (idOf[b.variants[0]]) assert.equal(b.id, idOf[b.variants[0]], b.variants[0] + ' seed ' + seed); });
    doc.overflow.forEach(function (k) { if (idOf[k.text]) assert.equal(k.id, idOf[k.text], k.text + ' seed ' + seed); });
  }
});
