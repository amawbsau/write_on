'use strict';

// The writer's own takes, ghosts and notes tagged in the CriticMarkup export (stream #259, slice K8; ADR
// 0092): exported and read back, the draft is the one it was made from, to the letter, with nothing
// said of a reviewer; and marked up by one, only the reviewer's marks are counted and settled.
// For other drafts: CRITIC_SEED=7 CRITIC_DRAFTS=20000 node --test tests/critic-tags.test.js
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Critic = require('../src/critic-markup.js');
var Marks = require('../src/review-marks.js');
var CriticOwn = require('../src/critic-own.js');
var Read = require('../src/critic-read.js');
var Tags = require('../src/critic-tags.js');
var Own = require('./helpers/own-drafts.js');

var SEED = Number(process.env.CRITIC_SEED || 259);
var DRAFTS = Number(process.env.CRITIC_DRAFTS || 1200);
var TAG = /\{>>wo:[^<]*<<\}/g;

function blocksOf(md) { return Core.parseWorkingMarkdown(md).blocks; }
function read(md) { return Read.read(md, Core); }
function exported(md, notes) { return Critic.markdown(Core.parseWorkingMarkdown(md), Core, notes); }
/** The file `md` goes out as, with `find` in it once, that made `put`. */
function edited(md, find, put) {
  var out = exported(md);
  assert.equal(out.split(find).length, 2, find + ' once in ' + out);
  return out.replace(find, function () { return put; });
}
/** What a file comes in as once every change is taken, or refused, as the working .md. */
function settled(md, taken) {
  var review = read(md);
  var blocks = blocksOf(review.text);
  var held = Marks.claim(blocks, blocksOf(review.marked), Core);
  return Core.writeBlocks(Marks.settleSafely(blocks, held, taken, Core).blocks);
}
function counts(review) { return [review.changes, review.comments, review.plain, review.loose]; }

