'use strict';

// The Board's rules (stream #259 slice G3, DR-03 B; docs/adr/0052): which blocks are cards and
// columns, how a stored board is kept in step with a draft that changed, the order the cards are
// read in, what is said about a move, how it is applied to the draft's blocks, and what is stored.
var test = require('node:test');
var assert = require('node:assert/strict');
var Board = require('../src/board.js');
var Drafts = require('../src/drafts.js');
var Core = require('../src/core.js');

function blocks() {
  return [
    { id: 't', type: 'h1', text: 'Why we rebuilt onboarding' },
    { id: 'a', type: 'p', text: 'Half of new accounts never wrote a second draft. We counted.' },
    { id: 'h1', type: 'h2', text: 'What we tried' },
    { id: 'b', type: 'p', text: 'A tour that points at controls teaches the controls.' },
    { id: 'b-list', type: 'ul', text: 'the toolbar' },
    { id: 'c', type: 'p', text: 'Video walkthroughs were watched and forgotten.', ghosted: true },
    { id: 'empty', type: 'p', text: '' },
    { id: 'h2', type: 'h2', text: 'What changed' },
    { id: 'd', type: 'p', text: 'Second-draft rate went from 48% to 71%.' }
  ];
}

function ids(list) {
  return list.map(function (x) { return x.id; });
}

/** Where a tidy board has everything: columns 300 apart, cards stacked under their heading. */
function tidyPlaces(items) {
  var places = [];
  var col = -1;
  var y = 0;
  items.forEach(function (item) {
    if (item.kind === 'heading') { col += 1; y = 0; } else y += 100;
    places.push({ id: item.id, kind: item.kind, x: col * 300, y: y, width: 260, height: 80 });
  });
  return places;
}

function place(places, id, at) {
  return places.map(function (p) { return p.id === id ? Object.assign({}, p, at) : p; });
}

test('each heading is a column and each paragraph with words a card; a ghosted paragraph is faded', function () {
  var items = Board.items(blocks());
  assert.deepEqual(ids(items), ['t', 'a', 'h1', 'b', 'c', 'h2', 'd']);
  assert.deepEqual(items.map(function (i) { return i.kind; }), ['heading', 'card', 'heading', 'card', 'card', 'heading', 'card']);
  assert.equal(items[0].text, '1 · Why we rebuilt onboarding');
  assert.equal(items[1].text, '¶ 1\nHalf of new accounts never wrote a second draft.');
  assert.equal(items[4].text, '¶ 3 · ghosted\nVideo walkthroughs were watched and forgotten.');
  assert.equal(items[4].faded, true);
  assert.equal(items[1].faded, false);
  assert.equal(items[3].lead, 'a tour that points at controls teaches the');
});

test('paragraphs before the first heading get a column of their own', function () {
  var items = Board.items([{ id: 'x', type: 'p', text: 'No title yet.' }, { id: 'h', type: 'h2', text: 'Then' }]);
  assert.deepEqual(ids(items), [Board.TOP, 'x', 'h']);
  assert.equal(items[0].text, 'Opening');
  assert.equal(items[2].text, '1 · Then');
  assert.deepEqual(Board.plan([{ id: 'x', type: 'p', text: 'No title yet.' }], null).order, ['x']);
  assert.deepEqual(Board.items([]), []);
});

test('a new board has nothing to rename and is not in step; a stored one whose draft is as it was is', function () {
  var first = Board.plan(blocks(), null);
  assert.deepEqual(first.order, ['t', 'a', 'h1', 'b', 'c', 'h2', 'd']);
  assert.deepEqual(first.renames, {});
  assert.equal(first.inStep, false);
  var record = Board.record({ elements: [] }, first.items);
  assert.equal(Board.plan(blocks(), record).inStep, true);
  var moved = blocks();
  moved.splice(1, 0, moved.splice(3, 1)[0]);
  assert.equal(Board.plan(moved, record).inStep, false);
});

