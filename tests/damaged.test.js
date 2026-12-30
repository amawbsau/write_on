'use strict';

// Which stored values are damaged, and the list of copies kept of them (docs/adr/0082; src/damaged.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var Damaged = require('../src/damaged.js');
var Core = require('../src/core.js');
var LeftOff = require('../src/left-off.js');
var Settings = require('../src/settings.js');
var Starter = require('../src/starter.js');
var WritingLog = require('../src/writing-log.js');

var KINDS = ['docs', 'settings', 'log', 'starters', 'place'];

function damaged(of, value) { return Damaged.isDamaged(of, typeof value === 'string' ? value : JSON.stringify(value)); }
function each(of, values, expected) {
  values.forEach(function (value) { assert.equal(damaged(of, value), expected, of + ' ' + JSON.stringify(value)); });
}

test('a value that can’t be parsed, or is of another shape, is damaged whatever it is of', function () {
  KINDS.forEach(function (of) { each(of, ['{"docs":[{"id":"a', 'words', '[1,2', [1], [{ a: 1 }], '"words"', '42', 'true', '\u0000\u0001'], true); });
});

test('nothing stored, or nothing in what is, isn’t damage: there is nothing to lose', function () {
  KINDS.forEach(function (of) {
    each(of, ['', '  ', 'null', 'false', '0', '""', '[]', '{}', '[null]', '{"a":{}}'], false);
    assert.equal(Damaged.isDamaged(of, null), false);
    assert.equal(Damaged.isDamaged(of, undefined), false);
  });
});

test('what the app itself stores is never damaged', function () {
  var doc = Core.parseWorkingMarkdown('# One\n\nA {first || second} look.\n\n```js\nx\n```\n', {});
  doc.overflow = [{ id: 'c', text: 'A card' }];
  Object.assign(doc.meta, { tags: ['a'], images: { i: 'data:' }, historySnapshots: [{ id: 's' }], targetWords: 0, ghostPost: null });
  assert.equal(damaged('docs', { activeDocId: doc.id, docs: [doc, Core.createDocument({})] }), false);
  assert.equal(damaged('docs', { activeDocId: null, docs: [] }), false);
  assert.equal(damaged('settings', Settings.forStorage(Settings.defaults())), false);
  assert.equal(damaged('settings', {
    proofShelf: [{ kind: 'result', text: 'Ten', source: '' }], customerWords: ['cold feet'], swipeFile: [{ text: 'A line', note: '' }],
    problemLog: [{ text: 'Damp', heard: 1 }], lawWeek: [{ kind: 'start', text: '2026-12-01' }], jargonGlossary: [{ term: 'U-value', gloss: '' }],
    draftFolders: ['Work'], phraseWatchList: ['in order to'], customDictionary: ['Tock'], linkedinContacts: [{ id: 'l', name: 'A', urn: 'u' }]
  }), false);
  var log = WritingLog.record(WritingLog.empty(), 'd', 12, new Date(), 500);
  assert.equal(damaged('log', WritingLog.serialize(WritingLog.addSprint(log, { minutes: 25, words: 3, endedAt: Date.now() }))), false);
  assert.equal(damaged('starters', Starter.serialize(Starter.keep(Starter.parse(null), { id: 's', kind: 'work', title: 'T' }, new Date()))), false);
  assert.equal(damaged('place', LeftOff.serialize(LeftOff.remember(LeftOff.parse(null), 'd', 'b', 4))), false);
});

test('drafts: no list of them, one that can’t be opened, or a part of one that would be dropped', function () {
  var good = { id: 'a', title: 'A', blocks: [{ id: 'p', variants: ['w'] }] };
  function withGood(more) { return { activeDocId: 'a', docs: [good, more] }; }
  function meta(value) { return withGood({ id: 'b', blocks: [], meta: value }); }
  each('docs', [{ activeDocId: 'a' }, { docs: { a: good } }, { docs: 'words' }, withGood({ id: 'b' }), withGood('words'), withGood([1]),
    meta(['x']), meta({ overflowNotes: { 0: 'my notes' } }), meta({ historySnapshots: { a: { id: 's' } } }), meta({ images: 'data:' })], true);
  each('docs', [withGood(null), withGood({}), meta(null), meta({ overflowNotes: null, images: [] }), { docs: {} }], false);
});