/** A text whose blank lines are one each, and no fence of a code block: a mark moved is in one of those where the writer's pieces were tagged. */
function lined(text) {
  return String(text).replace(/^`{3,}$/gm, '').replace(/\n{2,}/g, '\n\n').trim();
}

/** The same drafts with no notes in the outline. */
function noteless(make) {
  return function () { return { blocks: make().blocks, notes: [] }; };
}

/** Every made-up draft with a piece of the writer's own put through `look`, which gives what is wrong with it, or ''. */
function eachDraft(make, n, look) {
  var faults = [];
  var seen = 0;
  for (var i = 0; i < n; i += 1) {
    var draft = make();
    var fault = Own.hasOwn(draft) ? look(draft) : null;
    if (fault === null) continue;
    seen += 1;
    if (fault) faults.push(fault);
  }
  assert.equal(faults.length, 0, faults.length + ' of ' + seen + ': ' + faults.slice(0, 3).join('\n\n'));
  return seen;
}

/* What goes out ------------------------------------------------------------------------------- */

test('each piece of the writer\'s own has a short tag straight after it', function () {
  function shape(md) { return exported(md).replace(/\n\{>>wo:all[^<]*<<\}\n$/, '').replace(/ [0-9a-z]{6}(?=[ <])/g, ' ######'); }
  assert.equal(shape('{quick || >fast} {fast || quick} {#g:a || b || >c}'),
    '{~~quick~>fast~~}{>>wo:take 2/2 ######<<} {~~quick~>fast~~}{>>wo:take 1/2 ######<<} {~~a~>c~~}{>>Another take: b<<}{>>wo:take 3/3 #g ######<<}\n');
  assert.equal(shape('{~~gone~~} a^[side] b[margin]{.marginnote} [New]{.newthought}'),
    '{--gone--}{>>wo:ghost ######<<} a{>>side<<}{>>wo:side ######<<} b{>>margin<<}{>>wo:margin ######<<} {==New==}{>>wo:thought ######<<}\n');
  assert.equal(shape(':::ghost\n## Gone\n:::\n\n:::alt [2]\n- one\n---\n- two\n:::'), '## {--Gone--}{>>wo:ghosted ######<<}\n\n- {~~one~>two~~}{>>wo:takes 2/2 ######<<}\n');
  assert.equal(shape(':::ghost\nIt is {~~very~~} good.\n:::'), '{--It is good.--}{>>wo:ghosted ###### 6:%7b%7e%7every%7e%7e%7d%20<<}\n', 'what its marks can\'t show is in the tag');
  assert.equal(shape('{a||b} {~~ ~~}'), '{~~b~>a~~}{>>wo:take 1/2 ###### 2-6:%7c%7c<<} {>>wo:bare ###### 0:%7b%7e%7e %7e%7e%7d<<}\n');
  assert.equal(shape(':::ghost\n---\n:::\n\nx'), '{>>wo:hidden ###### 0::::ghost%0a---%0a:::<<}\n\nx\n');
});

test('a draft with none of the writer\'s own pieces is written as the clean Markdown, no tag in it', function () {
  var make = Own.maker(SEED, 'all');
  var seen = 0;
  for (var i = 0; i < DRAFTS; i += 1) {
    var blocks = make().blocks.filter(function (b) { return !Own.hasOwn({ blocks: [b], notes: [] }); });
    if (!blocks.length) continue;
    seen += 1;
    assert.equal(Critic.markdown({ blocks: blocks }, Core), Core.cleanMarkdownOf(Core.resolveCleanBlocks({ blocks: blocks })));
  }
  assert.ok(seen > DRAFTS / 3, String(seen));
  assert.equal(exported('1990{--}95, {++a++} and\n\n#\n\n- \n'), '1990{--}95, {++a++} and\n', 'nor in one whose words look like marks');
});

/* Read back untouched ------------------------------------------------------------------------- */

test('made-up drafts exported and read back untouched are the same to the letter, and no reviewer is spoken of', function () {
  var tags = 0;
  var notes = 0;
  var fell = { some: 0, all: 0 };
  var seen = eachDraft(Own.maker(SEED), DRAFTS, function (draft) {
    var out = Critic.write({ blocks: draft.blocks }, Core, { paragraphNotes: draft.notes });
    var file = out.text;
    if (out.fell) {
      fell[out.fell] += 1;
      if (process.env.CRITIC_DRAFTS) console.log(out.fell + ': ' + JSON.stringify(draft.blocks.map(function (b) { return b.variants; })));
      return null;
    }
    var back = read(file);
    var blocks = blocksOf(back.text);
    var got = JSON.stringify(back.notes.map(function (n) { return [n.block, n.note]; }));
    var wanted = JSON.stringify(draft.notes.map(function (n) { return [draft.blocks.findIndex(function (b) { return b.id === n.blockId; }), n.note]; }));
    tags += back.tags;
    notes += back.notes.length;
    if (Own.stored(blocks) !== Own.stored(draft.blocks)) return file + '\n→ ' + Own.stored(blocks) + '\nnot ' + Own.stored(draft.blocks);
    if (Read.found(back) || back.loose) return file + '\n→ ' + JSON.stringify(back);
    return got === wanted ? '' : file + '\n→ notes ' + got + ' not ' + wanted;
  });
  if (process.env.CRITIC_DRAFTS) console.log(JSON.stringify(Object.assign({ seen: seen, tags: tags, notes: notes }, fell)));
  assert.ok(seen > DRAFTS / 2 && tags > DRAFTS && notes > DRAFTS / 10, [seen, tags, notes].join());
  assert.ok(fell.some + fell.all <= DRAFTS / 500, 'and hardly any is written with a block untagged: ' + JSON.stringify(fell));
});

test('a line only wrapped, or ended as Windows ends one, costs no piece its tag', function () {
  var md = 'It is {quick and cheap || >fast and dear} now.\n\n> A {~~b c~~}\\\n> d {e\\\n> f || g}\n';
  var file = exported(md);
  assert.equal(Core.writeBlocks(blocksOf(read(file.replace('fast and', 'fast\nand').replace('2/2 ', '2/2\n')).text)), md.trim());
  assert.equal(read(file.replace(/\n/g, '\r\n')).text, md);
});

/* Marked up by a reviewer --------------------------------------------------------------------- */

test('made-up drafts marked up round the writer\'s pieces: read as the draft itself would be, Refuse all the writer\'s, Take all with every piece as it was', function () {
  var r = Own.picker(SEED + 1, 'r');
  var marks = 0;
  var all = 0;
  var seen = eachDraft(noteless(Own.maker(SEED + 1, 'all')), DRAFTS / 2, function (draft) {
    var sent = Own.reviewed(draft, r);
    if (!sent) return null;
    marks += sent.marks;
    var review = read(sent.file);
    var direct = read(sent.draft); // the reader of ADR 0079, on the draft marked up in the app's own notation
    var other = ['text', 'marked', 'changes', 'comments', 'plain', 'moved'].filter(function (key) { return lined(review[key]) !== lined(direct[key]); });
    if (other.length || review.loose) return other.join() + ' of ' + sent.file + '\n→ ' + JSON.stringify(review) + '\nnot ' + JSON.stringify(direct);
    if (review.plain) return '';
    all += 1;
    return Own.faultIn(draft, sent, review);
  });
  assert.ok(seen > DRAFTS / 4 && marks > DRAFTS / 2 && all > DRAFTS / 8, [seen, marks, all].join());
});

test('the same where the writer\'s pieces are full of what looks like marks, tags and fences', function () {
  var r = Own.picker(SEED + 2, 'r');
  var seen = eachDraft(noteless(Own.maker(SEED + 2, true)), DRAFTS / 2, function (draft) {
    var sent = Own.reviewed(draft, r);
    var review = sent && read(sent.file);
    if (!sent || review.plain) return null;
    var fault = Own.faultIn(draft, sent, review);
    return fault || review.loose ? fault + '\n' + sent.file + '\n→ ' + review.text : '';
  });
  assert.ok(seen > DRAFTS / 8, String(seen));
});

test('marks inside the writer\'s pieces, beside them, and between one and its tag: each is counted, and the pieces are as they were', function () {
  var r = Own.picker(SEED + 3, 'r');
  var marks = 0;
  eachDraft(noteless(Own.maker(SEED + 3, 'all')), DRAFTS / 2, function (draft) {
    var sent = Own.markedInside(draft, r);
    if (!sent) return null;
    marks += sent.marks;
    var review = read(sent.file);
    var fault = Own.faultIn(draft, sent, review);
    if (review.changes + review.comments + review.plain !== sent.marks) fault += ' counts ' + counts(review) + ' of ' + sent.marks;
    return fault || review.loose ? fault + '\n' + sent.file + '\n→ ' + review.text : '';
  });
  assert.ok(marks > DRAFTS, String(marks));
});

test('a reviewer\'s mark inside a wording stays where it was typed, counted, and the take is the writer\'s', function () {
  var md = 'A {quick || >fast} plan.';
  var file = edited(md, '~>fast', '~>{++very ++}fast');
  assert.equal(read(file).text, 'A {quick || >{++very ++}fast} plan.\n');
  assert.deepEqual(counts(read(file)), [0, 0, 1, 0]);
  assert.equal(settled(file, true), settled(file, false));
  assert.equal(read(edited('A {~~big old~~} plan.', 'big old', 'big{>>why<<} old')).text, 'A {~~big{>>why<<} old~~} plan.\n');
  assert.equal(read(edited('A {~~big old~~} plan.', 'big old', 'big {--old--}')).plain, 1);
});

test('one its piece can\'t hold there goes to the end of the text in a code block, every letter of it, and the piece is as it was', function () {
  var ghost = read(edited('A {~~big old~~} plan.\n\n- ', 'big old', 'big {~~old~>new~~}'));
  assert.equal(ghost.text, 'A {~~big old~~} plan.\n\n- \n\n```\nA {--big {~~old~>new~~}--}\n```\n');
  assert.deepEqual([counts(ghost), ghost.moved, ghost.far], [[0, 0, 1, 0], 1, 'end']);
  assert.equal(read(edited('A {a || >b} c', '~>b', '~>b{++ || x++}')).plain, 1);
  var inside = read(edited(':::ghost\nIt is {~~very~~} good.\n:::', 'is good', 'i{++x++}{--s g--}ood'));
  assert.equal(inside.text.indexOf(':::ghost\nIt is {~~very~~} good.\n:::'), 0, 'the tag puts "very" where the reviewer struck');
  assert.equal(inside.plain, 2);
  assert.equal(CriticOwn.putSent('a\n\n```\nb', [{ text: '{++c++}', marks: 1 }], Core), '```\n{++c++}\n```\n\na\n\n```\nb', 'above a text whose code never closes');
});

test('a mark in a ghosted paragraph, or in one of a paragraph\'s takes, is a change there', function () {
  var file = edited(':::ghost\n## Gone now\n:::\n\nx', 'Gone', 'Gone{++ for good++}');
  assert.deepEqual(counts(read(file)), [1, 0, 0, 0]);
  assert.equal(settled(file, false), ':::ghost\n## Gone now\n:::\n\nx');
  assert.equal(settled(file, true), ':::ghost\n## Gone for good now\n:::\n\nx');
  var takes = edited(':::alt [2]\nOne a.\n---\nTwo b.\n:::', 'One', '{--One--}');
  assert.equal(settled(takes, false), ':::alt [2]\nOne a.\n---\nTwo b.\n:::');
});

test('what a reviewer adds on the line of a tagged paragraph is a paragraph of its own', function () {
  var md = 'Before.\n\n:::ghost\n## Gone\n:::\n\nAfter.';
  var file = edited(md, '## {--Gone--}', '{>>why?<<}## {--Gone--}').replace(/(wo:ghosted \w+<<\})/, '$1{++But this.++}');
  assert.deepEqual(counts(read(file)), [1, 1, 0, 0]);
  assert.equal(settled(file, false).replace('[why?]{.marginnote}\n\n', ''), md);
  assert.equal(settled(file, true).replace('[why?]{.marginnote}\n\n', ''), md.replace('After', 'But this.\n\nAfter'));
});

test('struck with the words round it, a piece goes with those when that is taken, and is as it was when refused', function () {
  var md = 'The {quick || >fast} plan{~~ is~~} good.';
  var file = exported(md).replace('The {~~', 'The {--{~~').replace(' good', '--} good');
  assert.deepEqual(counts(read(file)), [1, 0, 0, 0]);
  assert.equal(settled(file, false), md);
  assert.equal(settled(file, true), 'The  good.');
});

/* A tag that doesn't agree --------------------------------------------------------------------- */

test('a tag changed, moved or alone is left as typed and counted, and what it was on is a change like any other', function () {
  var md = 'A {quick || >fast} plan, {~~very~~} good.';
  var file = exported(md);
  var tag = file.match(TAG)[0];
  var hurt = file.replace(tag, tag.replace('2/2', '1/2'));
  assert.equal(read(hurt).text, 'A {quick || >fast}' + tag.replace('2/2', '1/2') + ' plan, {~~very~~} good.\n');
  assert.deepEqual(counts(read(hurt)), [1, 0, 1, 1]);
  assert.equal(settled(hurt, true), 'A fast' + tag.replace('2/2', '1/2') + ' plan, {~~very~~} good.');
  assert.deepEqual(counts(read(file.replace(tag, ''))), [1, 0, 0, 0], 'gone');
  assert.deepEqual(counts(read(file.replace(tag, '').replace('good', 'good ' + tag))), [1, 0, 1, 1], 'moved');
  assert.deepEqual(counts(read(file.replace('~>fast', '~>faster'))), [1, 0, 1, 1], 'the wording typed over');
  assert.deepEqual(counts(read(file.replace('{~~quick~>fast~~}', ''))), [0, 0, 1, 1], 'its piece taken away');
  assert.deepEqual(counts(read(file.replace(tag, tag.replace('<<}', ' I like this<<}')))), [1, 0, 1, 1], 'written in');
  assert.deepEqual(counts(read('A {>>wo: the woe<<} b')), [0, 1, 0, 0], 'a comment that only begins like one');
  assert.deepEqual(counts(read('A \uE017 {--b--}{>>wo:ghost abcdef<<}')), [1, 0, 1, 0], 'nor is any read where the reader\'s own letters are');
});

test('made-up drafts with one tag spoilt: that one is left, and the rest are read as if it weren\'t there', function () {
  var r = Own.picker(SEED + 4, 'r');
  var seen = eachDraft(noteless(Own.maker(SEED + 4, 'all')), DRAFTS / 2, function (draft) {
    if (draft.blocks.some(function (b) { return b.fullwidth; })) return null; // a paragraph struck whole there is read only with words beside it
    var file = Own.exported(draft);
    var tags = Array.from(file.matchAll(TAG)).filter(function (m) { return m[0].indexOf('wo:all') === -1; });
    if (!tags.length) return null;
    var tag = r.pick(tags);
    if (/(?:^|\n)\{>>[^\n]*$/.test(file.slice(0, tag.index))) return null; // a note alone on its line can only be read without the tag
    var put = r.pick([
      tag[0].replace(/ [0-9a-z]{6}(?=[ <])/, ' 000000'), tag[0].replace(/ [0-9a-z]{6}(?=[ <])/, function (sum) { return sum.slice(0, -1) + (sum.slice(-1) === '7' ? '8' : '7'); }), tag[0].replace('<<}', '7:x<<}')
    ]);
    var before = file.slice(0, tag.index);
    var after = file.slice(tag.index + tag[0].length);
    var spoilt = read(before + put + after);
    var without = read(before + after);
    var saved = Core.writeBlocks(blocksOf(spoilt.text));
    var good = spoilt.plain && saved.indexOf(put) !== -1 && spoilt.changes === without.changes && spoilt.comments === without.comments && spoilt.tags - spoilt.loose === without.tags;
    return good ? '' : before + put + after + '\n→ ' + JSON.stringify(spoilt) + '\nand without ' + JSON.stringify(without);
  });
  assert.ok(seen > DRAFTS / 4, String(seen));
});

test('a tag in a code block is code, a reviewer\'s mark cutting the fence or not; one the writer typed is words', function () {
  var tagged = exported('{~~x~~}').trim();
  ['```\n' + tagged + '\n```\n', '# How\n\n~~~js\nA ' + tagged + '\n~~~\n'].forEach(function (md) { assert.equal(read(md).text, md); });
  var cut = read('``{>>why<<}`\nA\n```\n\nB ' + tagged);
  assert.deepEqual([cut.tags, cut.loose, /B \{~~x~~\}/.test(cut.text)], [1, 0, true]);
  var typed = 'It writes ' + tagged + ' and `' + tagged + '` {a || >b}\n';
  assert.equal(read(exported(typed)).text, typed);
  assert.equal(Read.found(read(exported(typed))), false);
});

/* The outline's notes ------------------------------------------------------------------------- */

test('a paragraph\'s note of the outline comes back as one, on its paragraph; pasted, as the comment it reads as', function () {
  var doc = Core.parseWorkingMarkdown('# T\n\nOne {a || b}.\n\n:::ghost\nTwo.\n:::\n\nThree.');
  var file = Critic.markdown(doc, Core, { paragraphNotes: [1, 2, 3].map(function (i) { return { blockId: doc.blocks[i].id, note: 'n' + i }; }) });
  var back = read(file);
  assert.equal(Core.writeBlocks(blocksOf(back.text)), Core.writeBlocks(doc.blocks));
  assert.deepEqual([back.notes, Read.found(back)], [[{ block: 1, note: 'n1' }, { block: 2, note: 'n2' }, { block: 3, note: 'n3' }], false]);
  var pasted = Read.read(file, Core, true);
  assert.deepEqual([pasted.comments, pasted.notes, /\[n3\]\{\.marginnote\}/.test(pasted.text)], [3, [], true]);
  assert.equal(read(file.replace('Three.', 'Three.{++ Four.++}')).notes[2].block, 3);
});

/* In words ------------------------------------------------------------------------------------- */

test('with tags the notice no longer says the writer\'s own are among the changes; of a tag that doesn\'t fit it says so', function () {
  var file = exported('A {quick || >fast} plan.').replace('plan', '{++good ++}plan');
  assert.equal(Read.words(read(file), 0, false), 'Marks in this file: 1 change. Each change is a take or ghosted words: click one to choose. Take all and Refuse all settle every change here.');
  assert.match(Read.words(read(file.replace(TAG, '')), 0, false), /2 changes\..*your own takes and ghosted words too if this came from your export\./, 'without one it is as it was');
  assert.match(Read.words(read(file.replace('~>fast', '~>faster')), 0, false), /1 mark couldn’t be read, so it is in the text as typed\. 1 of those is a tag \(“wo:…”\) your export put .*: it no longer fits what stands there, so that counts as the reviewer’s\.$/);
  assert.match(Read.words({ told: true, loose: 2, plain: 2, changes: 0, comments: 0 }, 0, false), / 2 of those are tags .*: they no longer fit what stands there/);
});

/* The tags themselves -------------------------------------------------------------------------- */

test('a tag gives its piece back only from the words it was written of', function () {
  var is = { kind: 'take', at: 1, of: 2, group: 'g' };
  var text = Tags.write(is, ['a', 'b'], '{#g:b||a}');
  var tag = Tags.find('x' + text + 'y')[0];
  assert.deepEqual([tag.start, tag.end, tag.kind, tag.at, tag.of, tag.group], [1, 1 + text.length, 'take', 1, 2, 'g']);
  assert.deepEqual(Tags.piece(tag, ['a', 'b']), { text: '{#g:b||a}', marked: '{#g:b||a}' });
  assert.equal(Tags.piece(tag, ['a', 'c']), null);
  assert.equal(Tags.piece(Object.assign({}, tag, { edits: null }), ['a', 'b']), null, 'edits that aren\'t any');
  assert.equal(Tags.find('{>>wo:ghost abcdef 3 to 4<<}')[0].edits, null);
  assert.equal(Tags.piece(Tags.find('{>>wo:ghost abcdef 90-99:a<<}')[0], ['b']), null, 'nor those past its end');
  assert.equal(Tags.piece(Tags.find('{>>wo:ghost abcdef 5:a;2:b<<}')[0], ['bcd']), null, 'nor out of order');
  assert.deepEqual([Tags.isTag('{>>wo:ghost gone<<}'), Tags.isTag('{>>woe<<}')], [true, false]);
});

/* What an independent check found ---------------------------------------------------------------- */

function sameAgain(md) {
  var back = read(exported(md));
  assert.equal(Core.writeBlocks(blocksOf(back.text)), Core.writeBlocks(blocksOf(md)), exported(md));
  assert.equal(Read.found(back), false, Read.words(back, 0, false));
}

test('every kind of space in a piece comes back as it was', function () {
  ['\u00a0', '\u202f', '\u3000', '\u2009', '\ufeff', '\u2028', '\u000b'].forEach(function (space) {
    ['Oui^[Vraiment' + space + '?] ici.', 'A {b' + space + ' || c} d', '{~~' + space + '~~} a', '{~~a' + space + '~~} b', ':::ghost\n```\na' + space + 'b\n```\n:::', ':::ghost\nA {~~b' + space + 'c~~} d\n:::'].forEach(sameAgain);
  });
});

test('a mark round a piece that ends in what ends a mark is judged as the draft will have it', function () {
  ['A The {quick || >~~fast~~} plan b.', 'A The {~~x {~~} plan b.', 'A The {~~old~~ || >new} plan b.'].forEach(function (md) {
    var file = exported(md).replace('The', '{--The').replace('plan', 'plan--}');
    var direct = read(md.replace('The', '{--The').replace('plan', 'plan--}'));
    var review = read(file);
    assert.deepEqual(counts(review), counts(direct), file);
    var refused = settled(file, false);
    assert.equal(review.plain ? refused.replace('{--The', 'The').replace('plan--}', 'plan') : refused, md);
  });
});

test('a tag joined to the line above it leaves that line its own mark', function () {
  ['# Title', '- item', '> said', 'words'].forEach(function (line) {
    var md = line + '\n\n:::ghost\n---\n:::\n\nend';
    assert.equal(settled(exported(md).replace('\n\n{>>wo:hidden', '{>>wo:hidden'), false), md);
  });
  var joined = read(exported('# Title\n\n:::ghost\nGone\n:::').replace('\n\n{--', ' {--'));
  assert.deepEqual([joined.loose, blocksOf(joined.text)[0].type], [1, 'h1'], 'a ghosted paragraph run on to another is none');
});

test('tags that don\'t add up are said: one missing, one twice, or the last one gone', function () {
  var md = 'A {quick || >fast} plan.\n\n:::ghost\n```\ncode\n```\n:::\n\nEnd {~~so~~}.';
  var file = exported(md);
  var hidden = file.match(/\{>>wo:hidden[^<]*<<\}/)[0];
  assert.match(file, /\n\n\{>>wo:all [^<]*<<\}\n$/);
  [file.replace(hidden, ''), file.replace(hidden, hidden + '\n\n' + hidden), file.replace(/\{>>wo:all.*/, '')].forEach(function (sent) {
    var review = read(sent);
    assert.equal(Read.found(review), true, sent);
    assert.match(Read.words(review, 0, false), /pieces of your own/);
  });
  assert.match(Read.words(read(file.replace(hidden, '')), 0, false), /1 ghosted code block, table or rule/);
  assert.match(Read.words(read(file.replace(hidden, '').replace('End', '{++The ++}End')), 0, false), /your own takes and ghosted words too/, 'and the honest sentence is back');
  var moved = file.replace(hidden + '\n\n', '').replace(/(\n\n\{>>wo:all)/, '\n\n' + hidden + '$1');
  assert.equal(Read.found(read(moved)), false, 'one block put after another adds up');
});

test('code with a mark\'s opening in it is the writer\'s, whatever comes after', function () {
  sameAgain('```\n{++ a\n```\n\nB {c || d}\n\nE {++} f');
});

test('a mark sent to the end is there with the words it stood in', function () {
  var sent = read(edited('It was A {~~big old~~} plan.', 'big old', 'big {~~old~>new~~}'));
  assert.match(sent.text, /\n```\nIt was A \{--big \{~~old~>new~~\}--\}\n```\n$/);
  assert.equal(sent.plain, 1);
});

test('the export reads itself back: what wouldn\'t come back goes out untagged, and is said to', function () {
  function fell(md) { return Critic.write(Core.parseWorkingMarkdown(md), Core); }
  assert.equal(fell('A {b || c}').fell, '');
  var odd = fell('A {b || c} \ue017\n\nD {~~e~~}'); // a letter the reader keeps for itself
  assert.equal(odd.fell, 'all');
  assert.equal(odd.text, 'A {~~c~>b~~} \ue017\n\nD {--e--}\n', 'as it was written before there were tags');
  // Blocks no file holds as they are: one alone goes out untagged, or one that runs on takes the tags with it.
  function between(type, text) {
    var fine = Core.createBlock('p', ['A {b || >c} d'], 0, false);
    return Critic.write({ blocks: [fine, Core.createBlock(type, [text], 0, false), fine] }, Core);
  }
  var some = between('ul', '{~~-~>w2`~~}-{++```\nw3\n```++}-\n- w1\n{>>w4 | w5<<}:::\n{~~\n\n~>w6 } w7~~}The end.');
  assert.equal(some.fell, 'some');
  assert.match(some.text, /wo:take[^]*wo:take[^]*\{>>wo:all take 2, untagged 1 \w{6} \w{6}<<\}\n$/);
  assert.deepEqual([read(some.text).told, read(some.text).tally], [false, null], 'the notice keeps its honest sentence, and the tags add up');
  assert.equal(between('p', 'a {b || c}\n\n```\nx').fell, 'all');
});