test('a paragraph whose id is new (after Source or sync) finds its card by its opening words', function () {
  var record = Board.record({ elements: [] }, Board.items(blocks()));
  var again = blocks().map(function (b) { return Object.assign({}, b, { id: 'n-' + b.id }); });
  again.push({ id: 'n-new', type: 'p', text: 'A paragraph written since.' });
  var plan = Board.plan(again, record);
  assert.deepEqual(plan.renames, { t: 'n-t', a: 'n-a', h1: 'n-h1', b: 'n-b', c: 'n-c', h2: 'n-h2', d: 'n-d' });
  assert.equal(plan.inStep, false, 'a paragraph was added');
  again.pop();
  assert.equal(Board.plan(again, record).inStep, true, 'the same draft under new ids');
  var other = [{ id: 'z', type: 'p', text: 'Nothing the board has seen.' }];
  assert.deepEqual(Board.plan(other, record).renames, {}, 'a card whose paragraph has gone is not given to another');
});

test('cards are read column by column, top to bottom, by where they sit', function () {
  var items = Board.items(blocks());
  var places = tidyPlaces(items);
  assert.deepEqual(Board.readOrder(items, places), ['t', 'a', 'h1', 'b', 'c', 'h2', 'd']);
  // d dragged to the top of "What we tried"; a card with no place stays last in its own column.
  var dragged = place(places, 'd', { x: 320, y: 40 }).filter(function (p) { return p.id !== 'b'; });
  assert.deepEqual(Board.readOrder(items, dragged), ['t', 'a', 'h1', 'd', 'c', 'b', 'h2']);
  // Two cards level with each other read left to right.
  var level = place(place(places, 'b', { x: 330, y: 150 }), 'c', { x: 290, y: 150 });
  assert.deepEqual(Board.readOrder(items, level).slice(2, 5), ['h1', 'c', 'b']);
  assert.deepEqual(Board.readOrder(items, []), ['t', 'a', 'h1', 'b', 'c', 'h2', 'd'], 'with no columns placed, the draft\'s order');
});

test('a first board is laid out in columns, left to right, cards stacked under their heading', function () {
  var items = Board.items(blocks());
  var fresh = items.map(function (item) {
    return { id: item.id, kind: item.kind, x: 0, y: 0, width: 260, height: item.kind === 'heading' ? 50 : 90, fresh: true };
  });
  var moves = Board.arrange(items, fresh, false);
  var at = {};
  moves.forEach(function (m) { at[m.id] = [m.x, m.y]; });
  assert.deepEqual(at.h1, [260 + Board.GAP_X, 0]);
  assert.deepEqual(at.h2, [2 * (260 + Board.GAP_X), 0]);
  assert.deepEqual(at.a, [0, 50 + Board.GAP_Y]);
  assert.deepEqual(at.b, [260 + Board.GAP_X, 50 + Board.GAP_Y]);
  assert.deepEqual(at.c, [260 + Board.GAP_X, 50 + Board.GAP_Y + 90 + Board.GAP_Y]);
  assert.equal(at.t, undefined, 'the first column is where it was put');
});

test('a board in step with its draft is left exactly as the writer arranged it', function () {
  var items = Board.items(blocks());
  var places = place(tidyPlaces(items), 'd', { x: 320, y: 40 });
  assert.deepEqual(Board.arrange(items, places, true), [], 'a move not yet applied waits');
  assert.deepEqual(ids(Board.arrange(items, places, false)).sort(), ['b', 'c', 'd'], 'the draft wins: both columns are stacked again');
  assert.deepEqual(Board.arrange(items, tidyPlaces(items), false), [], 'cards that agree with the draft are not touched');
});

