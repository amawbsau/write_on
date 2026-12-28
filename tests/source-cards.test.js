'use strict';

// Source cards (stream #293, slice C1; docs/adr/0069): the model kept in a draft's meta.
var test = require('node:test');
var assert = require('node:assert/strict');
var Cards = require('../src/source-cards.js');
var Drafts = require('../src/drafts.js');

var SOLNIT = { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' };

function ids() {
  var n = 0;
  return function (prefix) { n += 1; return prefix + n; };
}

function draft() {
  return { meta: {}, overflow: [] };
}

function seeded() {
  var doc = draft();
  var id = ids();
  Cards.add(doc, { excerpt: 'Walking keeps the body busy.', source: SOLNIT, page: 'p. 14' }, 100, id);
  Cards.add(doc, { excerpt: 'People thought of more while walking.', source: { title: 'Give Your Ideas Some Legs', author: 'Oppezzo, Marily and Schwartz, Daniel L.', year: '2014' }, note: 'For the ending' }, 200, id);
  return { doc: doc, id: id };
}

test('a card by hand is kept in the draft\'s meta with its source', function () {
  var doc = draft();
  var card = Cards.add(doc, { excerpt: '  Walking keeps the body busy.  ', source: SOLNIT, page: ' p. 14 ', note: '' }, 100, ids());
  assert.deepEqual(doc.meta.sourceCards, {
    sources: [{ id: 'src1', title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' }],
    cards: [{ id: 'sc2', sourceId: 'src1', excerpt: 'Walking keeps the body busy.', page: 'p. 14', note: '', createdAt: 100 }]
  });
  assert.equal(card, doc.meta.sourceCards.cards[0]);
  assert.equal(Cards.count(doc), 1);
});

test('a card with no excerpt is not made, and a draft with no cards keeps no field', function () {
  var doc = draft();
  assert.equal(Cards.add(doc, { excerpt: '   ', source: SOLNIT }, 1, ids()), null);
  assert.equal(Cards.add(doc, {}, 1, ids()), null);
  assert.equal('sourceCards' in doc.meta, false);
  assert.equal(Cards.count(doc), 0);
  assert.equal(Cards.count(null), 0);
  assert.deepEqual(Cards.groups({ meta: { sourceCards: 'x' } }), []);
});

test('a second card names a source already here, by its id or by the same title, author and year', function () {
  var s = seeded();
  Cards.add(s.doc, { excerpt: 'A city walked through is a city read.', sourceId: 'src1', page: 'p. 171' }, 300, s.id);
  Cards.add(s.doc, { excerpt: 'Again.', source: { title: 'wanderlust', author: 'SOLNIT, Rebecca', year: '2000' } }, 400, s.id);
  assert.equal(Cards.read(s.doc).sources.length, 2);
  var groups = Cards.groups(s.doc);
  assert.deepEqual(groups.map(function (g) { return [g.heading, g.cards.length]; }), [['Solnit, Wanderlust', 3], ['Oppezzo & Schwartz, Give Your Ideas Some Legs', 1]]);
  assert.equal(Cards.add(s.doc, { excerpt: 'Lost.', sourceId: 'gone' }, 500, s.id).sourceId, s.doc.meta.sourceCards.sources[2].id, 'an unknown id makes a source of what was typed');
});

test('the heading and the line on a card say who, what, when and where', function () {
  assert.equal(Cards.heading(SOLNIT), 'Solnit, Wanderlust');
  assert.equal(Cards.heading({ title: 'A Field Guide', author: '' }), 'A Field Guide');
  assert.equal(Cards.heading({ title: '', author: 'Rebecca Solnit' }), 'Solnit');
  assert.equal(Cards.heading({ author: 'A, B and C, D and E, F', title: 'T' }), 'A et al., T');
  assert.equal(Cards.heading({}), 'No source');
  assert.equal(Cards.heading(null), 'No source');
  assert.deepEqual(Cards.line(SOLNIT, { page: 'p. 14' }), { who: 'Solnit', title: 'Wanderlust', rest: ' (2000), p. 14' });
  assert.deepEqual(Cards.line({ title: 'Notes' }, { page: '' }), { who: '', title: 'Notes', rest: '' });
  assert.deepEqual(Cards.line(null, { page: 'loc. 80' }), { who: '', title: '', rest: 'loc. 80' });
  // With no year (an imported source: Readwise gives none), the page follows a comma.
  assert.deepEqual(Cards.line({ title: 'Wanderlust', author: 'Rebecca Solnit', year: '' }, { page: 'p. 5' }), { who: 'Solnit', title: 'Wanderlust', rest: ', p. 5' });
  assert.deepEqual(Cards.line({ title: '', author: 'Rebecca Solnit', year: '' }, { page: 'p. 5' }), { who: 'Solnit', title: '', rest: ', p. 5' });
});

test('a card is edited: its excerpt, page, note and source; a source no card names goes', function () {
  var s = seeded();
  var card = Cards.update(s.doc, 'sc2', { excerpt: 'Walking frees the mind.', page: '', note: 'Opening', sourceId: 'src3' });
  assert.deepEqual([card.excerpt, card.page, card.note, card.sourceId, card.createdAt], ['Walking frees the mind.', '', 'Opening', 'src3', 100]);
  assert.deepEqual(Cards.read(s.doc).sources.map(function (x) { return x.id; }), ['src3']);
  assert.equal(Cards.update(s.doc, 'sc2', { excerpt: '' }), null, 'an edit to nothing is refused');
  assert.equal(Cards.update(s.doc, 'nope', { excerpt: 'x' }), null);
  assert.equal(Cards.find(s.doc, 'sc2').excerpt, 'Walking frees the mind.');
});

test('a card is removed, and put back where it was with its source', function () {
  var s = seeded();
  var taken = Cards.remove(s.doc, 'sc2');
  assert.equal(taken.card.id, 'sc2');
  assert.equal(Cards.count(s.doc), 1);
  assert.deepEqual(Cards.read(s.doc).sources.map(function (x) { return x.id; }), ['src3']);
  Cards.restore(s.doc, taken);
  assert.deepEqual(Cards.read(s.doc).cards.map(function (c) { return c.id; }), ['sc2', 'sc4']);
  assert.deepEqual(Cards.read(s.doc).sources.map(function (x) { return x.id; }).sort(), ['src1', 'src3']);
  assert.equal(Cards.remove(s.doc, 'nope'), null);
  Cards.remove(s.doc, 'sc2');
  Cards.remove(s.doc, 'sc4');
  assert.equal('sourceCards' in s.doc.meta, false);
});

test('where a card came from is carried: Readwise\'s highlight and its link back (for C3)', function () {
  var doc = draft();
  var from = { kind: 'readwise', id: '77', url: 'https://readwise.io/open/77' };
  var card = Cards.add(doc, { excerpt: 'Kept.', source: SOLNIT, from: from }, 1, ids());
  assert.deepEqual(card.from, from);
  assert.equal('from' in Cards.add(doc, { excerpt: 'By hand.', sourceId: card.sourceId, from: { kind: '' } }, 2, ids()), false);
});

test('text is held to a length, and what is not a card or a source is not read', function () {
  var doc = draft();
  var card = Cards.add(doc, { excerpt: 'x'.repeat(Cards.LIMITS.excerpt + 5), source: { title: 't'.repeat(900) }, note: 'n'.repeat(5000) }, 1, ids());
  assert.equal(card.excerpt.length, Cards.LIMITS.excerpt);
  assert.equal(card.note.length, Cards.LIMITS.note);
  assert.equal(Cards.read(doc).sources[0].title.length, Cards.LIMITS.field);
  doc.meta.sourceCards.cards.push(null, { id: 'bad' }, { id: 'c9', excerpt: 'Stray.', sourceId: 'gone' });
  doc.meta.sourceCards.sources.push(7);
  assert.equal(Cards.count(doc), 2);
  var groups = Cards.groups(doc);
  assert.equal(groups[1].heading, 'No source');
  assert.equal(groups[1].source, null);
});

test('the cards stay with the draft through Source view, whole, with what later slices add', function () {
  var s = seeded();
  s.doc.meta.sourceCards.cards[0].inEssay = true;
  var kept = Drafts.keptThroughSource(s.doc.meta, { title: 'T' });
  assert.deepEqual(kept.sourceCards, s.doc.meta.sourceCards);
  assert.equal(Cards.count({ meta: { sourceCards: [] } }), 0);
  assert.equal(Cards.count({ meta: {} }), 0);
});

/* Slice C2: a card into the essay -------------------------------------------------------------- */

var References = require('../src/references.js');

test('adding a card to the essay gives its quotation and citation, and makes its source a reference', function () {
  var s = seeded();
  var made = Cards.quote(s.doc, 'sc2');
  assert.deepEqual([made.quote, made.citation, made.key], ['Walking keeps the body busy.', '[@solnit2000, p. 14]', 'solnit2000']);
  assert.equal(s.doc.meta.references, '@misc{solnit2000,\n  title = {Wanderlust},\n  author = {Solnit, Rebecca},\n  year = {2000}\n}');
  assert.equal(Cards.read(s.doc).sources[0].key, 'solnit2000', 'the key is kept on the source');
  var entry = References.of(s.doc).entry('solnit2000');
  assert.deepEqual([entry.label, entry.year, entry.fields.title], ['Solnit', '2000', 'Wanderlust']);
  assert.equal(Cards.quote(s.doc, 'nope'), null);
});

test('a second card from the source cites the same entry; a card with no page cites without one', function () {
  var s = seeded();
  Cards.add(s.doc, { excerpt: 'A city walked through\n\n  is a city read.', sourceId: 'src1' }, 300, s.id);
  Cards.quote(s.doc, 'sc2');
  var before = s.doc.meta.references;
  var second = Cards.quote(s.doc, 'sc5');
  assert.deepEqual([second.quote, second.citation], ['A city walked through is a city read.', '[@solnit2000]']);
  assert.equal(s.doc.meta.references, before, 'one entry');
  var other = Cards.quote(s.doc, 'sc4');
  assert.equal(other.citation, '[@oppezzo2014]');
  assert.equal(References.of(s.doc).entries.length, 2);
  assert.match(s.doc.meta.references, /\n\n@misc\{oppezzo2014,/);
});

test('a source the writer already has a reference for is matched, by its key or by its title and year', function () {
  var s = seeded();
  s.doc.meta.references = '@book{solnit:wander,\n  title = {{Wanderlust}},\n  author = {Rebecca Solnit},\n  date = {2000-03}\n}';
  var made = Cards.quote(s.doc, 'sc2');
  assert.equal(made.citation, '[@solnit:wander, p. 14]');
  assert.equal(made.made, false);
  assert.equal(References.of(s.doc).entries.length, 1, 'no second entry');
  assert.equal(Cards.read(s.doc).sources[0].key, 'solnit:wander');

  // The kept key wins while the draft has it, even when the title has since been changed.
  Cards.read(s.doc).sources[0].title = 'Wanderlust: A History of Walking';
  assert.equal(Cards.quote(s.doc, 'sc2').key, 'solnit:wander');
  // The entry gone (the writer cleared References…): it is made again under the kept key.
  s.doc.meta.references = '';
  assert.equal(Cards.quote(s.doc, 'sc2').key, 'solnit:wander');
  assert.match(s.doc.meta.references, /^@misc\{solnit:wander,\n {2}title = \{Wanderlust: A History of Walking\}/);
});

test('a key is made from the first author and the year, or the title, and never one already used', function () {
  var doc = draft();
  var id = ids();
  doc.meta.references = '@misc{nabokov1955, title = {Other}}\n\n@misc{nabokov1955b, title = {Another}}';
  [
    { title: 'Lolita', author: 'Nabokov, Vladimir', year: '1955' },
    { title: 'The Über Walk', author: '', year: 'c. 1920', url: 'https://example.com/~a--b' },
    { title: 'Éloge de la marche', author: 'Le Breton, David', year: '' },
    { title: '', author: '', year: '', url: 'https://example.com/page' },
    { title: 'Braces {and} back\\slashes', author: '', year: '' }
  ].forEach(function (source, i) { Cards.add(doc, { excerpt: 'Excerpt ' + i, source: source }, i, id); });
  var keys = Cards.read(doc).cards.map(function (card) { return Cards.quote(doc, card.id).key; });
  assert.deepEqual(keys, ['nabokov1955c', 'uber1920', 'lebreton', 'source', 'braces']);
  var idx = References.of(doc);
  assert.equal(idx.unread.length, 0);
  assert.equal(idx.entry('uber1920').fields.url, 'https://example.com/%7Ea-%2Db');
  assert.equal(idx.entry('braces').fields.title, 'Braces and backslashes');
});

test('a card whose source is gone or has no name is quoted without a citation', function () {
  var doc = draft();
  var id = ids();
  Cards.add(doc, { excerpt: 'Said by *someone* [once].', source: {} }, 1, id);
  doc.meta.sourceCards.cards.push({ id: 'stray', sourceId: 'gone', excerpt: 'Lost.' });
  var made = Cards.quote(doc, 'sc2');
  assert.deepEqual([made.quote, made.citation, made.key, made.made], ['Said by \\*someone\\* \\[once\\].', '', '', false]);
  assert.equal(Cards.quote(doc, 'stray').citation, '');
  assert.equal('references' in doc.meta, false);
});

test('Undo takes back the reference this card made, unless the references have changed since', function () {
  var s = seeded();
  s.doc.meta.references = '@misc{a, title = {A}}';
  var made = Cards.quote(s.doc, 'sc2');
  Cards.unquote(s.doc, made);
  assert.equal(s.doc.meta.references, '@misc{a, title = {A}}');
  made = Cards.quote(s.doc, 'sc2');
  s.doc.meta.references += '\n\n@misc{b, title = {B}}';
  Cards.unquote(s.doc, made);
  assert.match(s.doc.meta.references, /solnit2000[\s\S]*@misc\{b,/, 'changed since: left as it is');
  var again = Cards.quote(s.doc, 'sc2');
  assert.equal(again.made, false);
  Cards.unquote(s.doc, again);
  assert.match(s.doc.meta.references, /solnit2000/, 'an entry this add did not make stays');
});

test('a card is in the essay while a quotation there holds its opening words', function () {
  var s = seeded();
  Cards.add(s.doc, { excerpt: 'Said by *someone* [once], and then at much greater length than the opening words that are looked for.', sourceId: 'src1' }, 300, s.id);
  var quotes = ['\u201cwalking  keeps the body busy.\u201d', Cards.quote(s.doc, 'sc5').quote + ' With more.'];
  assert.deepEqual(Cards.inEssay(s.doc, quotes), { sc2: true, sc5: true });
  assert.deepEqual(Cards.inEssay(s.doc, ['Walking keeps the body']), {}, 'a quotation cut short is not the card');
  assert.deepEqual(Cards.inEssay(s.doc, []), {});
});

test('the quotation goes after the block the caret was in: after its whole list, or at the draft\'s end', function () {
  var blocks = [{ id: 'h', type: 'h2' }, { id: 'a', type: 'ul' }, { id: 'b', type: 'ol', indent: 1 }, { id: 'c', type: 'ul' }, { id: 'p', type: 'p' }, { id: 't', type: 'table' }];
  assert.deepEqual(['h', 'a', 'b', 'c', 'p', 't', 'gone', null].map(function (id) { return Cards.placeAfter(blocks, id); }), [1, 4, 4, 4, 5, 6, 6, 6]);
  assert.equal(Cards.placeAfter([], 'x'), 0);
});

test('the page\'s Undo is for the words: a draft put back keeps the cards it has now', function () {
  var s = seeded();
  var before = JSON.parse(JSON.stringify(s.doc));
  Cards.add(s.doc, { excerpt: 'Made since.', sourceId: 'src1' }, 300, s.id);
  assert.equal(Cards.count(Drafts.keptThroughUndo(before, s.doc)), 3);
  assert.equal('sourceCards' in Drafts.keptThroughUndo(JSON.parse(JSON.stringify(s.doc)), draft()).meta, false, 'and has none when they have all been removed since');
});

/* Sources from Readwise (slice C3b) -------------------------------------------------------------- */

function imported(readwise, title, author) {
  return { excerpt: 'A passage.', source: { title: title, author: author, year: '', url: '', readwise: readwise }, from: { kind: 'readwise', id: 'h' + Math.random(), url: '' } };
}

test('an imported card finds its source by Readwise\'s id first, whatever the writer has since called it', function () {
  var doc = draft();
  var id = ids();
  var first = Cards.add(doc, imported('101', 'Wanderlust: A History of Walking', 'Rebecca Solnit'), 1, id);
  var source = Cards.read(doc).sources[0];
  assert.deepEqual([source.readwise, source.year], ['101', '']);
  source.title = 'Wanderlust';
  source.year = '2000';
  var second = Cards.add(doc, imported('101', 'Wanderlust: A History of Walking', 'Rebecca Solnit'), 2, id);
  assert.equal(second.sourceId, first.sourceId);
  assert.equal(Cards.read(doc).sources.length, 1);
  assert.equal(Cards.read(doc).sources[0].title, 'Wanderlust', 'the writer\'s details are kept');
});

test('else by title and author: a source made by hand is the same work, and remembers Readwise\'s id from then on', function () {
  var doc = draft();
  var id = ids();
  var byHand = Cards.add(doc, { excerpt: 'By hand.', source: { title: 'Wanderlust: a history of walking', author: 'Solnit, Rebecca', year: '2000', url: '' } }, 1, id);
  var card = Cards.add(doc, imported('101', 'Wanderlust: A History of Walking', 'Rebecca Solnit'), 2, id);
  assert.equal(card.sourceId, byHand.sourceId);
  assert.deepEqual(Cards.read(doc).sources.map(function (s) { return [s.year, s.readwise]; }), [['2000', '101']]);
});

test('another Readwise source, another author or no title is another source', function () {
  var doc = draft();
  var id = ids();
  Cards.add(doc, imported('101', 'Walking', 'Rebecca Solnit'), 1, id);
  Cards.add(doc, imported('202', 'Walking', 'Rebecca Solnit'), 2, id);
  Cards.add(doc, imported('303', 'Walking', 'Henry Thoreau'), 3, id);
  Cards.add(doc, imported('404', '', ''), 4, id);
  Cards.add(doc, imported('505', '', ''), 5, id);
  assert.deepEqual(Cards.read(doc).sources.map(function (s) { return s.readwise; }), ['101', '202', '303', '404', '505']);
});

test('a card made by hand still asks for the same title, author and year, and gives a source no Readwise id', function () {
  var doc = draft();
  var id = ids();
  Cards.add(doc, imported('101', 'Wanderlust', 'Rebecca Solnit'), 1, id);
  Cards.add(doc, { excerpt: 'By hand.', source: { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' } }, 2, id);
  var sources = Cards.read(doc).sources;
  assert.equal(sources.length, 2);
  assert.equal('readwise' in sources[1], false);
});

/* Editing a source's details (slice C1b) ---------------------------------------------------- */

function fromReadwise() {
  var doc = draft();
  var id = ids();
  Cards.add(doc, { excerpt: 'Walking keeps the body busy.', source: { title: 'Wanderlust', author: 'Solnit, Rebecca', readwise: '101' }, page: 'p. 5', from: { kind: 'readwise', id: 7, url: 'https://readwise.io/open/7' } }, 100, id);
  Cards.add(doc, { excerpt: 'A second passage.', sourceId: 'src1' }, 200, id);
  return doc;
}

test('a source\'s details are edited in place: every card of it follows, and its Readwise id and key stay', function () {
  var doc = fromReadwise();
  Cards.quote(doc, 'sc2');
  var done = Cards.updateSource(doc, 'src1', { title: ' Wanderlust: A History of Walking ', author: 'Solnit, Rebecca', year: '2000', url: 'https://example.org/w', readwise: '999', key: 'other', id: 'x' });
  assert.equal(done.changed, true);
  assert.deepEqual(doc.meta.sourceCards.sources, [{ id: 'src1', title: 'Wanderlust: A History of Walking', author: 'Solnit, Rebecca', year: '2000', url: 'https://example.org/w', readwise: '101', key: 'solnit' }]);
  assert.equal(done.source, doc.meta.sourceCards.sources[0]);
  assert.equal(Cards.groups(doc)[0].cards.length, 2);
  assert.equal(Cards.groups(doc)[0].heading, 'Solnit, Wanderlust: A History of Walking');
});

test('the reference the app made from a source is rewritten with it, in its place, under the same key', function () {
  var doc = fromReadwise();
  doc.meta.references = '@book{first,\n  title = {First}\n}';
  assert.equal(Cards.quote(doc, 'sc2').citation, '[@solnit, p. 5]');
  doc.meta.references += '\n\n@book{last,\n  title = {Last $& $1}\n}';
  var done = Cards.updateSource(doc, 'src1', { title: 'Wanderlust $&', author: 'Solnit, Rebecca', year: '2000' });
  assert.equal(done.reference, 'rewritten');
  assert.equal(doc.meta.references, '@book{first,\n  title = {First}\n}\n\n@misc{solnit,\n  title = {Wanderlust $&},\n  author = {Solnit, Rebecca},\n  year = {2000}\n}\n\n@book{last,\n  title = {Last $& $1}\n}');
  assert.equal(Cards.updateSource(doc, 'src1', { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2001' }).reference, 'rewritten', 'and again: it is still what the app wrote');
  assert.match(doc.meta.references, /year = \{2001\}/);
});

test('a reference the writer has changed, or their own, keeps its details, and the edit says so', function () {
  var doc = fromReadwise();
  Cards.quote(doc, 'sc2');
  doc.meta.references = doc.meta.references.replace('@misc', '@book');
  var done = Cards.updateSource(doc, 'src1', { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000' });
  assert.equal(done.reference, 'kept');
  assert.equal(doc.meta.references, '@book{solnit,\n  title = {Wanderlust},\n  author = {Solnit, Rebecca}\n}');
  assert.equal(doc.meta.sourceCards.sources[0].year, '2000', 'the source itself is edited');

  var own = fromReadwise();
  own.meta.references = '@book{walk,\n  title = {Wanderlust}\n}';
  assert.equal(Cards.quote(own, 'sc2').key, 'walk');
  assert.equal(Cards.updateSource(own, 'src1', { title: 'Wanderlust', year: '2000' }).reference, 'kept');
});

test('with no reference there is none to rewrite; the same details change nothing; an unknown source is null', function () {
  var doc = fromReadwise();
  assert.equal(Cards.updateSource(doc, 'src1', { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000' }).reference, 'none');
  assert.equal('references' in doc.meta, false);
  assert.deepEqual(Cards.updateSource(doc, 'src1', { title: 'Wanderlust', author: 'Solnit, Rebecca ', year: '2000' }), { source: doc.meta.sourceCards.sources[0], changed: false, reference: 'none' });
  assert.equal(Cards.updateSource(doc, 'nope', { title: 'x' }), null);

  Cards.quote(doc, 'sc2');
  delete doc.meta.references; // the writer took the entry out
  assert.equal(Cards.updateSource(doc, 'src1', { title: 'Wanderlust', year: '1999' }).reference, 'none');
  Cards.quote(doc, 'sc2');
  assert.equal(Cards.updateSource(doc, 'src1', {}).reference, 'kept', 'a source with no details left writes no empty entry');
  assert.match(doc.meta.references, /year = \{1999\}/);
});

test('an organisation is written in braces, as BibTeX has it: it is not read as a person', function () {
  var doc = draft();
  Cards.add(doc, { excerpt: 'Mile by mile.', source: { title: 'Notes', author: '{The Towpath Review}', year: '2019' } }, 1, ids());
  assert.equal(Cards.groups(doc)[0].heading, 'The Towpath Review, Notes');
  var made = Cards.quote(doc, 'sc2');
  assert.equal(made.key, 'thetowpathreview2019');
  assert.match(doc.meta.references, /author = \{\{The Towpath Review\}\}/);
});

/* A backup's <name>.sources.json read back (slice C1b) ---------------------------------------- */

function backedUp() {
  var doc = fromReadwise();
  Cards.quote(doc, 'sc2');
  doc.meta.sourceCards.cards[1].note = 'For the ending';
  return JSON.stringify(doc.meta.sourceCards, null, 2);
}

test('a backup\'s cards come back into a draft as they were stored: Readwise\'s ids, the key, the note, the time', function () {
  var doc = draft();
  var backup = Cards.fromBackup(backedUp());
  assert.equal(Cards.restoreFrom(doc, backup, 999, ids()), 2);
  assert.deepEqual(doc.meta.sourceCards, {
    sources: [{ id: 'src1', title: 'Wanderlust', author: 'Solnit, Rebecca', year: '', url: '', readwise: '101', key: 'solnit' }],
    cards: [
      { id: 'sc2', sourceId: 'src1', excerpt: 'Walking keeps the body busy.', page: 'p. 5', note: '', createdAt: 100, from: { kind: 'readwise', id: '7', url: 'https://readwise.io/open/7' } },
      { id: 'sc3', sourceId: 'src1', excerpt: 'A second passage.', page: '', note: 'For the ending', createdAt: 200 }
    ]
  });
  assert.equal(Cards.restoreFrom(doc, backup, 999, ids()), 0, 'read a second time, nothing is added twice');
  assert.equal(Cards.count(doc), 2);
});

test('cards read back join the sources the draft has, and get ids of its own', function () {
  var s = seeded();
  var file = JSON.stringify({ sources: [{ id: 'src1', title: 'wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '', key: 'bad key!' }, { id: 'x', title: 'Other' }], cards: [
    { id: 'sc2', sourceId: 'src1', excerpt: 'A city walked through.', createdAt: 'soon', extra: 'dropped' },
    { id: 'sc9', sourceId: 'x', excerpt: 'From another book.', page: 'p. 2' },
    { id: 'sc10', sourceId: 'gone', excerpt: 'Said by nobody known.' },
    { id: 'sc11', sourceId: 'x', excerpt: ' Walking keeps the body busy. ' }
  ] });
  assert.equal(Cards.restoreFrom(s.doc, Cards.fromBackup(file), 999, s.id), 3, 'a passage already a card is left');
  var held = Cards.read(s.doc);
  assert.deepEqual(held.cards.map(function (c) { return [c.id, c.sourceId, c.createdAt]; }).slice(2), [['sc5', 'src1', 999], ['sc7', 'src6', 999], ['sc9', 'src8', 999]]);
  assert.equal('extra' in held.cards[2], false);
  assert.equal('key' in held.sources[0], false, 'a key that is not one is not kept');
  assert.deepEqual(held.sources[3], { id: 'src8', title: '', author: '', year: '', url: '' });
});

test('a file that is not what the app writes is refused whole', function () {
  var card = { id: 'c', sourceId: 's', excerpt: 'Words.' };
  var source = { id: 's', title: 'T' };
  function file(sources, cards) { return JSON.stringify({ sources: sources, cards: cards }); }
  assert.ok(Cards.fromBackup(file([source], [card])));
  [
    undefined, '', 'not json', '[]', '{}', '{"sources":[],"cards":{}}', '{"sources":{},"cards":[]}',
    file([source], []),
    file([source], [{ id: 'c', sourceId: 's', excerpt: '' }]),
    file([source], [{ id: 'c', sourceId: 5, excerpt: 'Words.' }]),
    file([source], [Object.assign({ note: {} }, card)]),
    file([source], [Object.assign({ from: 'readwise' }, card)]),
    file([{ id: 's', title: ['T'] }], [card]),
    file([{ title: 'T' }], [card]),
    file([Object.assign({ readwise: 101 }, source)], [card]),
    file([source], Array(2001).fill(card)),
    file(Array(2001).fill(source), [card]),
    file([source], [card]) + ' '.repeat(2000000)
  ].forEach(function (text, n) {
    assert.equal(Cards.fromBackup(text), null, 'file ' + n);
  });
  var long = Cards.fromBackup(file([{ id: 's', title: 'T'.repeat(400) }], [{ id: 'c', sourceId: 's', excerpt: 'W'.repeat(6000), note: 'n'.repeat(1200) }]));
  var doc = draft();
  Cards.restoreFrom(doc, long, 1, ids());
  assert.deepEqual([doc.meta.sourceCards.cards[0].excerpt.length, doc.meta.sourceCards.cards[0].note.length, doc.meta.sourceCards.sources[0].title.length], [5000, 1000, 300], 'and what it holds is held to the cards\' lengths');
});

// Stream #259 slice K4, fq-19 B: the page's Undo puts a source's details back too.
test('a draft with the details some of its sources had before: the cards and every other source as now', function () {
  var older = fromReadwise();
  var now = JSON.parse(JSON.stringify(older));
  Cards.updateSource(now, 'src1', { title: 'Wanderlust: A History of Walking', author: 'Solnit, R.', year: '2000', url: 'https://example.org/w' });
  now.meta.sourceCards.sources[0].key = 'solnit2000';
  Cards.add(now, { excerpt: 'Made since.', source: { title: 'Another', year: '2019' } }, 300, function () { return 'later' + (now.meta.sourceCards.cards.length + now.meta.sourceCards.sources.length); });
  var kept = JSON.stringify(now);
  var back = Cards.withDetailsOf(now, older, ['src1']);
  assert.equal(JSON.stringify(now), kept, 'the draft given is not changed');
  assert.deepEqual(back.meta.sourceCards.sources[0], { id: 'src1', title: 'Wanderlust', author: 'Solnit, Rebecca', year: '', url: '', readwise: '101', key: 'solnit2000' },
    'title, author, year and address as they were; its id, Readwise\'s id and its key as now');
  var bare = Cards.withDetailsOf(now, { meta: { sourceCards: { sources: [{ id: 'src1', title: 'Old' }], cards: [] } } }, ['src1']).meta.sourceCards.sources[0];
  assert.deepEqual(Object.keys(bare).sort(), ['id', 'key', 'readwise', 'title'], 'a detail it had not then is no member');
  assert.deepEqual(back.meta.sourceCards.sources.slice(1), now.meta.sourceCards.sources.slice(1));
  assert.deepEqual(back.meta.sourceCards.cards, now.meta.sourceCards.cards, 'a card made since stays');
  assert.equal(back.title, now.title);

  assert.equal(Cards.withDetailsOf(now, older, []), now, 'no source named: the draft as given');
  assert.equal(Cards.withDetailsOf(now, older, ['nope']), now, 'a source neither has');
  assert.equal(Cards.withDetailsOf(now, { meta: {} }, ['src1']), now, 'a source the older draft had not');
  var gone = JSON.parse(kept);
  delete gone.meta.sourceCards;
  assert.equal(Cards.withDetailsOf(gone, older, ['src1']), gone, 'a source removed since stays removed');
});

test('a source\'s details as one string: the same for the same four, whatever else the source holds; empty for none', function () {
  var doc = fromReadwise();
  var key = Cards.detailsKey(doc, 'src1');
  assert.equal(key, JSON.stringify(['Wanderlust', 'Solnit, Rebecca', '', '']));
  doc.meta.sourceCards.sources[0].key = 'solnit';
  assert.equal(Cards.detailsKey(doc, 'src1'), key);
  doc.meta.sourceCards.sources[0].year = '2000';
  assert.notEqual(Cards.detailsKey(doc, 'src1'), key);
  assert.equal(Cards.detailsKey(doc, 'nope'), '');
});