test('settings: a list of the writer’s that is another kind, or an entry its reader would drop; a choice isn’t looked at', function () {
  each('settings', [{ theme: 'dark', proofShelf: { 0: { text: 'Ten' } } }, { customerWords: 'cold feet' }, { swipeFile: [{ note: 'only a note' }] },
    { problemLog: 'Damp' }, { positioning: { kind: 'who' } }, { lawWeek: 'week' }, { draftFolders: [{ name: 'Work' }] }, { customDictionary: [{ a: 1 }] },
    { ghost: 'https://blog' }, { linkedin: ['x'] }, { linkedinContacts: ['Ann'] }], true);
  each('settings', [{ theme: 7 }, { proofShelf: null }, { customerWords: ['cold feet', null, ''] }, { ghost: null }, { newInALaterVersion: { a: [1] } },
    { problemLog: [{ text: 'Damp' }, 'Mould'] }, { positioning: ['x'] },
    { lawWeek: [{ kind: 'note', law: 'gone', text: 'x' }, 'loose'] }], false); // the last three: no screen reads them, so nothing in them would be dropped
});

test('the writing log, the starters and the places: what their readers would leave out', function () {
  each('log', [{ days: [{ words: 4 }] }, { days: { monday: { words: 4 } } }, { days: { '2026-12-01': 400 } }, { days: { '2026-12-01': { words: '400' } } },
    { days: { '2026-12-01': { words: 4, drafts: { d: 'x' } } } }, { days: { '2026-12-01': { words: 4, drafts: ['x'] } } },
    { days: { '2026-12-01': { words: 4, sprints: [{ minutes: 25 }] } } }, { days: { '2026-12-01': { words: 4, sprints: 'x' } } }], true);
  each('log', [{ days: {}, celebrated: 'x' }, { days: { '2026-12-01': { words: 0 } } }, { celebrated: '2026-12-01' }], false);
  each('starters', [{ kept: { a: { id: 's', title: 'T' } } }, { kept: [{ id: 's', title: 'T' }, { id: 't' }] }], true);
  each('starters', [{ kept: {} }, { kept: [null] }], false);
  each('place', [{ places: [{ block: 'b' }] }, { places: { d: { block: 'b' } } }, { places: { d: 'b' } }], true);
  each('place', [{ places: { d: null } }], false);
});