test('a paragraph or heading added to the draft gets a card in its column; the other columns stay', function () {
  var draft = blocks();
  draft.splice(4, 0, { id: 'new', type: 'p', text: 'Written since the board was last open.' });
  draft.push({ id: 'h3', type: 'h2', text: 'Next' });
  var items = Board.items(draft);
  var old = tidyPlaces(Board.items(blocks()));
  var places = place(old, 'a', { x: 10, y: 400 }).concat([
    { id: 'new', kind: 'card', x: 0, y: 0, width: 260, height: 80, fresh: true },
    { id: 'h3', kind: 'heading', x: 0, y: 0, width: 260, height: 80, fresh: true }
  ]);
  var moves = Board.arrange(items, places, true);
  assert.deepEqual(ids(moves).sort(), ['b', 'c', 'h3', 'new'], 'the column with the new card is stacked again; a stays where it was put');
  var at = {};
  moves.forEach(function (m) { at[m.id] = [m.x, m.y]; });
  assert.deepEqual(at.h3, [600 + 260 + Board.GAP_X, 0], 'to the right of the last column');
  assert.deepEqual(at.new, [300, 80 + Board.GAP_Y + 80 + Board.GAP_Y]);
  assert.deepEqual(at.b, [300, 80 + Board.GAP_Y]);
});

test('one moved card is named with where it now comes; several are counted', function () {
  var items = Board.items(blocks());
  var places = tidyPlaces(items);
  assert.equal(Board.pending(items, places), null);

  var one = Board.pending(items, place(places, 'd', { x: 320, y: 150 }));
  assert.deepEqual(one.order, ['t', 'a', 'h1', 'b', 'd', 'c', 'h2']);
  assert.equal(one.title, '1 paragraph moved');
  assert.equal(one.detail, '¶ 4 now comes after ¶ 2.');

  var first = Board.pending(items, place(places, 'd', { x: 320, y: 40 }));
  assert.equal(first.detail, '¶ 4 now comes first under “What we tried”.');

  var two = Board.pending(items, place(place(places, 'd', { x: 20, y: 40 }), 'a', { x: 620, y: 300 }));
  assert.deepEqual(two.order, ['t', 'd', 'h1', 'b', 'c', 'h2', 'a']);
  assert.equal(two.title, '2 paragraphs moved');
  assert.equal(two.detail, 'The draft’s paragraphs will take the order of the cards.');

  var top = Board.items([{ id: 'x', type: 'p', text: 'One.' }, { id: 'h', type: 'h2', text: 'Then' }, { id: 'y', type: 'p', text: 'Two.' }]);
  var opened = Board.pending(top, place(tidyPlaces(top), 'y', { x: 0, y: 40 }));
  assert.equal(opened.detail, '¶ 2 now comes first, before the first heading.');
});

test('applying an order moves each card\'s paragraph with the blocks that follow it; headings stay', function () {
  var draft = blocks();
  var out = Board.reorder(draft, ['t', 'a', 'h1', 'd', 'c', 'b', 'h2']);
  assert.deepEqual(ids(out), ['t', 'a', 'h1', 'd', 'c', 'empty', 'b', 'b-list', 'h2']);
  assert.deepEqual(ids(draft), ['t', 'a', 'h1', 'b', 'b-list', 'c', 'empty', 'h2', 'd'], 'the draft given is not changed');
  var led = [{ id: 'img', type: 'p', text: '' }].concat(blocks());
  assert.equal(Board.reorder(led, ['t', 'a', 'h1', 'b', 'c', 'h2', 'd'])[0].id, 'img', 'what comes before the first card stays first');
  assert.deepEqual(ids(Board.reorder(draft, ['t', 'a', 'h1', 'c', 'b', 'h2'])), ['t', 'a', 'h1', 'c', 'empty', 'b', 'b-list', 'h2', 'd'], 'a block the order does not name stays with the one before it');
  assert.equal(Board.reorder(draft, ['t', 'a', 'h1', 'b', 'c', 'h2', 'zzz']), null, 'an order that names a paragraph the draft lacks is refused');
  assert.equal(Board.reorder(draft, ['t', 'a', 'h1', 'b', 'c', 'h2', 'd', 'd']), null);
});

