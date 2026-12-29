'use strict';

// The writer's own takes, ghosts and notes tagged in the CriticMarkup export (stream #259, slice K8; ADR
// 0092): exported and read back, the draft is the one it was made from, to the letter, with nothing
// said of a reviewer; and marked up by one, only the reviewer's marks are counted and settled.
// For other drafts: CRITIC_SEED=7 CRITIC_DRAFTS=20000 node --test tests/critic-tags.test.js
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var CriticFile = require('../src/critic-file.js');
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
function read(md) { return CriticFile.read(md, Core); }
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
function counts(review) { return [review.changes, review.comments, review.plain]; }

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

test('made-up drafts exported and read back untouched are the same to the letter, and nothing is said', function () {
  var notes = 0;
  var untagged = 0;
  var seen = eachDraft(Own.maker(SEED), DRAFTS, function (draft) {
    var out = Critic.write({ blocks: draft.blocks }, Core, { paragraphNotes: draft.notes });
    if (!out.tagged) {
      untagged += 1;
      return null;
    }
    var back = read(out.text);
    var blocks = blocksOf(back.text);
    var got = JSON.stringify(back.notes.map(function (n) { return [n.block, n.note]; }));
    var wanted = JSON.stringify(draft.notes.map(function (n) { return [draft.blocks.findIndex(function (b) { return b.id === n.blockId; }), n.note]; }));
    notes += back.notes.length;
    if (Own.stored(blocks) !== Own.stored(draft.blocks)) return out.text + '\n→ ' + Own.stored(blocks) + '\nnot ' + Own.stored(draft.blocks);
    if (CriticFile.found(back) || back.own !== 'told') return out.text + '\n→ ' + JSON.stringify(back);
    return got === wanted ? '' : out.text + '\n→ notes ' + got + ' not ' + wanted;
  });
  if (process.env.CRITIC_DRAFTS) console.log(JSON.stringify({ seen: seen, notes: notes, untagged: untagged }));
  assert.ok(seen > DRAFTS / 2 && notes > DRAFTS / 10, [seen, notes].join());
  assert.ok(untagged <= DRAFTS / 500, 'and hardly any is written with no tags: ' + untagged);
});

test('Windows\' line ends are no change; a line wrapped is one, and said, the draft the same', function () {
  var md = 'It is {quick and cheap || >fast and dear} now.\n\n> A {~~b c~~}\\\n> d {e\\\n> f || g}\n';
  var file = exported(md);
  var ends = read(file.replace(/\n/g, '\r\n'));
  assert.deepEqual([ends.text, CriticFile.found(ends)], [md, false]);
  var wrapped = read(file.replace('fast and', 'fast\nand').replace('2/2 ', '2/2\n'));
  assert.equal(Core.writeBlocks(blocksOf(wrapped.text)), md.trim());
  assert.equal(CriticFile.found(wrapped), true);
  assert.equal(Read.words(wrapped, 0, false), 'This file differs from what drafti.ng exported, first at “and cheap~>fast and dear~~}{>>”.');
});

/* Marked up by a reviewer --------------------------------------------------------------------- */

/**
 * What is wrong with a reading of `file`, made of a draft's export: read by its tags, Refuse all must be the draft to the
 * letter, no tag's text be left in it, and any letter changed be said; else it must be read just as a file with no tags is.
 */
function faultOf(draft, file, review, typed) {
  var same = file.replace(/\n+$/, '') === Own.exported(draft).replace(/\n+$/, '');
  if (!same && !CriticFile.found(review) && review.own) return 'silent';
  if (review.own !== 'told') {
    var plain = Read.read(review.own ? CriticOwn.strip(file, Core) : file, Core, review.own ? CriticOwn.isTag : null);
    return ['text', 'marked', 'changes', 'comments', 'plain', 'moved'].filter(function (key) { return review[key] !== plain[key]; }).join();
  }
  function tags(blocks) { return blocks.filter(function (b) { return b.type !== 'code'; }).map(function (b) { return b.variants.join(' '); }).join(' ').split('{>>wo:').length; }
  return Own.refusedFault(draft, review, typed) || (tags(blocksOf(review.text)) === tags(draft.blocks) ? '' : 'a tag left as text');
}