test('no key or password is kept from damaged settings, wherever the damage is; every other value is as it was found', function () {
  var secrets = ['sk-ant-api03-abcDEF123456789', '65a1b2c3d4e5f60718293a4b:0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0', 'WPL_AP1.Zx9', 'AQXk-tok_12'];
  var whole = JSON.stringify({ theme: 'dark', apiKey: secrets[0], ghost: { siteUrl: 'https://b.example', adminApiKey: secrets[1] },
    linkedin: { clientSecret: secrets[2], accessToken: secrets[3], authorName: 'Ann' }, customerWords: ['a key: “cold feet”'] });
  function none(text) { secrets.forEach(function (s) { assert.ok(text.indexOf(s) === -1, s + ' in ' + text); }); }
  var kept = Damaged.safe('settings', whole);
  none(kept);
  assert.deepEqual(JSON.parse(kept), JSON.parse(JSON.stringify(Settings.withoutCredentials(JSON.parse(whole)))), 'and nothing else is taken');
  for (var i = 1; i < whole.length; i += 1) none(Damaged.safe('settings', whole.slice(0, i))); // cut off anywhere
  none(Damaged.safe('settings', JSON.stringify(whole))); // stored twice over
  none(Damaged.safe('settings', whole.replace(/"(apiKey|adminApiKey)"/g, '"\uFFFD"').replace(/"(clientSecret|accessToken)":"[^"]*"/g, '')));
  assert.equal(Damaged.safe('settings', '{"model":"claude","azureApi'), '{"model":"claude","azureApi');
  assert.equal(Damaged.safe('settings', '"abcdef0123456789abcdef0123456789"'), '""', 'a key with no name to know it by');
  KINDS.slice(2).concat('docs').forEach(function (of) { assert.equal(Damaged.safe(of, whole), whole); });
  assert.equal(Damaged.copyOf('settings', whole, 5).cleared, true);
  assert.equal('cleared' in Damaged.copyOf('settings', '{"theme', 5), false);
});

test('taking the keys out of a large damaged value is quick, whatever is in it', function () {
  ['key', 'a1', 'key"', 'sk-', '"apiKey":"', 'key\\'].forEach(function (part) {
    var from = Date.now();
    Damaged.safe('settings', part.repeat(300000));
    assert.ok(Date.now() - from < 2000, part);
  });
});

test('the same value is kept once, an earlier copy is never replaced, and none goes to make room', function () {
  var first = Damaged.copyOf('docs', '{"docs', 5);
  var out = Damaged.add([], [first, Damaged.copyOf('docs', '{"docs', 9), Damaged.copyOf('log', '{"docs', 9)]);
  assert.deepEqual(out.list.map(function (c) { return [c.of, c.at]; }), [['docs', 5], ['log', 9]]);
  assert.equal(out.added.length, 2);
  var list = Array.from({ length: Damaged.LIMIT }, function (_, i) { return Damaged.copyOf('log', 'x' + i, i + 1); });
  var full = Damaged.add(list, [Damaged.copyOf('log', 'more', 99)]);
  assert.deepEqual([full.full, full.added.length], [true, 0]);
  assert.deepEqual(full.list, list);
  assert.equal(Damaged.add(list, [Damaged.copyOf('log', 'x3', 99)]).full, false, 'one of them again');
  assert.deepEqual(Damaged.add(Damaged.index([first]), [first]).added, [], 'known by its name alone');
});

test('a list of copies that is damaged itself is refused, not read as empty', function () {
  assert.deepEqual(Damaged.read(null), []);
  ['[{"id":', '{}', '7'].forEach(function (text) { assert.throws(function () { Damaged.read(text); }); });
});

test('whether drafts were found damaged since a moment, by the names alone', function () {
  var list = Damaged.index([Damaged.copyOf('docs', 'x', 5), Damaged.copyOf('log', 'x', 9)]);
  assert.deepEqual(list[0], { id: list[0].id, of: 'docs', at: 5 });
  assert.deepEqual([4, 5, 8].map(function (at) { return Damaged.foundSince(list, 'docs', at); }), [true, false, false]);
});

test('what is said of them', function () {
  assert.match(Damaged.message(['settings'], false), /couldn’t all be read: your settings\. A copy is kept as it was found\./);
  assert.match(Damaged.message(['log', 'docs', 'settings', 'log'], true), /: your drafts, your settings and your writing log\. There was no room .* nothing is saved over it until you choose/);
  assert.equal(Damaged.fileName({ of: 'docs' }, '2026-12-26'), 'drafting-damaged-drafts-2026-12-26.txt');
  assert.equal(Damaged.line({ of: 'place', raw: 'x' }, 'today at 09:05'), 'Where you left off, found today at 09:05 (1 KB)');
  assert.equal(Damaged.line({ of: 'settings', raw: 'x'.repeat(2500000), cleared: true }, 'yesterday at 09:05'),
    'Your settings, found yesterday at 09:05 (2.5 MB). A key or password in it was taken out.');
});