test('the board is one field of the draft\'s meta: read back only when it is one, kept through Source, in no file', function () {
  var items = Board.items(blocks());
  var record = Board.record({ elements: [{ id: 'e1' }], files: {} }, items);
  assert.equal(record.v, 1);
  assert.deepEqual(record.order, ['t', 'a', 'h1', 'b', 'c', 'h2', 'd']);
  assert.equal(record.leads.d, 'seconddraft rate went from 48 to 71');
  assert.deepEqual(Board.stored({ board: record }), record);
  [null, {}, { board: 'x' }, { board: { v: 2, scene: { elements: [] }, order: [] } }, { board: { v: 1, scene: {}, order: [] } },
    { board: { v: 1, scene: { elements: [] }, order: 'no' } }, { board: 3 }].forEach(function (meta) {
    assert.equal(Board.stored(meta), null);
  });
  var kept = Drafts.keptThroughSource({ board: record }, {});
  assert.deepEqual(kept.board, record, 'a trip through Source keeps the board');
  assert.equal(Drafts.copiedToSibling({ board: record }).board, undefined, 'a channel copy starts without one');

  var doc = Core.parseWorkingMarkdown('# A piece\n\nOne paragraph.\n', { title: 'A piece' });
  var before = Core.serializeWorkingMarkdown(doc);
  doc.meta.board = record;
  assert.equal(Core.serializeWorkingMarkdown(doc), before, 'the working .md does not hold it');
  assert.equal(Core.serializeCleanMarkdown(doc).indexOf('e1'), -1);
  assert.equal(Core.computeDocumentStats(doc).activeWords, 4, 'nor does the word count');
});

test('a board over 2 MiB is not stored, and the words say so', function () {
  var small = Board.record({ elements: [] }, []);
  assert.equal(Board.tooLarge(small), false);
  var big = Board.record({ elements: [], files: { f: { dataURL: new Array(2 * 1024 * 1024 + 2).join('x') } } }, []);
  assert.equal(Board.tooLarge(big), true);
  assert.match(Board.sizeWords(big), /^This board is 2\.0 MB, and a board can be up to 2 MB\./);
});

test('the place is named after its draft', function () {
  assert.equal(Board.placeTitle('Tides'), 'Board · “Tides”');
  assert.equal(Board.placeTitle(''), 'Board · “Untitled”');
});

/* Slice G4: the list of cards, new cards, and the looks. */

function newPlace(id, at, text) {
  return Object.assign({ id: id, kind: 'new', width: 260, height: 80, text: text }, at);
}

test('the board as a list: each column with its cards as they sit, top to bottom', function () {
  var items = Board.items(blocks());
  var places = place(tidyPlaces(items), 'd', { x: 300, y: 50 });
  var cols = Board.columns(items, places);
  assert.deepEqual(cols.map(function (c) { return [c.id, c.title, ids(c.cards)]; }), [
    ['t', '1 · Why we rebuilt onboarding', ['a']],
    ['h1', '2 · What we tried', ['d', 'b', 'c']],
    ['h2', '3 · What changed', []]
  ]);
  assert.equal(cols[1].cards[0].name, '¶ 4');
  assert.equal(cols[1].cards[0].words, 'Second-draft rate went from 48% to 71%.');
  assert.equal(Board.columns(Board.items([{ id: 'x', type: 'p', text: 'No title yet.' }]), [])[0].title, 'Opening');
});

