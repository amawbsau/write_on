'use strict';

// The starter, slice K6 of Keep writing (issue #26): only when asked, three cards dealt from the
// built-in list, the author's unfinished drafts, the time of year and a question for the author.
// Rules (no AI) turn an answer into a starter of a fitting kind. Kept starters live in a short
// book on the device. Pure: `today` and `random` are passed in.
var test = require('node:test');
var assert = require('node:assert/strict');
var Starter = require('../src/starter.js');

var DEC = new Date(2026, 11, 13, 9, 0);
var JUL = new Date(2026, 6, 2, 9, 0);

/** A `random` that returns `values` in turn, then the last one for ever. */
function sequence(values) {
  var i = 0;
  return function () {
    var v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
}

function ids(cards) {
  return cards.map(function (c) { return c.id; });
}

test('the built-in list covers the four kinds, with no fiction, and every card is whole', function () {
  assert.deepEqual(Starter.KINDS, ['work', 'thinking', 'personal', 'warm-up']);
  Starter.KINDS.forEach(function (kind) {
    var n = Starter.BUILT_IN.filter(function (c) { return c.kind === kind; }).length;
    assert.ok(n >= 4, kind + ' has at least four cards');
  });
  var seen = {};
  Starter.BUILT_IN.concat(Starter.QUESTIONS).forEach(function (c) {
    assert.ok(!seen[c.id], 'ids are unique: ' + c.id);
    seen[c.id] = true;
    ['topic', 'why'].forEach(function (k) { assert.ok(c[k], c.id + ' has ' + k); });
    assert.doesNotMatch(JSON.stringify(c), /\bstory about a character|once upon|fiction/i);
  });
  Starter.BUILT_IN.forEach(function (c) {
    ['title', 'angle', 'first', 'shape'].forEach(function (k) { assert.ok(c[k], c.id + ' has ' + k); });
  });
});

test('every question names the rule that turns its answer into a starter, and gives an example', function () {
  Starter.QUESTIONS.forEach(function (q) {
    assert.ok(Starter.RULES[q.rule], q.id + ' has a known rule');
    assert.ok(q.example, q.id + ' has an example');
    assert.equal(q.source, 'question');
  });
  var topics = Starter.QUESTIONS.map(function (q) { return q.topic; });
  assert.ok(topics.indexOf('What did someone ask you this week?') !== -1);
  assert.ok(topics.indexOf('What did you disagree with recently?') !== -1);
  assert.ok(topics.indexOf('What do you know now that you wish a client had known a year ago?') !== -1);
});

test('a question becomes a post, a disagreement a thinking piece, a lesson a checklist or case study', function () {
  var asked = Starter.QUESTIONS.filter(function (q) { return q.rule === 'asked'; })[0];
  var post = Starter.fromAnswer(asked, '  “Will we need radiators upstairs?” ');
  assert.equal(post.kind, 'work');
  assert.equal(post.becomes, 'a post');
  assert.equal(post.title, '“Will we need radiators upstairs?” The short answer, and why');
  assert.equal(post.answer, '“Will we need radiators upstairs?”');
  assert.equal(post.question, asked.topic);
  assert.equal(post.source, 'answer');
  assert.ok(post.first && post.shape && post.angle);

  var bare = Starter.fromAnswer(asked, 'will we need radiators upstairs');
  assert.equal(bare.title, '“Will we need radiators upstairs?” The short answer, and why', 'quoted, capitalised and asked');

  var disagreed = Starter.QUESTIONS.filter(function (q) { return q.rule === 'disagreed'; })[0];
  var piece = Starter.fromAnswer(disagreed, 'That Passivhaus is only for new builds.');
  assert.equal(piece.kind, 'thinking');
  assert.equal(piece.becomes, 'a thinking piece');
  assert.equal(piece.title, 'Why I don’t agree that Passivhaus is only for new builds');

  var learnt = Starter.QUESTIONS.filter(function (q) { return q.rule === 'learnt'; })[0];
  var lesson = Starter.fromAnswer(learnt, 'decide the ventilation route before the stairs');
  assert.equal(lesson.becomes, 'a checklist or case study');
  assert.equal(lesson.title, 'Decide the ventilation route before the stairs: the lesson, and the story behind it');
});

test('every rule makes a whole starter; a blank answer makes none', function () {
  Starter.QUESTIONS.forEach(function (q) {
    var s = Starter.fromAnswer(q, 'the light in the kitchen at seven');
    ['id', 'title', 'topic', 'angle', 'first', 'shape', 'becomes', 'tag'].forEach(function (k) {
      assert.ok(s[k], q.id + ' gives ' + k);
    });
    assert.ok(Starter.KINDS.indexOf(s.kind) !== -1);
    assert.equal(Starter.fromAnswer(q, '   '), null);
    assert.equal(Starter.fromAnswer(q, null), null);
  });
  assert.equal(Starter.fromAnswer({ rule: 'nonsense' }, 'x'), null, 'an unknown rule makes nothing');
});

test('a long answer is cut at a word for the title', function () {
  var learnt = Starter.QUESTIONS.filter(function (q) { return q.rule === 'learnt'; })[0];
  var long = 'word '.repeat(60).trim();
  var s = Starter.fromAnswer(learnt, long);
  assert.ok(s.title.length < 160, 'title stays short');
  assert.match(s.title, /word…: the lesson/);
  assert.equal(s.answer, long, 'the answer itself is whole');
});

test('the time of year gives a card for every month, and the year end has its own', function () {
  for (var m = 0; m < 12; m += 1) {
    var cards = Starter.seasonal(new Date(2026, m, 5));
    assert.ok(cards.length >= 1, 'month ' + m);
    cards.forEach(function (c) {
      assert.equal(c.source, 'season');
      assert.match(c.tag, /^Time of year · /);
    });
  }
  var early = ids(Starter.seasonal(new Date(2026, 11, 5)));
  var late = ids(Starter.seasonal(new Date(2026, 11, 20)));
  assert.ok(late.length > early.length, 'late December adds the year-end card');
});

test('unfinished drafts are the other drafts with words, latest first, at most three', function () {
  var drafts = [
    { id: 'a', title: 'Open one', words: 50, updatedAt: new Date(2026, 11, 12).getTime() },
    { id: 'b', title: 'Cold back bedrooms', words: 340, updatedAt: new Date(2026, 10, 3).getTime() },
    { id: 'c', title: 'Empty', words: 0, updatedAt: new Date(2026, 11, 1).getTime() },
    { id: 'd', title: 'Older', words: 12, updatedAt: new Date(2026, 8, 1).getTime() },
    { id: 'e', title: 'Newest', words: 900, updatedAt: new Date(2026, 11, 11).getTime() },
    { id: 'f', title: '', words: 1, updatedAt: new Date(2026, 0, 1).getTime() }
  ];
  var cards = Starter.unfinished(drafts, 'a');
  assert.deepEqual(ids(cards), ['y-e', 'y-b', 'y-d']);
  assert.equal(cards[1].topic, 'Finish “Cold back bedrooms”: 340 words, last written 3 November.');
  assert.equal(cards[1].draftId, 'b');
  assert.equal(cards[1].source, 'yours');
  assert.equal(cards[1].tag, 'Your writing · unfinished');
  assert.equal(Starter.unfinished([{ id: 'x', title: 'One', words: 1, updatedAt: 0 }], 'y')[0].topic,
    'Finish “One”: 1 word, last written 1 January.');
  assert.equal(Starter.unfinished([{ id: 'x', title: '  ', words: 5 }], 'y')[0].topic, 'Finish “Untitled”: 5 words.');
  assert.deepEqual(Starter.unfinished(null, 'a'), []);
});

test('a deal is three cards of different kinds, the question last', function () {
  var hand = Starter.deal({ today: DEC, drafts: [], random: sequence([0.1, 0.9, 0.9, 0.3, 0.6, 0.2]) });
  assert.equal(hand.length, 3);
  assert.equal(hand[2].source, 'question', 'a low first draw puts a question in');
  var kinds = hand.map(function (c) { return c.kind; });
  assert.equal(new Set(kinds).size, 3, 'no two cards of a kind: ' + kinds);
});

test('a high first draw leaves the question out; the deal still has three', function () {
  var hand = Starter.deal({ today: JUL, drafts: [], random: sequence([0.99, 0.5]) });
  assert.equal(hand.length, 3);
  assert.ok(hand.every(function (c) { return c.source !== 'question'; }));
});

test('a deal mixes sources: an unfinished draft and the time of year come in on low draws', function () {
  var drafts = [{ id: 'b', title: 'Cold back bedrooms', words: 340, updatedAt: 0 }];
  var hand = Starter.deal({ today: DEC, drafts: drafts, activeId: 'z', random: sequence([0.5, 0.1, 0.1, 0.0]) });
  var sources = hand.map(function (c) { return c.source; });
  assert.deepEqual(sources, ['yours', 'season', 'question']);
});

test('dealing again avoids the cards just shown while others are left', function () {
  var first = Starter.deal({ today: DEC, drafts: [], random: sequence([0.1, 0.9, 0.9, 0.0]) });
  var again = Starter.deal({ today: DEC, drafts: [], random: sequence([0.1, 0.9, 0.9, 0.0]), previous: ids(first) });
  ids(again).forEach(function (id) {
    assert.equal(ids(first).indexOf(id), -1, id + ' is not dealt twice running');
  });
});

test('the time of year and the author’s drafts are not dealt again straight after being shown', function () {
  var drafts = [{ id: 'b', title: 'Cold back bedrooms', words: 340, updatedAt: 0 }];
  var shown = ['y-b', 's-jul'];
  var hand = Starter.deal({ today: JUL, drafts: drafts, activeId: 'z', random: sequence([0.99, 0.0]), previous: shown });
  hand.forEach(function (c) { assert.equal(shown.indexOf(c.id), -1, c.id); });
  assert.equal(hand.length, 3);
});

test('with every card just shown, a deal still deals', function () {
  var everything = ids(Starter.BUILT_IN).concat(ids(Starter.QUESTIONS));
  var hand = Starter.deal({ today: JUL, drafts: [], random: sequence([0.1, 0.9, 0.9, 0.5]), previous: everything });
  assert.equal(hand.length, 3);
});

test('a blank draft is one with nothing but its first heading', function () {
  assert.equal(Starter.isBlank([{ type: 'h1', text: 'Untitled Draft' }, { type: 'p', text: '  ' }]), true);
  assert.equal(Starter.isBlank([]), true);
  assert.equal(Starter.isBlank([{ type: 'p', text: '' }]), true);
  assert.equal(Starter.isBlank([{ type: 'h1', text: 'T' }, { type: 'p', text: 'Words.' }]), false);
  assert.equal(Starter.isBlank([{ type: 'p', text: 'Words.' }]), false);
  assert.equal(Starter.isBlank([{ type: 'h1', text: 'T' }, { type: 'h2', text: 'Part' }]), false);
});

test('kept starters: a short book, newest first, each once, with the answer only when there is one', function () {
  var book = Starter.parse(null);
  assert.deepEqual(book, { kept: [] });
  var card = Starter.BUILT_IN[0];
  var one = Starter.keep(book, card, DEC);
  assert.equal(one.kept.length, 1);
  assert.equal(one.kept[0].id, card.id);
  assert.equal(one.kept[0].keptOn, '2026-12-13');
  assert.equal(one.kept[0].answer, undefined, 'no answer, none kept');
  assert.equal(Starter.keep(one, card, DEC), one, 'keeping it twice changes nothing');

  var asked = Starter.QUESTIONS.filter(function (q) { return q.rule === 'asked'; })[0];
  var two = Starter.keep(one, Starter.fromAnswer(asked, 'Is it worth it?'), DEC);
  assert.equal(two.kept[0].answer, 'Is it worth it?');
  assert.equal(two.kept[0].question, asked.topic);
  assert.equal(two.kept[1].id, card.id, 'newest first');

  var back = Starter.parse(Starter.serialize(two));
  assert.deepEqual(back, two, 'survives a reload');
  assert.deepEqual(Starter.remove(back, card.id).kept.map(function (k) { return k.id; }), [two.kept[0].id]);
  assert.equal(Starter.remove(back, 'nope'), back, 'removing nothing is the same book');
});

test('the book keeps at most its limit, dropping the oldest', function () {
  var book = Starter.parse(null);
  Starter.BUILT_IN.slice(0, Starter.LIMIT + 2).forEach(function (c) { book = Starter.keep(book, c, DEC); });
  assert.equal(book.kept.length, Math.min(Starter.LIMIT, Starter.BUILT_IN.length));
  assert.equal(book.kept[0].id, Starter.BUILT_IN[Math.min(Starter.LIMIT + 1, Starter.BUILT_IN.length - 1)].id);
});

test('a stored book keeps only well-formed starters; anything unreadable is empty', function () {
  assert.deepEqual(Starter.parse('not json'), { kept: [] });
  assert.deepEqual(Starter.parse('[1,2]'), { kept: [] });
  assert.deepEqual(Starter.parse('{"kept":"x"}'), { kept: [] });
  var raw = JSON.stringify({ kept: [
    { id: 'k1', title: 'A', topic: 'A topic', angle: 'a', first: 'f', shape: 's', kind: 'work', tag: 't', keptOn: '2026-12-01', answer: 'yes', question: 'Q?', extra: 'dropped' },
    { id: '', title: 'no id' },
    { id: 'k2', title: 7 },
    null,
    { id: 'k3', title: 'B', topic: 'B topic', kind: 'odd', draftId: 'd1' }
  ] });
  var book = Starter.parse(raw);
  assert.deepEqual(book.kept.map(function (k) { return k.id; }), ['k1', 'k3']);
  assert.equal(book.kept[0].extra, undefined);
  assert.equal(book.kept[0].answer, 'yes');
  assert.equal(book.kept[1].kind, 'work', 'an unknown kind reads as work');
  assert.equal(book.kept[1].draftId, 'd1');
  assert.equal(book.kept[1].angle, '');
});

test('a kept starter is found by id', function () {
  var book = Starter.keep(Starter.parse(null), Starter.BUILT_IN[1], DEC);
  assert.equal(Starter.find(book, Starter.BUILT_IN[1].id).title, Starter.BUILT_IN[1].title);
  assert.equal(Starter.find(book, 'nope'), null);
});

// K6b: the starter's other sources. Passages the author set aside in Overflow come back as cards;
// with a key set, and only when asked, AI deals three more, in the same shape. The prompt and the
// reading of the reply are pure; the network stays at the edge (WriteOnCore.requestAiText).

var HARBOUR_SET_ASIDE = {
  id: 'h',
  title: 'Harbour',
  updatedAt: 200,
  overflow: [
    { id: 'ov1', text: 'The quay smelt of diesel and rope. Nobody waited for the boats that night.' },
    { id: 'ov2', text: 'Too short.' }
  ]
};

test('a passage set aside in Overflow comes back as a card from the author’s writing', function () {
  var cards = Starter.setAside([HARBOUR_SET_ASIDE]);
  assert.equal(cards.length, 1, 'a passage of a few words is left out');
  var c = cards[0];
  assert.equal(c.id, 'n-h-ov1');
  assert.equal(c.source, 'set-aside');
  assert.equal(c.tag, 'Your writing · set aside');
  assert.ok(Starter.KINDS.indexOf(c.kind) !== -1);
  assert.equal(c.title, 'The quay smelt of diesel and rope');
  assert.equal(c.first, 'The quay smelt of diesel and rope.');
  assert.match(c.topic, /“Harbour”/);
  assert.match(c.topic, /Nobody waited/);
  ['why', 'angle', 'shape'].forEach(function (f) { assert.ok(c[f], f); });
  assert.equal(c.draftId, undefined, 'Use this starts a new piece; it does not open the draft');
});

test('set-aside passages: latest drafts first, at most three, a long one cut at a word', function () {
  var long = 'word '.repeat(60).trim() + '.';
  var drafts = [
    { id: 'a', title: '', updatedAt: 1, overflow: [{ id: 'x', text: 'An old passage from an old draft here.' }] },
    { id: 'b', title: 'Newer', updatedAt: 9, overflow: [{ id: 'y', text: long }, { id: 'z', text: 'One more passage, set aside for later.' }, { id: 'w', text: 'And yet another passage set aside here.' }] },
    { id: 'c', title: 'None' }
  ];
  var cards = Starter.setAside(drafts);
  assert.deepEqual(ids(cards), ['n-b-y', 'n-b-z', 'n-b-w']);
  assert.ok(cards[0].title.length <= 81 && /…$/.test(cards[0].title), cards[0].title);
  assert.deepEqual(ids(Starter.setAside([drafts[0]])), ['n-a-x']);
  assert.match(Starter.setAside([drafts[0]])[0].topic, /“Untitled”/);
  assert.deepEqual(Starter.setAside(undefined), []);
});

test('a deal can bring a set-aside passage in on a low draw', function () {
  var hand = Starter.deal({ today: DEC, drafts: [HARBOUR_SET_ASIDE], activeId: 'h', random: sequence([0.99, 0.1, 0.0, 0.9, 0.0]) });
  assert.deepEqual(hand.map(function (c) { return c.source; }), ['set-aside', 'built-in', 'built-in']);
});

test('the AI prompt asks for three starters in the card’s shape, never fiction, and sends none of the author’s writing', function () {
  var hand = [
    Starter.BUILT_IN[0],
    Starter.setAside([HARBOUR_SET_ASIDE])[0],
    Starter.unfinished([{ id: 'b', title: 'Cold back bedrooms', words: 3 }], 'z')[0],
    Starter.QUESTIONS[0]
  ];
  var p = Starter.aiPrompt(hand, DEC);
  assert.match(p.system, /JSON array of 3/);
  assert.match(p.system, /never fiction/i);
  ['title', 'topic', 'why', 'angle', 'first', 'shape', 'kind'].forEach(function (f) { assert.ok(p.system.indexOf(f) !== -1, f); });
  Starter.KINDS.forEach(function (k) { assert.ok(p.system.indexOf(k) !== -1, k); });
  assert.match(p.user, /December/);
  assert.ok(p.user.indexOf(Starter.BUILT_IN[0].title) !== -1, 'the built-in card is named, so AI suggests something else');
  assert.ok(p.user.indexOf(Starter.QUESTIONS[0].topic) !== -1);
  ['Harbour', 'quay', 'Cold back bedrooms'].forEach(function (mine) {
    assert.equal((p.system + p.user).indexOf(mine), -1, mine + ' is the author’s and is not sent');
  });
  assert.doesNotMatch(Starter.aiPrompt([], JUL).user, /already/i);
});

test('the AI reply becomes up to three cards in the same shape; anything else is left out', function () {
  var reply = 'Here you go:\n```json\n' + JSON.stringify([
    { title: 'The site visit', topic: 'What a site visit shows that drawings don’t.', why: 'A scene sells.', angle: 'One visit.', first: 'We walked in and saw it.', shape: 'Arrive → see → learn', kind: 'work' },
    { title: 'A short story about a dragon', topic: 'A dragon.', kind: 'fiction' },
    { title: 'Odd kind', topic: 'A thing.', kind: 'essay', first: 42 },
    { title: '', topic: 'No title' },
    'not an object',
    { title: 'The site visit', topic: 'Again.', kind: 'work' },
    { title: 'Warm', topic: 'Five minutes on your commute.', kind: 'warm-up' },
    { title: 'Fourth', topic: 'One too many.', kind: 'personal' }
  ]) + '\n```';
  var cards = Starter.fromAi(reply);
  assert.deepEqual(cards.map(function (c) { return c.title; }), ['The site visit', 'Odd kind', 'Warm']);
  var c = cards[0];
  assert.equal(c.id, 'ai-the-site-visit');
  assert.equal(c.source, 'ai');
  assert.equal(c.tag, 'Asked of AI · work');
  assert.equal(c.first, 'We walked in and saw it.');
  assert.equal(cards[1].kind, 'work', 'an unknown kind is work');
  assert.equal(cards[1].first, '', 'a field that is not text is empty');
  assert.ok(cards[1].why, 'a missing why says where the card came from');
  assert.equal(cards[2].tag, 'Asked of AI · warm-up');
});

test('an AI reply that is not a list of cards gives none; long fields are cut', function () {
  assert.deepEqual(Starter.fromAi('Sorry, I cannot help.'), []);
  assert.deepEqual(Starter.fromAi('[not json'), []);
  assert.deepEqual(Starter.fromAi('{"title":"x"}'), []);
  assert.deepEqual(Starter.fromAi(null), []);
  var long = 'a '.repeat(300);
  var cut = Starter.fromAi(JSON.stringify([{ title: long, topic: long, kind: 'thinking' }]))[0];
  assert.ok(cut.title.length <= 81, 'title ' + cut.title.length);
  assert.ok(cut.topic.length <= 241, 'topic ' + cut.topic.length);
});

test('a deal has at most one card from the author’s writing: an unfinished draft before a passage set aside', function () {
  var other = { id: 'b', title: 'Cold back bedrooms', words: 340, updatedAt: 0 };
  var hand = Starter.deal({ today: DEC, drafts: [other, HARBOUR_SET_ASIDE], activeId: 'z', random: sequence([0.99, 0.1, 0.0, 0.1, 0.0]) });
  var sources = hand.map(function (c) { return c.source; });
  assert.deepEqual(sources.filter(function (s) { return s === 'yours' || s === 'set-aside'; }), ['yours']);
});

// K6c: the reader's own words, kept in Clear writing's customer words (CM10), dealt as cards from
// the author's writing. Rules turn a saved phrase into a starter: a customer's question into a
// post that answers it, anything else into a post that starts from their words. None is sent to AI.

var WORDS = ['Will it be cold upstairs?', 'we just want it to feel finished.', 'Can we keep the old floor', 'The radiators never warm up'];

test('a customer’s question becomes a post that answers it; other words a post that starts from them', function () {
  var cards = Starter.customerWords(WORDS);
  assert.deepEqual(ids(cards), ['c-will-it-be-cold-upstairs', 'c-we-just-want-it-to-feel-finished', 'c-can-we-keep-the-old-floor'], 'at most three, newest first');
  var asked = cards[0];
  assert.equal(asked.source, 'customer');
  assert.equal(asked.kind, 'work');
  assert.equal(asked.tag, 'Your writing · a customer’s question');
  assert.equal(asked.becomes, 'a post');
  assert.equal(asked.title, '“Will it be cold upstairs?” The short answer, and why');
  assert.match(asked.topic, /A customer asked: “Will it be cold upstairs\?”/);
  var said = cards[1];
  assert.equal(said.tag, 'Your writing · a customer’s words');
  assert.equal(said.becomes, 'a post');
  assert.equal(said.title, '“We just want it to feel finished”: what they mean, and what to do');
  assert.match(said.first, /^“We just want it to feel finished,” a client told me\./);
  assert.match(cards[2].tag, /question/, 'a question without its mark is still a question');
  assert.equal(cards[2].title, '“Can we keep the old floor?” The short answer, and why');
  cards.forEach(function (c) {
    ['title', 'topic', 'why', 'angle', 'first', 'shape'].forEach(function (f) { assert.ok(c[f], c.id + ' ' + f); });
    assert.equal(c.draftId, undefined, 'Use this starts a new piece');
    assert.equal(c.asks, undefined);
  });
});

test('customer words: blanks and repeats are left out, a long phrase is cut, anything else is none', function () {
  var long = 'word '.repeat(60).trim();
  var cards = Starter.customerWords(['  ', 'Is it warm?', 'is it warm?', long, 42]);
  assert.deepEqual(ids(cards).slice(0, 1), ['c-is-it-warm']);
  assert.equal(cards.length, 2);
  assert.ok(/…/.test(cards[1].title), cards[1].title);
  assert.ok(cards[1].title.length < 160, cards[1].title.length);
  assert.equal(Starter.customerWords(['暖かい？'])[0].id, 'c-0', 'a phrase with no letters to slug keeps an id');
  assert.deepEqual(Starter.customerWords(undefined), []);
  assert.deepEqual(Starter.customerWords('not a list'), []);
});

test('a deal brings customer words in on a low draw, after an unfinished draft and a set-aside passage', function () {
  var hand = Starter.deal({ today: DEC, drafts: [], customerWords: WORDS, random: sequence([0.99, 0.1, 0.0, 0.9, 0.0]) });
  assert.deepEqual(hand.map(function (c) { return c.source; }), ['customer', 'built-in', 'built-in']);
  var both = Starter.deal({ today: DEC, drafts: [HARBOUR_SET_ASIDE], customerWords: WORDS, random: sequence([0.99, 0.1, 0.0, 0.1, 0.0]) });
  var mine = both.map(function (c) { return c.source; }).filter(function (s) { return s === 'set-aside' || s === 'customer'; });
  assert.deepEqual(mine, ['set-aside'], 'at most one card from the author’s writing');
  var shown = Starter.deal({ today: DEC, drafts: [], customerWords: WORDS.slice(0, 1), previous: ['c-will-it-be-cold-upstairs'], random: sequence([0.99, 0.0]) });
  assert.equal(shown.filter(function (c) { return c.source === 'customer'; }).length, 0, 'not dealt again straight after being shown');
});

test('the AI prompt sends none of the customer’s words', function () {
  var hand = [Starter.BUILT_IN[0]].concat(Starter.customerWords(WORDS));
  var p = Starter.aiPrompt(hand, DEC);
  ['cold upstairs', 'feel finished', 'old floor'].forEach(function (theirs) {
    assert.equal((p.system + p.user).indexOf(theirs), -1, theirs + ' is not sent');
  });
});

test('an answer or a saved phrase with a $ in it is kept as given in the title', function () {
  var asked = Starter.QUESTIONS.filter(function (q) { return q.rule === 'asked'; })[0];
  assert.equal(Starter.fromAnswer(asked, 'Is it $$5 or $& more?').title, '“Is it $$5 or $& more?” The short answer, and why');
  assert.equal(Starter.customerWords(['Is it $$5 or $& more?'])[0].title, '“Is it $$5 or $& more?” The short answer, and why');
});
