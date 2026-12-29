'use strict';

// The Readwise connection's rules for the page (src/readwise.js, docs/adr/0070): what is sent to
// drafti.ng's server, what is never sent, the words for each failure, and the connected line.
// The server is the jsdom stand-in; tokens are dummies made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var Account = require('../src/account.js');
var Readwise = require('../src/readwise.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

function dummy() {
  return 'DUMMY-NOT-A-TOKEN-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function signedIn() {
  var s = fakeServer({ id: 'u1', name: 'Ada', admin: false });
  return { s: s, api: Account.client(s.fetch) };
}

function calls(s) {
  return s.calls.map(function (c) { return c.key; });
}

test('the status of an account that has not connected', async function () {
  var t = signedIn();
  assert.deepEqual(await Readwise.status(t.api), { ok: true, readwise: { connected: false } });
});

test('connecting sends the token, trimmed, to this app\'s own server and answers connected with the counts', async function () {
  var t = signedIn();
  var token = dummy();
  t.s.readwiseTokens = [token];
  var done = await Readwise.connect(t.api, '  ' + token + '\n');
  assert.equal(done.ok, true);
  assert.deepEqual([done.readwise.connected, done.readwise.sources, done.readwise.highlights], [true, 212, 1284]);
  var sent = t.s.calls[0];
  assert.deepEqual([sent.key, sent.route, sent.body], ['PUT /api/readwise', '/api/readwise', { token: token }]);
  assert.equal(sent.headers['X-Write-On'], '1');
  assert.equal(JSON.stringify(done).indexOf(token), -1, 'the answer carries no token');
  assert.deepEqual(await Readwise.disconnect(t.api), { ok: true, readwise: { connected: false } });
});

test('an empty box or what cannot be a token is said at once and never sent', async function () {
  var t = signedIn();
  assert.deepEqual(await Readwise.connect(t.api, '   '), { ok: false, signedOut: false, message: 'Paste your Readwise access token first.' });
  assert.equal((await Readwise.connect(t.api, undefined)).ok, false);
  var spaced = await Readwise.connect(t.api, 'two words here');
  assert.match(spaced.message, /doesn’t look like a Readwise access token/);
  assert.equal((await Readwise.connect(t.api, 'x'.repeat(201))).message, spaced.message);
  assert.deepEqual(calls(t.s), []);
});

test('each failure in words: refused by Readwise, Readwise busy or away, signed out, offline, too many tries', async function () {
  var t = signedIn();
  var refused = await Readwise.connect(t.api, dummy());
  assert.deepEqual(refused, { ok: false, signedOut: false, message: 'Readwise refused this token. Copy it again from readwise.io/access_token and try once more.' });
  var said = {};
  var answers = [[503, 'readwise_busy'], [502, 'readwise_unreachable'], [504, 'readwise_timeout'], [502, 'readwise_failed'], [429, 'too_many_requests'], [500, 'server_error']];
  for (var i = 0; i < answers.length; i += 1) {
    t.s.readwiseFails = answers[i];
    said[answers[i][1]] = (await Readwise.connect(t.api, dummy())).message;
  }
  assert.match(said.readwise_busy, /asking for a pause/);
  assert.match(said.readwise_unreachable, /couldn’t reach Readwise/);
  assert.match(said.readwise_timeout, /didn’t answer in time/);
  assert.match(said.readwise_failed, /couldn’t read/);
  assert.equal(said.too_many_requests, 'Too many tries. Wait a minute, then try again.');
  assert.equal(said.server_error, 'Something went wrong (500). Try again.');
  t.s.user = null;
  var out = await Readwise.disconnect(t.api);
  assert.deepEqual([out.ok, out.signedOut], [false, true]);
  assert.match(out.message, /signed out/);
  t.s.down = true;
  assert.equal((await Readwise.status(t.api)).message, 'Can’t reach drafti.ng’s server.');
});

test('the connected line counts highlights and sources, one or many, and says only Connected before they are counted', function () {
  assert.equal(Readwise.line({ connected: true, sources: 212, highlights: 1284 }), 'Connected · 1,284 highlights in 212 sources');
  assert.equal(Readwise.line({ connected: true, sources: 1, highlights: 1 }), 'Connected · 1 highlight in 1 source');
  assert.equal(Readwise.line({ connected: true, sources: 1500, highlights: 1234567 }), 'Connected · 1,234,567 highlights in 1,500 sources');
  assert.equal(Readwise.line({ connected: true, sources: 0, highlights: 0 }), 'Connected · 0 highlights in 0 sources');
  assert.equal(Readwise.line({ connected: true, sources: null, highlights: null }), 'Connected');
  assert.equal(Readwise.line({ connected: true, sources: 3 }), 'Connected');
});

test('what Settings shows: the token\'s box until connected, then the line; where the token is kept either way', function () {
  var off = { connected: false, line: '', kept: 'Kept on the server, encrypted. Never sent back to this page. Disconnect removes it.' };
  assert.deepEqual(Readwise.view(null), off);
  assert.deepEqual(Readwise.view({ connected: false }), off);
  assert.deepEqual(Readwise.view({ connected: true, sources: 2, highlights: 9 }), { connected: true, line: 'Connected · 9 highlights in 2 sources',
    kept: 'Kept on the server, encrypted. Never sent back to this page. Disconnect removes it; the cards in your essays stay.' });
  assert.equal(Readwise.TOKEN_PAGE, 'https://readwise.io/access_token');
});

/* The picker and the import (slice C3b) --------------------------------------------------------- */

var Cards = require('../src/source-cards.js');

function connected() {
  var t = signedIn();
  t.s.readwise = { connected: true, sources: 3, highlights: 6 };
  return t;
}

function ids() {
  var n = 0;
  return function (prefix) { n += 1; return prefix + n; };
}

var WANDERLUST = { id: 101, title: 'Wanderlust: A History of Walking', author: 'Rebecca Solnit', category: 'books', highlights: 3, url: '' };
var PAGE_14 = { id: 9002, text: 'Walking keeps the body busy enough that the mind is left free to wander.', note: 'For the opening.', location: 14, locationType: 'page', url: 'https://readwise.io/open/9002' };

test('a search asks this app\'s server for the sources that match, and one source for its highlights', async function () {
  var t = connected();
  var found = await Readwise.sources(t.api, 'walking & work');
  assert.equal(t.s.calls[0].route, '/api/readwise/sources?q=walking%20%26%20work');
  assert.deepEqual([found.ok, found.matched, found.total, found.sources.length], [true, 0, 4, 0]);
  var all = await Readwise.sources(t.api, '');
  assert.deepEqual(all.sources.map(function (s) { return s.id; }), [101, 102, 103, 105]);
  var one = await Readwise.highlights(t.api, 101);
  assert.equal(t.s.calls[2].route, '/api/readwise/highlights?source=101');
  assert.deepEqual([one.ok, one.source.title, one.highlights.length, one.highlights[1].id], [true, 'Wanderlust: A History of Walking', 3, 9002]);
});

test('each thing that can go wrong with a read, in words, with where it leads', async function () {
  var t = signedIn();
  var off = await Readwise.sources(t.api, '');
  assert.deepEqual(off, { ok: false, signedOut: false, connect: true, message: 'Readwise isn’t connected. Connect it in Settings, Connections.' });
  t.s.readwise = { connected: true };
  var said = {};
  var answers = [[409, 'readwise_refused'], [503, 'readwise_busy', 30], [503, 'readwise_busy', 1], [503, 'readwise_busy', 600], [503, 'readwise_busy'], [502, 'readwise_unreachable'],
    [504, 'readwise_timeout'], [502, 'readwise_failed'], [404, 'not_found'], [400, 'bad_source'], [429, 'too_many_requests'], [500, 'server_error']];
  for (var i = 0; i < answers.length; i += 1) {
    t.s.readwiseReadFails = answers[i];
    said[answers[i].slice(1).join(' ')] = await Readwise.highlights(t.api, 101);
  }
  assert.deepEqual(said.readwise_refused, { ok: false, signedOut: false, connect: true,
    message: 'Readwise no longer takes the token kept for you. Disconnect in Settings, Connections, then connect again.' });
  assert.deepEqual(said['readwise_busy 30'], { ok: false, signedOut: false, connect: false, message: 'Readwise asks us to wait 30 seconds. Then try again.' });
  assert.equal(said['readwise_busy 1'].message, 'Readwise asks us to wait 1 second. Then try again.');
  assert.equal(said['readwise_busy 600'].message, 'Readwise asks us to wait 10 minutes. Then try again.');
  assert.equal(said.readwise_busy.message, 'Readwise asks us to wait a minute. Then try again.');
  assert.match(said.readwise_unreachable.message, /couldn’t reach Readwise/);
  assert.match(said.readwise_timeout.message, /didn’t answer in time/);
  assert.match(said.readwise_failed.message, /couldn’t read/);
  assert.equal(said.not_found.message, 'Readwise no longer has this source. Search again.');
  assert.equal(said.bad_source.message, said.not_found.message);
  assert.equal(said.too_many_requests.message, 'Too many tries. Wait a minute, then try again.');
  assert.equal(said.server_error.message, 'Something went wrong (500). Try again.');
  t.s.down = true;
  assert.equal((await Readwise.sources(t.api, 'x')).message, 'Can’t reach drafti.ng’s server.');
  t.s.down = false;
  t.s.user = null;
  assert.deepEqual([(await Readwise.sources(t.api, 'x')).signedOut, (await Readwise.sources(t.api, 'x')).connect], [true, false]);
});

test('the line over the list: how many match, one or many, when the list is cut, and when nothing does', function () {
  function line(n, matched, total, q) { return Readwise.matchLine({ sources: new Array(n), matched: matched, total: total }, q); }
  assert.equal(line(5, 5, 212, 'walking'), '5 sources match “walking”');
  assert.equal(line(1, 1, 212, ' walking '), '1 source matches “walking”');
  assert.equal(line(50, 120, 212, 'a'), 'Showing 50 of 120 sources that match “a”');
  assert.equal(line(0, 0, 212, 'zebra'), 'Nothing in your Readwise library matches “zebra”.');
  assert.equal(line(3, 3, 3, ''), '3 sources in your Readwise library');
  assert.equal(line(1, 1, 1, ''), '1 source in your Readwise library');
  assert.equal(line(50, 1212, 1212, ''), 'Showing 50 of 1,212 sources. Search to find the others.');
  assert.equal(line(0, 0, 0, ''), 'Your Readwise library has no highlights yet.');
  assert.equal(line(0, 0, 0, 'x'), 'Your Readwise library has no highlights yet.');
});

test('a source\'s line in the list and over its highlights: who, what kind, how many', function () {
  assert.equal(Readwise.sourceLine(WANDERLUST), 'Rebecca Solnit · book · 3 highlights');
  assert.equal(Readwise.sourceLine({ author: '', category: 'articles', highlights: 1 }), 'article · 1 highlight');
  assert.equal(Readwise.sourceLine({ author: 'A', category: '', highlights: 2 }), 'A · 2 highlights');
  assert.deepEqual(['tweets', 'supplementals', 'podcasts'].map(function (c) { return Readwise.sourceLine({ author: '', category: c, highlights: 2 }); }),
    ['tweet · 2 highlights', 'supplement · 2 highlights', 'podcast · 2 highlights']);
  assert.equal(Readwise.headLine(WANDERLUST, 3), 'Rebecca Solnit · 3 highlights');
  assert.equal(Readwise.headLine({ author: '' }, 0), 'This source has no highlights in Readwise now.');
  assert.equal(Readwise.headLine({ author: 'Nobody Now' }, 0), 'Nobody Now · This source has no highlights in Readwise now.');
});

test('a highlight has a page only when Readwise says its location is one', function () {
  assert.equal(Readwise.place(PAGE_14), 'p. 14');
  assert.deepEqual(['location', 'order', 'offset', 'time_offset', 'none'].map(function (type) { return Readwise.place({ location: 7, locationType: type }); }), ['', '', '', '', '']);
  assert.equal(Readwise.place({ location: null, locationType: 'page' }), '');
});

test('an author as a reference writes names: several split, a name written family first left alone', function () {
  assert.equal(Readwise.author('Rebecca Solnit'), 'Rebecca Solnit');
  assert.equal(Readwise.author('Marily Oppezzo and Daniel L. Schwartz'), 'Marily Oppezzo and Daniel L. Schwartz');
  assert.equal(Readwise.author('Marily Oppezzo, Daniel L. Schwartz'), 'Marily Oppezzo and Daniel L. Schwartz');
  assert.equal(Readwise.author('Marily Oppezzo & Daniel L. Schwartz'), 'Marily Oppezzo and Daniel L. Schwartz');
  assert.equal(Readwise.author('A One, B Two, and C Three'), 'A One and B Two and C Three');
  assert.equal(Readwise.author('A One; B Two'), 'A One and B Two');
  assert.equal(Readwise.author('Solnit, Rebecca'), 'Solnit, Rebecca');
  assert.equal(Readwise.author('  '), '');
  assert.equal(Readwise.author(null), '');
});

test('what a highlight becomes: a copy with its source, the page when there is one, its note, and where it is from', function () {
  assert.deepEqual(Readwise.cardInput(WANDERLUST, PAGE_14), {
    excerpt: PAGE_14.text, page: 'p. 14', note: 'For the opening.',
    source: { title: 'Wanderlust: A History of Walking', author: 'Rebecca Solnit', year: '', url: '', readwise: '101' },
    from: { kind: 'readwise', id: '9002', url: 'https://readwise.io/open/9002' }
  });
  var bare = Readwise.cardInput({ id: 103, title: 'Notes', author: '', url: 'https://towpath.example/w' }, { id: 9201, text: 'Slower.', note: '', location: null, locationType: 'none', url: '' });
  assert.deepEqual([bare.page, bare.note, bare.source.url, bare.from], ['', '', 'https://towpath.example/w', { kind: 'readwise', id: '9201', url: '' }]);
});

test('the highlights already cards in an essay are known from where each card is from', function () {
  var cards = [{ id: 'a', from: { kind: 'readwise', id: '9002', url: '' } }, { id: 'b' }, { id: 'c', from: { kind: 'elsewhere', id: '9001' } }];
  assert.deepEqual(Readwise.taken(cards), { 9002: true });
  assert.deepEqual(Readwise.taken([]), {});
});

test('a card opens in Readwise only at an https address it was given', function () {
  assert.equal(Readwise.openUrl({ from: { kind: 'readwise', id: '1', url: 'https://readwise.io/open/1' } }), 'https://readwise.io/open/1');
  assert.deepEqual([{ from: { kind: 'readwise', url: 'http://readwise.io/open/1' } }, { from: { kind: 'readwise', url: 'javascript:alert(1)' } }, { from: { kind: 'readwise', url: '' } },
    { from: { kind: 'other', url: 'https://x.example/' } }, {}].map(Readwise.openUrl), ['', '', '', '', '']);
  assert.equal(Readwise.isFrom({ from: { kind: 'readwise', id: '1', url: '' } }), true);
  assert.equal(Readwise.isFrom({}), false);
});

test('the foot counts what is chosen, and the button says how many cards', function () {
  assert.deepEqual([0, 1, 3].map(Readwise.chosenLine), ['No highlights chosen', '1 highlight chosen', '3 highlights chosen']);
  assert.deepEqual([0, 1, 3].map(Readwise.addLabel), ['Add cards', 'Add 1 card', 'Add 3 cards']);
  assert.deepEqual([1, 3].map(Readwise.addedLine), ['1 card added', '3 cards added']);
});

test('chosen highlights become cards in their sources\' order, grouped, never one already a card', function () {
  var doc = { meta: {}, overflow: [] };
  var gros = { id: 102, title: 'A Philosophy of Walking', author: 'Frédéric Gros', url: '' };
  var picks = [
    { source: WANDERLUST, highlight: PAGE_14, at: 1 },
    { source: gros, highlight: { id: 9101, text: 'Slowness stretches the hours.', note: '', location: 3, locationType: 'order', url: 'https://readwise.io/open/9101' }, at: 0 },
    { source: WANDERLUST, highlight: { id: 9001, text: 'Thinking is usually counted as doing nothing.', note: '', location: 5, locationType: 'page', url: '' }, at: 0 }
  ];
  var made = Readwise.importInto(doc, picks, 500, ids());
  assert.deepEqual(made.map(function (c) { return [c.from.id, c.page, c.createdAt]; }), [['9001', 'p. 5', 500], ['9002', 'p. 14', 500], ['9101', '', 500]]);
  assert.deepEqual(doc.meta.sourceCards.sources.map(function (s) { return [s.title, s.author, s.year, s.readwise]; }),
    [['Wanderlust: A History of Walking', 'Rebecca Solnit', '', '101'], ['A Philosophy of Walking', 'Frédéric Gros', '', '102']]);
  assert.deepEqual(Cards.groups(doc).map(function (g) { return [g.heading, g.cards.length]; }), [['Solnit, Wanderlust: A History of Walking', 2], ['Gros, A Philosophy of Walking', 1]]);
  assert.deepEqual(Readwise.importInto(doc, picks, 600, ids()), [], 'a second time adds nothing');
  assert.equal(Cards.count(doc), 3);
});