test('a card moved in the list goes up, down or to the foot of a column, and the canvas is told where', function () {
  var items = Board.items(blocks());
  var places = tidyPlaces(items);
  var up = Board.shift(items, places, 'c', 'up');
  assert.deepEqual(ids(up), ['t', 'a', 'h1', 'c', 'b', 'h2', 'd']);
  var moves = Board.arrange(up, places, false);
  assert.deepEqual(ids(moves).sort(), ['b', 'c']);
  assert.ok(moves.filter(function (m) { return m.id === 'c'; })[0].y < moves.filter(function (m) { return m.id === 'b'; })[0].y);
  assert.deepEqual(ids(Board.shift(items, places, 'b', 'down')), ['t', 'a', 'h1', 'c', 'b', 'h2', 'd']);
  assert.deepEqual(ids(Board.shift(items, places, 'b', 'h2')), ['t', 'a', 'h1', 'c', 'h2', 'd', 'b']);
  var across = Board.arrange(Board.shift(items, places, 'b', 'h2'), places, false);
  assert.deepEqual(across.filter(function (m) { return m.id === 'b'; })[0], { id: 'b', x: 600, y: 2 * (80 + Board.GAP_Y) });
  assert.equal(Board.shift(items, places, 'b', 'up'), null, 'already first in its column');
  assert.equal(Board.shift(items, places, 'd', 'down'), null, 'already last');
  assert.equal(Board.shift(items, places, 'b', 'h1'), null, 'already in that column');
  assert.equal(Board.shift(items, places, 'b', 'nowhere'), null);
  assert.equal(Board.shift(items, places, 'gone', 'up'), null);
});

test('where a card is in the list is said in words', function () {
  var items = Board.items(blocks());
  var places = tidyPlaces(items);
  assert.equal(Board.seatWords(items, places, 'c'), '¶ 3 is 2 of 2 under “What we tried”.');
  assert.equal(Board.seatWords(Board.items([{ id: 'x', type: 'p', text: 'No title yet.' }]), [], 'x'), '¶ 1 is 1 of 1 under “Opening”.');
  assert.equal(Board.seatWords(items, places, 'gone'), '');
});

test('a new card is the writer\'s: it sits in the column it is nearest and is counted as not written yet', function () {
  var items = Board.items(blocks());
  var places = tidyPlaces(items).concat([newPlace(Board.NEW + 'n1', { x: 610, y: 400 }, Board.newText('What we’d do differently next time'))]);
  var cols = Board.columns(items, places);
  assert.deepEqual(ids(cols[2].cards), ['d', Board.NEW + 'n1']);
  assert.equal(cols[2].cards[1].name, 'New card');
  assert.equal(cols[2].cards[1].words, 'What we’d do differently next time');
  assert.equal(cols[2].cards[1].fresh, true);
  var waiting = Board.pending(items, places);
  assert.equal(waiting.moved, 0);
  assert.equal(waiting.title, '');
  assert.equal(waiting.freshTitle, '1 card not written yet');
  assert.equal(waiting.freshDetail, '“What we’d do differently next time” becomes an empty paragraph with that note.');
  assert.deepEqual(waiting.order, ['t', 'a', 'h1', 'b', 'c', 'h2', 'd', Board.NEW + 'n1']);
  var two = Board.pending(items, places.concat([newPlace(Board.NEW + 'n2', { x: 0, y: 900 }, 'typed over the tag')]));
  assert.equal(two.freshTitle, '2 cards not written yet');
  assert.equal(two.freshDetail, 'Each becomes an empty paragraph with its line as the paragraph’s note.');
  assert.deepEqual(two.order, ['t', 'a', Board.NEW + 'n2', 'h1', 'b', 'c', 'h2', 'd', Board.NEW + 'n1']);
  var bare = Board.pending(items, tidyPlaces(items).concat([newPlace(Board.NEW + 'n3', { x: 0, y: 900 }, Board.newText(''))]));
  assert.equal(bare.freshDetail, 'It becomes an empty paragraph.');
  assert.equal(Board.intent('new · not written yet\n  two\nlines '), 'two lines');
});

test('a new card and a moved paragraph are said apart, and the move is still about paragraphs', function () {
  var items = Board.items(blocks());
  var places = place(tidyPlaces(items), 'd', { x: 300, y: 50 }).concat([newPlace(Board.NEW + 'n1', { x: 300, y: 20 }, Board.newText('A bridge'))]);
  var waiting = Board.pending(items, places);
  assert.equal(waiting.title, '1 paragraph moved');
  assert.equal(waiting.detail, '¶ 4 now comes first under “What we tried”.');
  assert.equal(waiting.one, 'd');
  assert.equal(waiting.freshTitle, '1 card not written yet');
});