/* What a second check found ---------------------------------------------------------------------- */

test('a reviewer\'s mark on the mark of a tagged line is counted, every letter of it kept, and the line is the writer\'s', function () {
  [['# ', '{--# --}'], ['# ', '{~~# ~>## ~~}'], ['- ', '{==- ==}{>>why?<<}'], ['> ', '{--> --}'], ['2. ', '{--2. --}'], ['# ', '#{-- --}']].forEach(function (c) {
    var md = 'Before.\n\n:::ghost\n' + c[0] + 'Gone\n:::';
    var review = read(edited(md, c[0] + '{--Gone', c[1] + '{--Gone'));
    assert.equal(lined(review.text).indexOf(Core.writeBlocks(blocksOf(md))), 0, review.text);
    assert.ok(review.text.indexOf(c[1]) !== -1, 'its letters: ' + review.text);
    assert.equal(review.plain, c[1].split('{').length - 1);
    assert.equal(Read.found(review), true);
  });
});

test('a table or code block with a tag of its own is always the writer\'s again, and what stood there is at the end', function () {
  var table = 'Top.\n\n:::alt [2]\n| a | b |\n|---|---|\n| c {d || >e} | f |\n---\n| g | h |\n|---|---|\n| i | j |\n:::\n\nEnd.';
  var code = 'Top.\n\n```\none {++ a\ntwo\n```\n\nEnd {a || b}.';
  var tagOf = /\n\n\{>>wo:block[^<]*<<\}/;
  [
    [table, function (t) { return t.replace('| g |', '{>>why?<<}\n| g |'); }],
    [table, function (t) { return t.replace('| i | j |', '| i | j |\n{>>why?<<}'); }],
    [table, function (t) { return t.replace('| i | j |', '{++| x | y |++}\n| i | j |'); }],
    [table, function (t) { return t.replace('| i | j |', '| i | new |'); }],
    [table, function (t) { return t.replace('| g |', '{--| g |').replace(/(wo:block[^<]*<<\})/, '$1--}'); }],
    [table, function (t) { var tag = tagOf.exec(t)[0]; return t.replace(tag, '').replace('End.', 'End.' + tag); }],
    [table, function (t) { return t.replace('| g | h |\n|---|---|\n| i | j |\n\n', ''); }],
    [code, function (t) { return t.replace('two', '{>>why?<<}\ntwo'); }],
    [code, function (t) { return t.replace('two', 'two {>>why?<<}'); }],
    [code, function (t) { return t.replace('two', '{++and++}\ntwo'); }]
  ].forEach(function (c, i) {
    var sent = c[1](exported(c[0]));
    assert.notEqual(sent, exported(c[0]));
    var review = read(sent);
    assert.equal(review.text.indexOf('wo:'), -1, i + ': ' + review.text);
    var mine = Core.writeBlocks([blocksOf(c[0])[1]]);
    assert.equal(review.text.split(mine).length, 2, i + ', once: ' + review.text);
    assert.equal(blocksOf(review.text).filter(function (b) { return b.type === 'table'; }).length, c[0] === table ? 1 : 0, i + ', no other live');
    assert.ok(i === 5 || Read.found(review), String(i));
  });
  assert.match(Read.words(read(exported(table).replace('| i | j |', '| i | new |')), 0, false), /didn’t fit its tag/);
});