/** Drafts put through `change` (draft → file, or { file }) and read: how many, and how many by their tags. */
function eachChanged(make, n, change) {
  var told = 0;
  var seen = eachDraft(make, n, function (draft) {
    var sent = change(draft);
    if (!sent) return null;
    var file = sent.file || sent;
    var review = read(file);
    told += review.own === 'told' ? 1 : 0;
    var fault = faultOf(draft, file, review, sent.typed) || (sent.pieces && review.own === 'told' && !review.plain ? Own.faultIn(draft, sent, review) : '');
    return fault && fault + '\n' + file + '\n→ ' + review.text;
  });
  if (process.env.CRITIC_DRAFTS) console.log(JSON.stringify({ seen: seen, told: told }));
  return { seen: seen, told: told };
}

test('marked up round the writer\'s pieces: nearly always read by the tags, Refuse all the draft, Take all with every piece as it was', function () {
  var r = Own.picker(SEED + 1, 'r');
  var all = eachChanged(noteless(Own.maker(SEED + 1, 'all')), DRAFTS / 2, function (draft) { return Own.reviewed(draft, r); });
  assert.ok(all.seen > DRAFTS / 4 && all.told > all.seen * 0.85, JSON.stringify(all));
});

test('the same where the writer\'s pieces, and words, are full of what looks like marks, tags and fences', function () {
  var r = Own.picker(SEED + 2, 'r');
  var all = eachChanged(noteless(Own.maker(SEED + 2)), DRAFTS / 2, function (draft) { return Own.reviewed(draft, r); });
  assert.ok(all.told > all.seen / 2, JSON.stringify(all));
});

test('marked up inside the pieces, beside them, and between one and its tag', function () {
  var r = Own.picker(SEED + 3, 'r');
  var all = eachChanged(noteless(Own.maker(SEED + 3, 'all')), DRAFTS / 2, function (draft) { return Own.markedInside(draft, r); });
  assert.ok(all.told > all.seen / 4, JSON.stringify(all));
});

test('marks, typing and cuts anywhere at all, in notes, tags, tables and code: by the tags only when it is the draft, and never in silence', function () {
  var r = Own.picker(SEED + 4, 'r');
  var all = eachChanged(Own.maker(SEED + 4), DRAFTS, function (draft) { return Own.scribbled(draft, r); });
  assert.ok(all.seen > DRAFTS / 2 && all.told > 5, JSON.stringify(all));
});

test('a reviewer\'s mark inside a wording stays where it was typed, counted, and the take is the writer\'s', function () {
  var file = edited('A {quick || >fast} plan.', '~>fast', '~>{++very ++}fast');
  assert.deepEqual([read(file).text, read(file).own], ['A {quick || >{++very ++}fast} plan.\n', 'told']);
  assert.deepEqual(counts(read(file)), [0, 0, 1]);
  assert.equal(settled(file, true), settled(file, false));
});

test('a mark in a ghosted paragraph, or in one of a paragraph\'s takes, is a change there; on its line, a paragraph of its own', function () {
  var file = edited(':::ghost\n## Gone now\n:::\n\nx', 'Gone', 'Gone{++ for good++}');
  assert.deepEqual(counts(read(file)), [1, 0, 0]);
  assert.equal(settled(file, false), ':::ghost\n## Gone now\n:::\n\nx');
  assert.equal(settled(file, true), ':::ghost\n## Gone for good now\n:::\n\nx');
  var takes = edited(':::alt [2]\nOne a.\n---\nTwo b.\n:::', 'One', '{--One--}');
  assert.equal(settled(takes, false), ':::alt [2]\nOne a.\n---\nTwo b.\n:::');
  var md = 'Before.\n\n:::ghost\n## Gone\n:::\n\nAfter.';
  var beside = edited(md, '## {--Gone--}', '{>>why?<<}## {--Gone--}').replace(/(wo:ghosted \w+<<\})/, '$1{++But this.++}');
  assert.deepEqual(counts(read(beside)), [1, 1, 0]);
  assert.equal(settled(beside, false).replace('[why?]{.marginnote}\n\n', ''), md);
  assert.equal(settled(beside, true).replace('[why?]{.marginnote}\n\n', ''), md.replace('After', 'But this.\n\nAfter'));
});