test('with no heading at all, a new card still has a column', function () {
  var places = [newPlace(Board.NEW + 'n1', { x: 0, y: 0 }, Board.newText('Start here'))];
  assert.deepEqual(Board.pending([], places).order, [Board.NEW + 'n1']);
  assert.equal(Board.columns([], places)[0].title, 'Opening');
});

test('where a new card goes: the foot of the last column', function () {
  var items = Board.items(blocks());
  var places = tidyPlaces(items);
  assert.deepEqual(Board.newCard(items, places), { text: Board.newText(''), x: 600, y: 100 + 80 + Board.GAP_Y });
  assert.deepEqual(Board.newCard(items, places.filter(function (p) { return p.id !== 'd'; })), { text: Board.newText(''), x: 600, y: 80 + Board.GAP_Y });
  assert.deepEqual(Board.newCard([], []), { text: Board.newText(''), x: 0, y: 0 });
});

test('applying makes each new card an empty paragraph at its place, with its line as the paragraph\'s note', function () {
  var draft = blocks();
  var items = Board.items(draft);
  var places = tidyPlaces(items).concat([
    newPlace(Board.NEW + 'n1', { x: 300, y: 150 }, Board.newText('A bridge to the numbers')),
    newPlace(Board.NEW + 'n2', { x: 600, y: 900 }, Board.newText(''))
  ]);
  var n = 0;
  var done = Board.applied(draft, [{ blockId: 'a', lead: 'half', note: 'opens' }], Board.pending(items, places), function () { n += 1; return { id: 'made' + n, type: 'p', text: '' }; });
  assert.deepEqual(ids(done.blocks), ['t', 'a', 'h1', 'b', 'b-list', 'made1', 'c', 'empty', 'h2', 'd', 'made2']);
  assert.deepEqual(done.notes, [{ blockId: 'a', lead: 'half', note: 'opens' }, { blockId: 'made1', lead: '', note: 'A bridge to the numbers' }]);
  assert.deepEqual(done.adopted, [{ from: Board.NEW + 'n1', block: 'made1', line: 'A bridge to the numbers' }, { from: Board.NEW + 'n2', block: 'made2', line: '' }]);
  assert.equal(ids(draft).length, 9, 'the draft given is not changed');
  assert.equal(Board.applied(draft, [], { order: ['a', 'a'], fresh: [] }, null), null);
});

test('an empty paragraph with a note is a card "not written yet"; one without a note is no card', function () {
  var draft = blocks();
  var items = Board.items(draft, [{ blockId: 'empty', lead: '', note: 'A bridge to the numbers' }]);
  assert.deepEqual(ids(items), ['t', 'a', 'h1', 'b', 'c', 'empty', 'h2', 'd']);
  assert.equal(items[5].text, '¶ 4 · not written yet\nA bridge to the numbers');
  assert.equal(items[5].planned, true);
  assert.equal(items[5].words, 'A bridge to the numbers');
  assert.equal(items[6 + 1].text.split('\n')[0], '¶ 5');
  var waiting = Board.pending(items, tidyPlaces(items));
  assert.equal(waiting, null, 'it is the draft\'s now: nothing waits');
  assert.equal(Board.plan(draft, null, [{ blockId: 'empty', lead: '', note: 'x' }]).items.length, 8);
});