test('hidden blocks stand where their tags do; part of an export pasted is said to be that', function () {
  var file = exported(':::ghost\n---\n:::\n\nOne.\n\n:::ghost\n```\nx\n```\n:::');
  var tags = file.match(/\{>>wo:hidden[^<]*<<\}/g);
  var swapped = file.replace(tags[0], 'X').replace(tags[1], tags[0]).replace('X', tags[1]);
  assert.deepEqual(blocksOf(read(swapped).text).map(function (b) { return b.type; }), ['code', 'p', 'hr']);
  var pasted = Read.read(exported('A {b || >c} d').replace(/\n\n\{>>wo:all.*\n/, ''), Core, true);
  assert.equal(pasted.text, 'A {b || >c} d');
  assert.equal(Read.found(pasted), true);
  assert.match(Read.words(pasted, 0, true), /part of an export of yours.*pieces of your own/);
});

test('a closing tag the writer typed is words, left and counted', function () {
  var typed = 'Mine {>>wo:all ghost 1 abcdef<<} here.\n';
  assert.deepEqual([read(typed).text, read(typed).plain], [typed, 1]);
});

test('a mark moved from round a piece never leaves the writer\'s words in the draft twice', function () {
  var file = exported('1. one\n2. two {a || >b} x\n3. three').replace('2. two', '{==2. two').replace(' x', '==} x');
  var live = blocksOf(read(file).text).filter(function (b) { return b.type !== 'code'; });
  assert.equal(live.map(function (b) { return b.variants.join(); }).join().split('two').length, 2, read(file).text);
});

test('a fence of the writer\'s broken by hand costs the tags after it nothing', function () {
  var md = '```\none\n```\n\n:::alt\n```\nb {++\n```\n---\n```\nc\n```\n:::\n\nA {b || c} d.';
  var review = read(exported(md).replace('b {++\n```', 'b {++\n```mine'));
  assert.equal(review.text.indexOf('wo:'), -1, review.text);
  assert.match(review.text, /:::alt\n```\nb \{\+\+\n```\n---\n```\nc\n```\n:::[^]*A \{b \|\| c\} d\./);
});

test('a mark that opens in a line\'s own mark and ends after the tag is counted, and goes whole', function () {
  [['#{== ', '==}'], ['#{-- ', '--}'], ['#{~~ ', '~>new~~}'], ['-{-- ', '--}']].forEach(function (c) {
    var md = ':::ghost\n' + c[0][0] + ' Gone\n:::\n\nx';
    var review = read(exported(md).replace(c[0][0] + ' ', c[0]).replace(/(wo:ghosted \w+<<\})/, '$1' + c[1]));
    assert.equal(lined(review.text), lined(md + '\n\n' + c[0] + '{--Gone--}' + c[1]), review.text);
    assert.deepEqual([review.plain, Read.found(review)], [1, true]);
  });
});

test('a ghost after a backslash of the writer\'s hides no mark round it', function () {
  var review = read(exported('One two\\{~~three~~} four').replace('two', '{~~two').replace(' four', ' four~>new~~}'));
  assert.ok(Read.found(review) && review.changes + review.plain === 1, JSON.stringify(review));
});