test('struck with the words round it, a piece goes with those when that is taken, and is as it was when refused', function () {
  var md = 'The {quick || >fast} plan{~~ is~~} good.';
  var file = exported(md).replace('The {~~', 'The {--{~~').replace(' good', '--} good');
  assert.deepEqual(counts(read(file)), [1, 0, 0]);
  assert.equal(settled(file, false), md);
  assert.equal(settled(file, true), 'The  good.');
});

test('a mark round a piece that ends in what ends a mark is judged as the draft will have it', function () {
  ['A The {quick || >~~fast~~} plan b.', 'A The {~~x {~~} plan b.', 'A The {~~old~~ || >new} plan b.', 'A The \\{~~old~~} plan b.'].forEach(function (md) {
    var file = exported(md).replace('The', '{--The').replace('plan', 'plan--}');
    assert.equal(CriticFile.found(read(file)), true);
    var refused = settled(file, false);
    assert.equal(read(file).plain ? refused.replace('{--The', 'The').replace('plan--}', 'plan') : refused, md);
  });
});

test('a comment on a table or code block with a tag of its own is read with the block as it was', function () {
  var md = 'Top.\n\n:::alt [2]\n| a |\n|---|\n---\n| g | {h || >i} |\n|---|---|\n:::\n\nEnd.';
  var above = edited(md, '| g |', '{>>why?<<}\n| g |');
  assert.deepEqual([read(above).own, counts(read(above))], ['told', [0, 1, 0]]);
  var cell = edited(md, '| g |', '| g{++x++} |');
  assert.deepEqual([read(cell).own, counts(read(cell))], ['untold', [1, 0, 0]], 'a mark in a cell is not in what the tag has: read as with no tags, the change there');
});

/* Read as a file with no tags -------------------------------------------------------------------- */