test('while one move waits its card is dressed as moved, with the number it will have and the one it has', function () {
  var items = Board.items(blocks());
  var places = place(tidyPlaces(items), 'd', { x: 300, y: 50 });
  var dressed = Board.dressed(items, Board.pending(items, places));
  var card = dressed.filter(function (i) { return i.id === 'd'; })[0];
  assert.equal(card.moved, true);
  assert.equal(card.text, '¶ 2 · moved from 4\nSecond-draft rate went from 48% to 71%.');
  assert.equal(dressed.filter(function (i) { return i.moved; }).length, 1);
  var ghost = Board.dressed(items, Board.pending(items, place(tidyPlaces(items), 'c', { x: 0, y: 50 })));
  assert.equal(ghost.filter(function (i) { return i.id === 'c'; })[0].text, '¶ 1 · moved from 3 · ghosted\nVideo walkthroughs were watched and forgotten.');
  var across = Board.dressed(items, Board.pending(items, place(tidyPlaces(items), 'b', { x: 0, y: 900 })));
  assert.equal(across.filter(function (i) { return i.id === 'b'; })[0].text.split('\n')[0], '¶ 2 · moved', 'the same number, under another heading');
  var several = place(place(tidyPlaces(items), 'd', { x: 300, y: 50 }), 'a', { x: 600, y: 300 });
  assert.equal(Board.dressed(items, Board.pending(items, several)), items, 'several moves: no card is singled out');
  assert.equal(Board.dressed(items, null), items);
});

// Stream #259 slice K4, fq-32: the Board's three smaller faults (two of them are rules).
test('a column stacked again keeps a new card clear of the others: it goes to the foot (fq-32)', function () {
  var draft = blocks();
  draft.splice(6, 0, { id: 'since', type: 'p', text: 'Written since the board was last open.' });
  var items = Board.items(draft);
  var old = tidyPlaces(Board.items(blocks()));
  // A new card sits at the foot of "What we tried", just where the paragraph written since would be stacked.
  var places = old.concat([
    { id: Board.NEW + '1', kind: 'new', x: 300, y: 300, width: 260, height: 80, text: Board.newText('Why it failed') },
    { id: 'since', kind: 'card', x: 0, y: 0, width: 260, height: 80, fresh: true }
  ]);
  var at = {};
  Board.arrange(items, places, false).forEach(function (m) { at[m.id] = [m.x, m.y]; });
  var third = 80 + Board.GAP_Y + 2 * (80 + Board.GAP_Y);
  assert.deepEqual(at.since, [300, third], 'the paragraph written since is third under its heading');
  assert.deepEqual(at[Board.NEW + '1'], [300, third + 80 + Board.GAP_Y], 'and the new card is below it, not under it');
  // A column that is not stacked again leaves its new card where the writer put it.
  var calm = old.concat([{ id: Board.NEW + '1', kind: 'new', x: 300, y: 150, width: 260, height: 80, text: Board.newText('') }]);
  assert.deepEqual(Board.arrange(Board.items(blocks()), calm, false), []);
});

test('a draft changed elsewhere keeps the columns it did not change as the writer arranged them (fq-32)', function () {
  var items = Board.items(blocks());
  // d was dragged from "What changed" to the top of "Why we rebuilt onboarding": a move not yet applied.
  var places = place(tidyPlaces(items), 'd', { x: 10, y: 40 });
  var record = Board.record({ elements: [] }, items);
  var draft = blocks();
  draft.splice(4, 0, { id: 'since', type: 'p', text: 'Written since, under What we tried.' });
  var plan = Board.plan(draft, record);
  assert.equal(plan.inStep, false);
  assert.deepEqual(plan.kept, { t: true, h1: true, h2: true }, 'no column of the draft\'s is in another order (the one with a new paragraph is stacked for that)');
  var now = places.concat([{ id: 'since', kind: 'card', x: 0, y: 0, width: 260, height: 80, fresh: true }]);
  var moved = ids(Board.arrange(plan.items, now, plan.kept)).sort();
  assert.deepEqual(moved, ['b', 'c', 'since'], 'only the changed column is stacked again; d waits where it was put');
  assert.equal(Board.pending(plan.items, place(now, 'since', { x: 300, y: 150, fresh: false })).moved, 1, 'so its move still waits');
  assert.deepEqual(ids(Board.arrange(plan.items, now, false)).sort(), ['a', 'b', 'c', 'd', 'since'], 'without that, the draft wins everywhere');
});