test('where the tags can\'t be shown to give the draft, the file is read as one with none, and that is said', function () {
  var md = '# Top\n\nA {quick || >fast} plan, {~~very~~} good.\n\n:::alt [2]\n| a |\n|---|\n---\n| g |\n|---|\n| h |\n:::\n\nOne two.';
  var file = exported(md);
  var tag = file.match(TAG)[0];
  [
    file.replace(tag, ''), file.replace(tag, tag.replace('2/2', '1/2')), file.replace(tag, '').replace('good', 'good ' + tag), // a tag gone, changed, moved
    file.replace('{--very', '{==' + tag + '==}{--very'), file.replace(/\{>>wo:all.*/, ''), file.replace(/\{>>wo:block.*/, ''),
    file.replace('~>fast', '~>faster'), file.replace('One two', 'One, two'), file.replace('| h |', '| k |'), file.replace('| h |', '| h |\n| j |'), // typed over
    file.replace('| h |', '| h |\n{++| j |++}')
  ].forEach(function (sent, i) {
    assert.notEqual(sent, file);
    var review = read(sent);
    assert.deepEqual([review.own, CriticFile.found(review)], ['untold', true], i + ': ' + JSON.stringify(review));
    assert.equal(faultOf({ blocks: blocksOf(md), notes: [] }, sent, review), '');
    assert.match(Read.words(review, 0, false), /Your own takes, ghosted words and notes couldn’t be told apart in it/);
    if (review.changes) assert.match(Read.words(review, 0, false), /your own takes and ghosted words too/);
  });
});

/** One draft with a piece of every kind of tag. */
var EVERY = 'A {quick || >fast || old} {~~very~~} b^[why] c[aside]{.marginnote} {++ x.\n\n## {~~all~~}\n\n:::ghost\n> gone {~~x~~} now\n:::\n\n' +
  '[New]{.newthought} {~~ ~~} end\n\n:::ghost\n```\ncode\n```\n:::\n\n:::alt [2]\nOne.\n---\nTwo.\n:::\n\n:::alt [2]\n| a |\n|---|\n---\n| g | {h || >i} |\n|---|---|\n:::\n\nLast one.';

function everyKind() {
  var doc = Core.parseWorkingMarkdown(EVERY);
  var file = Critic.markdown(doc, Core, { paragraphNotes: [{ blockId: doc.blocks[doc.blocks.length - 1].id, note: 'its job' }] });
  ['takes', 'take', 'ghosted', 'ghost', 'side', 'margin', 'thought', 'text', 'bare', 'block', 'hidden', 'outline'].forEach(function (kind) {
    assert.ok(file.indexOf('{>>wo:' + kind + ' ') !== -1, kind);
  });
  return file;
}

test('of a file read so, every kind of tag is gone, and its piece as the export wrote it before there were tags', function () {
  assert.equal(CriticOwn.strip(everyKind(), Core), 'A {~~quick~>fast~~}{>>Another take: old<<} {--very--} b{>>why<<} c{>>aside<<} {++ x.\n\n## {--all--}\n\n> {--gone now--}\n\n' +
    'New  end\n\n{~~One.~>Two.~~}\n\n| g | {~~h~>i~~} |\n|---|---|\n\nLast one. {>>its job<<}\n');
  var review = read(everyKind().replace('Last', 'The last'));
  assert.equal(review.own, 'untold');
  assert.doesNotMatch(review.text, /wo:|The words before this/);
});

test('with a reviewer\'s mark in a piece, its tag goes and the mark stays; a tag its piece doesn\'t fit goes too', function () {
  var file = exported('A {quick || >fast} plan.\n\n[New one]{.newthought} b');
  assert.equal(CriticOwn.strip(file.replace('fast', '{++very ++}fast').replace('New', 'New{-- one--}').replace(' one=', '='), Core), 'A {~~quick~>{++very ++}fast~~} plan.\n\nNew{-- one--} b\n');
  assert.match(CriticOwn.strip(file.replace('fast', 'faster'), Core), /^A \{~~quick~>faster~~\} plan\.\n\nNew one b\n$/);
  assert.equal(CriticOwn.strip(exported('| a \\| b |\n|---|\n| [c]{.newthought} {c \\| d || >c \\| d} |'), Core), '| a \\| b |\n|---|\n| c c \\| d |\n', 'a bar in a cell stays the words\'');
  assert.equal(CriticOwn.strip(exported('::: {.fullwidth}\n:::ghost\n---\n:::\n:::\n\nx {~~y~~}'), Core), 'x {--y--}\n');
});

test('each kind of piece typed over: the words that stand there stay, and no tag', function () {
  var file = everyKind();
  function from(md) { return file.indexOf(md) === -1 ? assert.fail(md) : md; }
  [
    ['take', from('~>fast'), '~>faster', '{quick || >faster}'], ['ghost', from('{--very'), '{--so very', '{~~so very~~}'],
    ['side', from('{>>why'), '{>>why that', '[why that]{.marginnote}'], ['margin', from('{>>aside'), '{>>an aside', '[an aside]{.marginnote}'],
    ['text', from('{==') + '{', '{==so {', 'so { ++ x'], ['thought', from('{==New'), '{==Newer', '\nNewer '],
    ['ghosted', from('{--gone'), '{--long gone', '{~~long gone now~~}'], ['takes', from('{~~One'), '{~~One more', '{One more. || >Two.}'],
    ['block', from('| g |'), '| gg |', '| gg | i |'], ['outline', from('{>>its job'), '{>>its new job', '[its new job]{.marginnote}'],
    ['bare', from('{>>wo:bare '), '{>>wo:bare zz', ''], ['hidden', from('::::ghost%0a'), '::::ghost%0axx', '']
  ].forEach(function (c) {
    var sent = file.replace(c[1], function () { return c[2]; });
    var review = read(c[0] === 'bare' ? file.replace(/(\{>>wo:bare )\w{6}/, '$1aaaaaa') : sent);
    assert.equal(review.own, 'untold', c[0]);
    assert.doesNotMatch(review.text, /wo:|The words before this/, c[0]);
    assert.ok(review.text.indexOf(c[3]) !== -1, c[0] + ': ' + review.text);
  });
  var one = exported('A {b || c}');
  assert.equal(CriticOwn.strip(one + '\n' + one, Core), 'A {~~c~>b~~}\n\nA {~~c~>b~~}\n', 'and each last tag, of two exports in one file');
  assert.equal(CriticOwn.strip(exported('[New one]{.newthought} b').replace('New one==}', 'New {==two==} one==}{>>r<<}'), Core), 'New {==two==} one{>>r<<} b\n', 'a highlight in it and a comment after it are the reviewer\'s');
});

test('what the writer typed that looks like a tag is left as typed', function () {
  var tag = exported('{~~x~~}').match(TAG)[0];
  ['A {b || >c} d.\n\n```\n' + tag + '\n```', 'A {b || >c} d. It is wo:take 2/2, or {>>wo:take<<}.', 'A {b || >c} d, `' + tag + '` in code.'].forEach(function (md) {
    var file = exported(md);
    assert.equal(Core.writeBlocks(blocksOf(read(file).text)), md);
    var review = read(file.replace('A ', 'Ah '));
    assert.equal(review.own, 'untold');
    assert.equal(Core.writeBlocks(blocksOf(review.text)), md.replace('A ', 'Ah '));
  });
});

test('made-up drafts with a word typed anywhere in what they show: it is there, and no tag', function () {
  var r = Own.picker(SEED + 6, 'r');
  eachDraft(Own.maker(SEED + 6, 'all'), DRAFTS / 2, function (draft) {
    var out = Own.exported(draft);
    var words = Array.from(out.replace(TAG, function (tag) { return ' '.repeat(tag.length); }).matchAll(/w\d+/g));
    if (!words.length || !CriticOwn.isTagged(out)) return null;
    var at = r.next(words.length);
    var typed = r.word();
    var review = read(out.slice(0, words[at].index) + typed + out.slice(words[at].index));
    return review.own !== 'untold' || /wo:|The words before this/.test(review.text) || review.text.indexOf(typed) === -1 ? out + '\n→ ' + review.text : '';
  });
});

test('made-up drafts with a paragraph typed under them: no tag, and no word of the app\'s, comes in', function () {
  eachDraft(Own.maker(SEED + 5, 'all'), DRAFTS / 2, function (draft) {
    var out = Critic.write({ blocks: draft.blocks }, Core, { paragraphNotes: draft.notes });
    if (!out.tagged) return null;
    var review = read(out.text.replace(/(\{>>wo:all.*\n)$/, 'Typed.\n\n$1'));
    return review.own !== 'untold' || /wo:|The words before this/.test(review.text) ? out.text + '\n→ ' + review.text : '';
  });
});

test('what stands under an export\'s body is read, and counted', function () {
  ['<!-- overflow -->\n\n{++new++} card\n', '<!-- references -->\n\n{++new++}\n', '<!-- writeon-images -->\n\n{++new++}\n'].forEach(function (tail) {
    var file = exported('A {b || c} d') + '\n' + tail;
    var review = read(file);
    assert.equal(review.own, 'untold');
    assert.ok(review.text.indexOf('{++new++}') !== -1, review.text);
    assert.deepEqual([review.text, review.plain], [Read.read(CriticOwn.strip(file, Core), Core).text, Read.read(CriticOwn.strip(file, Core), Core).plain]);
  });
});

test('an outline\'s note on a paragraph with nothing in it costs the draft no tags', function () {
  var doc = Core.parseWorkingMarkdown('A {b || >c} d.\n\nx');
  doc.blocks[1].variants = [''];
  var out = Critic.write(doc, Core, { paragraphNotes: [{ blockId: doc.blocks[1].id, note: 'not written yet' }, { blockId: doc.blocks[0].id, note: 'its job' }] });
  assert.equal(out.tagged, true);
  assert.deepEqual(read(out.text).notes, [{ block: 0, note: 'its job' }]);
  assert.equal(CriticFile.found(read(out.text)), false);
  doc.blocks[0].variants = ['Plain.'];
  assert.deepEqual(Critic.write(doc, Core, { paragraphNotes: [{ blockId: doc.blocks[1].id, note: 'not written yet' }] }), { text: 'Plain.\n', tagged: false });
});

test('a change that is only blank is said too, with no words of it', function () {
  var review = read('\n'.repeat(40) + exported('A {b || c} d'));
  assert.deepEqual([review.own, CriticFile.found(review), review.first], ['told', true, '']);
  assert.equal(Read.words(review, 0, false), 'This file differs from what drafti.ng exported.');
});

test('a tag no one read ends the use of the others, whatever is left of it', function () {
  var file = exported('A {b || >c} d.\n\n```\nwo:x {++ y\n```');
  assert.equal(read(file).own, 'told');
  [['{>>wo:block', '{>>o:block'], ['{>>wo:block', '{>>wo :block'], ['{>>wo:block', '{>>'], ['wo:x', 'w{++z++}o:x'], [/\{>>wo:block[^<]*<<\}\n\n/, '']].forEach(function (c) {
    assert.equal(read(file.replace(c[0], c[1])).own, 'untold', String(c[0]) + c[1]);
  });
  assert.equal(read(file.replace('{>>wo:block', '{>>o:block').replace('wo:x', 'w{++z++}o:x')).own, 'untold');
});

test('a mark in an outline\'s note is said, and the note is a comment', function () {
  var doc = Core.parseWorkingMarkdown('One two.');
  var file = Critic.markdown(doc, Core, { paragraphNotes: [{ blockId: doc.blocks[0].id, note: 'its job here' }] });
  var review = read(file.replace('its job', 'its {++real ++}job'));
  assert.equal(CriticFile.found(review), true);
  assert.match(review.text, /its \{\+\+real \+\+\}job here/);
});

test('no tag of the export\'s, nothing of this: a file is read as it was before there were any', function () {
  assert.deepEqual([read(null).text, read(null).own], ['', '']);
  ['A {--b--} c', 'A {>>wo: the woe<<} b', 'A {>>wo:ghost gone<<} b', '```\n' + exported('{~~x~~}').trim() + '\n```\n', 'x {>>wo:all abcdef abcdef<<} y'].forEach(function (md) {
    var review = read(md);
    var plain = Read.read(md, Core);
    assert.deepEqual([review.own, review.text, counts(review)], ['', plain.text, counts(plain)], md);
  });
  var fenced = read('```\n' + exported('A {b || c} d'));
  assert.deepEqual([fenced.own, CriticFile.found(fenced)], ['untold', true], 'a fence typed over an export is said');
  var typed = 'It writes ' + exported('{~~x~~}').trim().replace(/\n+/g, ' ') + ' {a || >b}\n';
  assert.equal(read(exported(typed)).text, typed, 'what the writer typed that looks like one comes back');
});

test('pasted, an export is read by its tags only when it is one no one has touched and can stand among a paragraph\'s words', function () {
  function own(text) { return CriticFile.read(text, Core, true).own; }
  var file = exported('A {quick || >fast} plan.');
  assert.equal(own(file), 'told');
  assert.equal(own(file.trim()), 'told');
  assert.equal(own(file.replace(/\n\n\{>>wo:all.*\n/, '')), 'untold', 'part of one');
  assert.equal(own(file.replace('plan', 'plan{>>why<<}')), 'untold');
  assert.equal(own(exported(':::ghost\nGone.\n:::\n\nx')), 'untold', 'a ghosted paragraph would be words of the one it is pasted in');
  assert.equal(CriticFile.read(exported(':::ghost\nGone.\n:::\n\nx'), Core, true).text, '{~~Gone.~~}\n\nx\n');
  assert.equal(own(exported('x\n\n:::alt\na\n---\nb\n:::')), 'untold');
});

/* The outline's notes ------------------------------------------------------------------------- */

test('a paragraph\'s note of the outline comes back as one, on its paragraph; pasted, as the comment it reads as', function () {
  var doc = Core.parseWorkingMarkdown('# T\n\nOne {a || b}.\n\n:::ghost\nTwo.\n:::\n\nThree.');
  var file = Critic.markdown(doc, Core, { paragraphNotes: [1, 2, 3].map(function (i) { return { blockId: doc.blocks[i].id, note: 'n' + i }; }) });
  var back = read(file);
  assert.equal(Core.writeBlocks(blocksOf(back.text)), Core.writeBlocks(doc.blocks));
  assert.deepEqual([back.notes, CriticFile.found(back)], [[{ block: 1, note: 'n1' }, { block: 2, note: 'n2' }, { block: 3, note: 'n3' }], false]);
  var pasted = CriticFile.read(file, Core, true);
  assert.deepEqual([pasted.comments, pasted.notes, /\[n3\]\{\.marginnote\}/.test(pasted.text)], [3, [], true]);
  assert.equal(read(file.replace('Three.', 'Three.{++ Four.++}')).notes[2].block, 3);
});

/* In words ------------------------------------------------------------------------------------- */

test('read by its tags, the notice no longer says the writer\'s own are among the changes', function () {
  var file = exported('A {quick || >fast} plan.').replace('plan', '{++good ++}plan');
  assert.equal(Read.words(read(file), 0, false), 'Marks in this file: 1 change. Each change is a take or ghosted words: click one to choose. Take all and Refuse all settle every change here.');
  assert.match(Read.words(read(file.replace(TAG, '')), 0, false), /2 changes\..*your own takes and ghosted words too if this came from your export\.$/, 'without one it is as it was');
  assert.match(Read.words({ own: 'untold', changes: 0, comments: 0, plain: 0 }, 0, true), /^What you pasted is an export of yours, changed since\. Your own/);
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

test('a block is asked of a tag only where it could be one: by how it starts, or by its length where the tag has other takes round it', function () {
  function may(edits, words) { return Tags.mayBeBlock(Tags.find('{>>wo:block abcdef' + edits + '<<}')[0], words); }
  ['```js\na\n```', '~~~\na\n~~~', '  ```\na\n  ```', '| a |\n|---|', 'a | b\n:-- | --:\nc | d', ':a'].forEach(function (words) { assert.equal(may('', words), true, words); });
  ['', 'A', 'A | b', '| c | d |\n| e | f |', '| c |\n\n|---|', 'x\n```\na\n```', '---'].forEach(function (words) { assert.equal(may('', words), false, words); });
  assert.deepEqual([may(' 0::::alt%0a;5:b', 'words'), may(' 0::::alt%0a;5:b', 'word'), may(' 0::::alt%0a;5:b', 'words;'), may(' 0::::alt%0a;5:b', 'words:')], [true, false, false, true]);
  assert.deepEqual([may(' 2-3:x', '| a |\n|---|'), may(' 2-3:x', 'a b'), may(' x', '| a |\n|---|')], [true, false, false], 'and none of one whose edits aren\'t any');
});

test('made-up tables and code blocks with takes of their own, marked up: each that a tag is of could be one', function () {
  var seen = 0;
  eachDraft(Own.maker(SEED + 7), DRAFTS, function (draft) {
    var out = Own.exported(draft);
    return Tags.find(out).map(function (tag) {
      var above = out.slice(0, tag.start).replace(/\n\n$/, '');
      for (var at = tag.kind === 'block' ? above.length : 0; at > 0;) {
        at = above.lastIndexOf('\n', at - 1);
        if (!Tags.piece(tag, [above.slice(at + 1)])) continue;
        seen += 1;
        return Tags.mayBeBlock(tag, above.slice(at + 1)) ? '' : out;
      }
      return '';
    }).join('');
  });
  assert.ok(seen > DRAFTS / 40, String(seen));
});

test('a code block with tags in it is found by the tag under it, also with marks of a reviewer\'s in it and over its lines', function () {
  var ghost = exported('{~~x~~}').match(TAG)[0];
  var md = 'A {b || >c} d.\n\n:::alt [2]\n```\nold\n```\n---\n```\nfirst\n' + ghost + '\nthen\n\nlast\n```\n:::\n\nEnd.';
  var file = exported(md);
  assert.equal(Core.writeBlocks(blocksOf(read(file).text)), md);
  function found(text) { return CriticOwn.putPieces(text, Core).count; }
  assert.equal(found(file), 2);
  var doubled = edited(md.replace(ghost + '\n', ''), '```\nfirst', '```\nfirst' + ghost);
  assert.equal(found(doubled.replace('last', 'last{++ word++}')), 2, 'a tag put in it, and a mark');
  assert.equal(found(doubled.replace('then\n\nlast', 'then{++\n\nmore++}\n\nlast')), 2, 'a mark over its lines');
  assert.equal(found(doubled.replace('A ', '{++A\n\nB++}A ')), 2, 'one over the lines above');
  assert.equal(found(doubled.replace('last', 'lost')), 1, 'none, a word of it changed');
});

/* What is in a piece --------------------------------------------------------------------------- */

function sameAgain(md) {
  var back = read(exported(md));
  assert.equal(back.own, 'told', md);
  assert.equal(Core.writeBlocks(blocksOf(back.text)), Core.writeBlocks(blocksOf(md)), exported(md));
  assert.equal(CriticFile.found(back), false, Read.words(back, 0, false));
}

test('every kind of space in a piece comes back as it was', function () {
  ['\u00a0', '\u202f', '\u3000', '\u2009', '\ufeff', '\u2028', '\u000b'].forEach(function (space) {
    ['Oui^[Vraiment' + space + '?] ici.', 'A {b' + space + ' || c} d', '{~~' + space + '~~} a', '{~~a' + space + '~~} b', ':::ghost\n```\na' + space + 'b\n```\n:::', ':::ghost\nA {~~b' + space + 'c~~} d\n:::'].forEach(sameAgain);
  });
});

test('code with a mark\'s opening in it is the writer\'s, whatever comes after', function () {
  sameAgain('```\n{++ a\n```\n\nB {c || d}\n\nE {++} f');
});

test('the export reads itself back: a draft that wouldn\'t come back is written as it was before there were tags', function () {
  function write(md) { return Critic.write(Core.parseWorkingMarkdown(md), Core); }
  assert.equal(write('A {b || c}').tagged, true);
  assert.deepEqual(write('A {b || c} \ue017\n\nD {~~e~~}'), { text: 'A {~~c~>b~~} \ue017\n\nD {--e--}\n', tagged: false }, 'a letter the reader keeps for itself');
  assert.deepEqual(write('Plain.'), { text: 'Plain.\n', tagged: false });
  assert.deepEqual(Critic.write(null, Core), { text: '', tagged: false });
});