test('which columns are kept: not one the draft reordered, nor any when the headings changed (fq-32)', function () {
  var items = Board.items(blocks());
  var record = Board.record({ elements: [] }, items);
  assert.deepEqual(Board.plan(blocks(), record).kept, { t: true, h1: true, h2: true });
  assert.deepEqual(Board.plan(blocks(), null).kept, {}, 'no stored board: nothing to keep');
  var swapped = blocks();
  swapped.splice(3, 0, swapped.splice(5, 1)[0]);
  assert.deepEqual(Board.plan(swapped, record).kept, { t: true, h1: false, h2: true });
  var gone = blocks().filter(function (b) { return b.id !== 'c'; });
  assert.deepEqual(Board.plan(gone, record).kept, { t: true, h1: false, h2: true }, 'what has gone gives its column back to the draft');
  var headless = blocks().filter(function (b) { return b.id !== 'h1'; });
  assert.deepEqual(Board.plan(headless, record).kept, { t: false, h2: true }, 'a heading that went: its cards are the column before\'s');
  var across = blocks();
  across.push(across.splice(3, 1)[0]);
  assert.deepEqual(Board.plan(across, record).kept, { t: true, h1: false, h2: false });
  var headed = blocks().concat([{ id: 'h3', type: 'h2', text: 'Next' }]);
  assert.deepEqual(Board.plan(headed, record).kept, {}, 'a new heading: the draft wins');
  var opening = [{ id: 'x', type: 'p', text: 'No title yet.' }, { id: 'y', type: 'p', text: 'Nor here.' }];
  var plain = Board.record({ elements: [] }, Board.items(opening));
  var kept = {};
  kept[Board.TOP] = true;
  assert.deepEqual(Board.plan(opening.concat([{ id: 'z', type: 'p', text: 'Added.' }]), plain).kept, kept);
});

test('a card waiting in a column that is stacked again is put at its foot, not under the others (fq-32)', function () {
  var items = Board.items(blocks());
  // d waits at the foot of "What we tried"; the draft then gains a paragraph there.
  var places = place(tidyPlaces(items), 'd', { x: 300, y: 300 });
  var record = Board.record({ elements: [] }, items);
  var draft = blocks();
  draft.splice(6, 0, { id: 'since', type: 'p', text: 'Written since.' });
  var plan = Board.plan(draft, record);
  var at = {};
  Board.arrange(plan.items, places.concat([{ id: 'since', kind: 'card', x: 0, y: 0, width: 260, height: 80, fresh: true }]), plan.kept)
    .forEach(function (m) { at[m.id] = [m.x, m.y]; });
  var third = 80 + Board.GAP_Y + 2 * (80 + Board.GAP_Y);
  assert.deepEqual(at.since, [300, third]);
  assert.deepEqual(at.d, [300, third + 80 + Board.GAP_Y], 'still in the column it was moved to, below the new paragraph\'s card');
});

test('a card whose move waits stays where it was put when a paragraph is written in the column it came from (review of #400)', function () {
  var items = Board.items(blocks());
  // d was moved from "What changed" to the foot of "What we tried"; then a paragraph is written under "What changed".
  var places = place(tidyPlaces(items), 'd', { x: 300, y: 300 });
  var record = Board.record({ elements: [] }, items);
  var draft = blocks().concat([{ id: 'since', type: 'p', text: 'Written since, under What changed.' }]);
  var plan = Board.plan(draft, record);
  var at = {};
  Board.arrange(plan.items, places.concat([{ id: 'since', kind: 'card', x: 0, y: 0, width: 260, height: 80, fresh: true }]), plan.kept)
    .forEach(function (m) { at[m.id] = [m.x, m.y]; });
  assert.equal(at.d, undefined, 'the moved card is not taken back');
  assert.deepEqual(at.since, [600, 80 + Board.GAP_Y], 'the new paragraph\'s card is stacked under its heading');
  var now = place(places, 'd', {}).concat([{ id: 'since', kind: 'card', x: 600, y: 96, width: 260, height: 80 }]);
  assert.equal(Board.pending(plan.items, now).moved, 1, 'and its move still waits');
});
