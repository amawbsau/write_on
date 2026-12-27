'use strict';

// Several windows on the same drafts (src/windows.js, ADR 0081): the join, on plain drafts.
var test = require('node:test');
var assert = require('node:assert/strict');
var core = require('../src/core.js');
var Windows = require('../src/windows.js');

function draft(id, words, more) {
  var doc = core.createDocument({ id: id, title: id, updatedAt: 5, blocks: [
    { id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: [words], activeVariant: 0 }] });
  var m = Object.assign({ editedAt: 5 }, more);
  Object.assign(doc.meta, m.meta);
  delete m.meta;
  return Object.assign(doc, m);
}

function marked(id, words, meta, more) { return draft(id, words, Object.assign({ meta: meta }, more)); }
function text(doc) { return doc.id + ': ' + doc.blocks[1].variants[0]; }
function texts(out) { return out.docs.map(text); }

/** `past`: what was stored before this window's last write, which left `base`; `seen`: before another's. */
function join(ours, stored, base, more) {
  var m = more || {};
  return Windows.join(ours, stored, {
    base: base, seen: m.seen || m.past || [], writes: m.writes || (m.past || []).map(function (was) { return { was: was, now: base, at: 900 }; }), held: m.held
  }, {
    copyId: function (version) { return 'copy' + version.length; },
    holds: m.holds || function () { return false; }
  });
}

var H0 = draft('H', 'zero');
var Q0 = draft('Q', 'zero');

test('different drafts changed in two windows: both kept, and what is stored lacks this one’s', function () {
  var out = join([draft('H', 'here', { editedAt: 900 }), Q0], [H0, draft('Q', 'there', { editedAt: 800 })], [H0, Q0]);
  assert.deepEqual(texts(out), ['H: here', 'Q: there']);
  assert.deepEqual([out.taken, out.both, out.lacks], [['Q'], [], true]);
});

test('nothing changed here: the stored drafts are taken, and nothing needs storing', function () {
  var out = join([H0, Q0], [draft('N', 'new'), draft('H', 'there', { editedAt: 800 })], [H0, Q0]);
  assert.deepEqual(texts(out), ['N: new', 'H: there']);
  assert.deepEqual([out.gone, out.taken, out.lacks], [['Q'], ['N', 'H'], false]);
});

test('a date, a snapshot and the order of a value’s keys are no change', function () {
  var there = JSON.parse(JSON.stringify(H0));
  there.updatedAt = 50;
  there.blocks[1] = { variants: ['zero'], activeVariant: 0, type: 'p', id: 'H-1' };
  there.meta.historySnapshots = [{ id: 's1', timestamp: 1 }];
  var out = join([H0], [there], [H0]);
  assert.deepEqual([out.taken, out.lacks], [[], false]);
  assert.equal(out.docs[0].updatedAt, 50);
  assert.equal(out.docs[0].meta.historySnapshots.length, 1);
});

test('the same draft changed in both: the first edited keeps its id, whichever window asks, and the other is a draft with no file', function () {
  var first = draft('H', 'first', { editedAt: 800, filePath: '/w/h.md' });
  var second = marked('H', 'second', { fileMark: 'x' }, { editedAt: 900, filePath: '/w/h.md' });
  var a = join([first], [second], [H0]);
  var b = join([second], [first], [H0]);
  assert.equal(a.docs[0].blocks[1].variants[0], 'first');
  assert.deepEqual(texts(a), texts(b));
  assert.deepEqual([a.moved, b.moved], [{}, { H: b.docs[1].id }]);
  assert.deepEqual([b.docs[1].filePath, b.docs[1].meta.fileMark], [null, undefined]);
  assert.deepEqual(b.both, ['H']);
  // Settled: joined again, nothing more is made.
  var again = join(a.docs, b.docs, b.docs);
  assert.deepEqual([again.both, again.taken, again.lacks, again.docs.length], [[], [], false, 2]);
});

test('two versions made two drafts stay so, whichever of them another window still has', function () {
  var ways = { copyId: function (version) { return 'copy' + version.length; }, holds: function () { return false; } };
  var first = draft('H', 'one', { editedAt: 800 });
  var second = draft('H', 'other', { editedAt: 900 });
  var both = join([first], [second], [H0]).docs;
  function again(ours, stored) { return Windows.join(ours, stored, { base: ours, seen: [[H0]], writes: [] }, ways); }
  var kept = again(both, [second]); // later dated, but already kept apart
  assert.deepEqual([texts(kept), kept.lacks, kept.apart], [texts({ docs: both }), true, []]);
  var gave = again([second], both);
  assert.deepEqual([texts(gave).sort(), gave.lacks], [texts({ docs: both }).sort(), false]);
});

test('a version kept apart by another window goes on in that draft with the words written since', function () {
  var ways = { copyId: function (version) { return 'copy' + version.length; }, holds: function () { return false; } };
  var first = draft('H', 'one', { editedAt: 800 });
  var mine = draft('H', 'other', { editedAt: 900 });
  var both = join([first], [mine], [H0]).docs;
  var out = Windows.join([draft('H', 'other, and on', { editedAt: 1900 })], both, { base: [mine], seen: [[first]], writes: [] }, ways);
  assert.deepEqual(texts(out).sort(), ['H: one', both[1].id + ': other, and on'].sort());
  assert.deepEqual(out.moved, { H: both[1].id });
});

test('edited in the same moment, both windows still choose the same one', function () {
  var x = draft('H', 'x', { editedAt: 900 });
  var y = draft('H', 'y', { editedAt: 900 });
  assert.deepEqual(texts(join([x], [y], [H0])), texts(join([y], [x], [H0])));
  assert.deepEqual(join([x], [x], [H0]).both, [], 'the same words typed in both are one draft');
});

test('a mark made in one window joins words written in the other', function () {
  var filed = marked('H', 'zero', { folder: 'Book', tags: ['a'] });
  var out = join([draft('H', 'here', { editedAt: 900 })], [filed], [H0]);
  assert.deepEqual([texts(out), out.docs[0].meta.folder, out.both], [['H: here'], 'Book', []]);
  // Changed in both, the same one stands in each.
  var other = marked('H', 'zero', { folder: 'Shed' }, { editedAt: 700 });
  assert.equal(join([filed], [other], [H0]).docs[0].meta.folder, 'Shed');
  assert.equal(join([other], [filed], [H0]).docs[0].meta.folder, 'Shed');
  // And one taken back stays taken back.
  assert.equal(join([filed], [H0], [filed]).docs[0].meta.folder, undefined);
});

test('a piece finished in one window isn’t changed by words from the other: they are a draft of their own', function () {
  var done = marked('H', 'zero', { finished: true, finishedAt: 9 });
  var written = draft('H', 'more', { editedAt: 900 });
  [join([written], [done], [H0]), join([done], [written], [H0])].forEach(function (out) {
    assert.deepEqual(out.docs.map(function (d) { return [d.blocks[1].variants[0], d.meta.finished]; }), [['zero', true], ['more', undefined]]);
  });
  // A card added to a finished piece is no change to it.
  assert.equal(join([marked('H', 'zero', { brief: { goal: 'x' } })], [done], [H0]).docs.length, 1);
});

test('a deletion stands, but gives way to words written meanwhile', function () {
  var binned = marked('H', 'zero', { deletedAt: 9 });
  var written = draft('H', 'more', { editedAt: 900 });
  assert.equal(join([H0], [binned], [H0]).docs[0].meta.deletedAt, 9);
  assert.equal(join([H0], [binned], [binned]).docs[0].meta.deletedAt, undefined, 'restored here');
  [join([written], [binned], [H0]), join([binned], [written], [H0])].forEach(function (out) {
    assert.deepEqual([texts(out), out.docs[0].meta.deletedAt], [['H: more'], undefined]);
  });
});

test('deleted for good in one window: gone in both, unless the other wrote in it since', function () {
  assert.deepEqual(join([H0, Q0], [Q0], [H0, Q0]).gone, ['H']);
  assert.deepEqual(texts(join([draft('H', 'more'), Q0], [Q0], [H0, Q0])), ['H: more', 'Q: zero']);
  var here = join([Q0], [H0, Q0], [H0, Q0]);
  assert.deepEqual([texts(here), here.lacks], [['Q: zero'], true]);
  assert.deepEqual(texts(join([Q0], [draft('H', 'more'), Q0], [H0, Q0])), ['H: more', 'Q: zero']);
});

/* A write the other window hadn't seen --------------------------------------------------------- */

var H1 = draft('H', 'one', { updatedAt: 900, editedAt: 900 });

test('what another window stored without seeing this one’s last write doesn’t take that write back', function () {
  var out = join([H1, Q0], [H0, draft('Q', 'there')], [H1, Q0], { past: [[H0, Q0]] });
  assert.deepEqual([texts(out), out.taken, out.lacks], [['H: one', 'Q: there'], ['Q'], true]);
  assert.deepEqual(texts(join([H0, Q0], [Q0], [H0, Q0], { seen: [[Q0]] })), ['H: zero', 'Q: zero'], 'nor a new draft of a third window’s');
  // Nor a new draft, nor a deletion for good.
  assert.deepEqual(texts(join([H0, Q0], [Q0], [H0, Q0], { past: [[Q0]] })), ['H: zero', 'Q: zero']);
  assert.deepEqual(texts(join([Q0], [H0, draft('Q', 'there')], [Q0], { past: [[H0, Q0]] })), ['Q: there']);
});

test('both wrote in one draft unseen: both versions are kept', function () {
  var out = join([H1], [draft('H', 'two', { updatedAt: 910, editedAt: 910 })], [H1], { past: [[H0]] });
  assert.deepEqual(out.docs.map(function (d) { return d.blocks[1].variants[0]; }), ['one', 'two']);
});

test('one that had seen the last write goes on from it', function () {
  var on = JSON.parse(JSON.stringify(H1));
  on.editedAt = 920;
  on.blocks.push({ id: 'H-2', type: 'p', variants: ['and on'], activeVariant: 0 });
  assert.equal(join([H1], [on], [H1], { past: [[H0]] }).docs.length, 1, 'the paragraph says it was seen');
  assert.deepEqual(texts(join([H1], [draft('H', 'two', { updatedAt: 1300, editedAt: 1300 })], [H1], { past: [[H0]] })), ['H: two'], 'or its date');
});

test('the same paragraph written on in the other window is one draft; written in unseen, two', function () {
  function after(words) { return join([H1], [draft('H', words, { updatedAt: 920, editedAt: 920 })], [H1], { past: [[H0]] }).docs.length; }
  assert.deepEqual([after('one, and on'), after('Before one'), after('two')], [1, 1, 2]);
});

test('between two other windows: an older version that comes late is no news, a later one is, though its words were known', function () {
  function when(words, at) { return draft('H', words, { updatedAt: at, editedAt: at }); }
  var late = join([H1], [when('late', 700)], [H1], { seen: [[H0]] });
  assert.deepEqual([texts(late), late.lacks], [['H: one'], true], 'and the later is stored again');
  assert.deepEqual(texts(join([H1], [when('zero', 1300)], [H1], { seen: [[H0]] })), ['H: zero'], 'undone there');
  assert.deepEqual(join([H1], [when('two', 920)], [H1], { seen: [[H0]] }).docs.length, 2, 'too soon after to have been written knowing it');
  assert.deepEqual(texts(join([H1], [when('one, two', 920)], [H1], { seen: [[H0]] })), ['H: one, two'], 'unless it shows that it was');
  var filed = marked('H', 'zero', { folder: 'Coast' }, { updatedAt: 900 });
  assert.equal(join([filed], [H0], [filed], { seen: [[H0]] }).docs[0].meta.folder, 'Coast');
  assert.equal(join([filed], [draft('H', 'zero', { updatedAt: 1200 })], [filed], { seen: [[H0]] }).docs[0].meta.folder, undefined);
});

test('snapshots: those taken in either are kept, those moved to the archive stay out', function () {
  function snaps(ids) { return marked('H', 'zero', { historySnapshots: ids.map(function (n) { return { id: 's' + n, timestamp: n }; }) }); }
  function ids(out) { return out.docs[0].meta.historySnapshots.map(function (s) { return s.id; }); }
  assert.deepEqual(ids(join([snaps([1, 2, 4])], [snaps([2, 3])], [snaps([1, 2])])), ['s2', 's3', 's4']);
  assert.deepEqual(ids(join([snaps([2, 3])], [snaps([1, 2])], [snaps([2, 3])], { past: [[snaps([1, 2])]] })), ['s2', 's3'], 'unseen by the other');
});

/* A draft that can't change just now ------------------------------------------------------------ */

test('a draft held stays as it is here, with what it is to become; let go, it becomes it; changed, both are kept', function () {
  function holds(id) { return id === 'H'; }
  var there = [draft('H', 'there', { editedAt: 800 })];
  var out = join([H0], there, [H0], { holds: holds });
  assert.deepEqual([texts(out), text(out.waiting.H.draft), out.taken], [['H: zero'], 'H: there', []]);
  var held = out.waiting;
  assert.deepEqual(texts(join([H0], there, there, { held: held })), ['H: there']);
  assert.equal(join([draft('H', 'here', { editedAt: 900 })], there, there, { held: held, holds: holds }).docs.length, 2);
  var gone = join([H0], [Q0], [H0, Q0], { holds: holds });
  assert.equal(gone.waiting.H.draft, null);
  assert.deepEqual(join([H0], [Q0], [Q0], { held: gone.waiting }).gone, ['H']);
});

test('an older version that comes late doesn’t replace what a held draft is to become; words stored since join it', function () {
  function holds() { return true; }
  var newer = draft('H', 'one, and two', { editedAt: 900 });
  var held = join([H0], [newer], [H0], { holds: holds }).waiting;
  var late = join([H0], [draft('H', 'one', { editedAt: 700 })], [newer], { holds: holds, held: held });
  assert.deepEqual([late.waiting.H.draft.blocks[1].variants[0], late.lacks], ['one, and two', true]);
  var on = join([H0], [draft('H', 'one, and two, three', { editedAt: 1900 })], [newer], { holds: holds, held: held });
  assert.equal(on.waiting.H.draft.blocks[1].variants[0], 'one, and two, three');
  assert.deepEqual(texts(join([H0], [draft('H', 'one', { editedAt: 700 })], [newer], { held: held })), ['H: one, and two'], 'let go in the meantime');
});

test('once this window’s words have moved to a copy, the other goes on in the draft it kept with no more copies', function () {
  var first = draft('H', 'Words of A.', { editedAt: 800 });
  var mine = draft('H', 'Words of B.', { editedAt: 801 });
  var out = Windows.join([first], [draft('H', 'Words of A. More.', { updatedAt: 1050, editedAt: 1050 })], {
    base: [first], seen: [[H0], [mine]], writes: [{ was: [H0], now: [mine], at: 802 }, { was: [mine], now: [first], at: 804 }]
  }, { copyId: function () { return 'copy'; }, holds: function () { return false; } });
  assert.deepEqual([texts(out), out.both], [['H: Words of A. More.'], []]);
});

test('a copy made in both windows is one draft, though this one has written on in it', function () {
  var ways = { copyId: function (version) { return 'copy' + version.length; }, holds: function () { return false; } };
  var first = draft('H', 'Words of A.', { editedAt: 800 });
  var mine = draft('H', 'Words of B.', { editedAt: 800 });
  var out = Windows.join([mine], [first], { base: [mine], seen: [[H0]], writes: [{ was: [H0], now: [mine], at: 800 }] }, ways);
  assert.deepEqual(out.made.map(function (d) { return d.blocks[1].variants[0]; }), ['Words of B.']);
  var on = draft(out.made[0].id, 'Words of B. More.', { editedAt: 1200, title: 'H', filePath: null });
  on.blocks[0] = out.made[0].blocks[0];
  on.blocks[1].id = out.made[0].blocks[1].id;
  var next = Windows.join([first, on], [first, out.made[0]], { base: [first], seen: [[mine]], writes: [], made: out.made }, ways);
  assert.deepEqual([texts(next), next.both, next.lacks], [['H: Words of A.', out.made[0].id + ': Words of B. More.'], [], true]);
});

test('this window’s own words coming back are no news, whatever it met in between', function () {
  var mine = draft('H', 'Words of A.', { editedAt: 800 });
  var theirs = draft('H', 'Words of B.', { editedAt: 800 });
  var out = join([draft('H', 'Words of A. More.', { editedAt: 1200 })], [mine], [theirs], { seen: [[H0], [mine]], writes: [{ was: [H0], now: [mine], at: 800 }] });
  assert.deepEqual([texts(out), out.both], [['H: Words of A. More.'], []]);
});

/* Found by the seeds of windows-any-order.test.js, each shrunk to the last join that lost a word ------ */

test('a held draft takes the version that kept its id, though that was edited before the words it held', function () {
  function holds(id) { return id === 'H'; }
  // This window shows B's words while a third window wrote on from them; A's words, written first, then keep the id.
  var shown = draft('H', 'B', { editedAt: 60 });
  var next = draft('H', 'B, and C', { editedAt: 117 });
  var held = join([shown], [next], [shown], { seen: [[H0]], holds: holds }).waiting;
  var settled = join([draft('H', 'A', { editedAt: 2 })], [next], [H0]).docs;
  assert.equal(settled.length, 2);
  var out = join([shown], settled, [next], { seen: [[H0], [shown]], held: held, holds: holds });
  assert.equal(out.waiting.H.draft.blocks[1].variants[0], 'A');
  var go = join(out.docs, settled, settled, { seen: [[next]], held: out.waiting });
  assert.deepEqual([texts(go).sort(), go.both], [texts({ docs: settled }).sort(), []]);
});

test('a held draft whose words were written on here keeps them, whatever it was to become', function () {
  var next = draft('H', 'there', { editedAt: 117 });
  var held = join([H0], [next], [H0], { holds: function () { return true; } }).waiting;
  var out = join([draft('H', 'here', { editedAt: 90 })], [next], [next], { held: held });
  assert.deepEqual(out.docs.map(function (d) { return d.blocks[1].variants[0]; }).sort(), ['here', 'there']);
});

test('words a window met and did not take are not words it went on from: the copy that has them stays', function () {
  var theirs = draft('H', 'zero, A', { editedAt: 800 });
  var done = marked('H', 'zero', { finished: true }, { editedAt: 5 });
  var both = join([theirs], [done], [H0]).docs; // the other window keeps its words in a draft of their own
  var mine = draft('H', 'zero', { title: 'New', editedAt: 810 });
  var out = join([mine], both, [theirs], { seen: [[H0], [done], [mine]] });
  assert.ok(out.docs.some(function (d) { return d.blocks[1].variants[0] === 'zero, A'; }));
  assert.ok(out.docs.some(function (d) { return d.title === 'New'; }));
});

test('two windows’ words of one moment are both kept, whichever a third window hears of first', function () {
  var first = draft('H', 'zero, A', { editedAt: 900 });
  var second = draft('H', 'zero', { title: 'New', editedAt: 901 });
  [[first, second], [second, first]].forEach(function (order) {
    var out = join([order[0]], [order[1]], [order[0]], { seen: [[H0]] });
    assert.deepEqual(out.docs.map(function (d) { return [d.title, d.blocks[1].variants[0]]; }).sort(), [['H', 'zero, A'], ['New', 'zero']]);
  });
  // An older one that the later was written on from is no news.
  var on = draft('H', 'zero, A, and on', { editedAt: 920 });
  assert.deepEqual(texts(join([on], [first], [on], { seen: [[H0]] })), ['H: zero, A, and on']);
});

test('marked in two windows at once, both choose the same mark, so neither puts it back for ever', function () {
  var coast = marked('H', 'zero', { folder: 'Coast' }, { updatedAt: 900 });
  var shed = marked('H', 'zero', { folder: 'Shed' }, { updatedAt: 900 });
  function chosen(mine, theirs) { return join([mine], [theirs], [mine], { seen: [[H0], [theirs]] }).docs[0].meta.folder; }
  assert.equal(chosen(coast, shed), chosen(shed, coast));
});

test('a mark or a title that was there before doesn’t show that this window’s words were seen', function () {
  var filed = marked('H', 'zero, C', { folder: 'Coast' }, { updatedAt: 952, editedAt: 952 });
  var mine = draft('H', 'zero, B', { updatedAt: 952, editedAt: 900 });
  var theirs = draft('H', 'zero, A', { updatedAt: 1010, editedAt: 1010 });
  var filedAs = [filed];
  var out = join([mine], [theirs], [mine], { seen: [[H0], filedAs], writes: [{ was: filedAs, now: [mine], at: 952 }] });
  assert.deepEqual(out.docs.map(function (d) { return d.blocks[1].variants[0]; }).sort(), ['zero, A', 'zero, B']);
});

test('what a held draft is to become shares nothing with the page: words typed there since keep their own date', function () {
  var page = draft('H', 'zero');
  var named = draft('H', 'zero', { title: 'New', editedAt: 800 });
  var out = join([page], [named], [H0], { holds: function () { return true; } });
  out.docs[0].blocks[1].variants[0] = 'zero, and typed';
  out.docs[0].editedAt = 3000;
  assert.equal(text(out.waiting.H.draft), 'H: zero');
  var go = join(out.docs, [named], [named], { held: out.waiting }).docs[0];
  assert.deepEqual([go.title, go.blocks[1].variants[0], go.editedAt], ['New', 'zero, and typed', 3000]);
});

test('a title or a paragraph that an earlier version had doesn’t show that words of one moment were seen: both are kept', function () {
  function renamed(words, more) { return draft('H', words, Object.assign({ title: 'New', editedAt: 900 }, more)); }
  function words(out) { return out.docs.map(function (d) { return d.blocks[1].variants[0]; }).sort(); }
  // Renamed first, in any window: both versions have the new title, written on it apart.
  [[renamed('A zero'), renamed('zero B')], [renamed('zero B'), renamed('A zero')], [renamed('zero B', { editedAt: 901 }), renamed('A zero')]].forEach(function (two) {
    assert.deepEqual(words(join([two[0]], [two[1]], [two[0]], { seen: [[H0], [renamed('zero', { editedAt: 5 })]] })), ['A zero', 'zero B']);
  });
  // Renamed here, and that kept apart since: the title both have is the one from before.
  var a = draft('H', 'A zero', { editedAt: 900 });
  var b = draft('H', 'B zero', { editedAt: 900 });
  assert.deepEqual(words(join([a], [b], [a], { seen: [[H0], [renamed('zero')]] })), ['A zero', 'B zero']);
  // A paragraph that came between and is as it was before.
  function two(first, second, at) {
    var doc = draft('H', first, { editedAt: at });
    doc.blocks.push({ id: 'H-2', type: 'p', variants: [second], activeVariant: 0 });
    return doc;
  }
  assert.deepEqual(words(join([two('A', 'end', 900)], [two('B', 'end', 901)], [two('A', 'end', 900)], { seen: [[two('zero', 'end', 5)], [two('zero', 'other', 899)]] })), ['A', 'B']);
});

test('nothing given is changed', function () {
  var ours = [draft('H', 'here')];
  var was = JSON.stringify(ours);
  join(ours, [draft('H', 'there')], [H0]);
  assert.equal(JSON.stringify(ours), was);
});

/* The settings ---------------------------------------------------------------------------------- */

test('settings: only what changed in this window is written over the stored ones; a list changed in both keeps both’s', function () {
  var out = Windows.joinSettings(
    { theme: 'dark', font: 'serif', shelf: [{ t: 'b' }, { t: 'c' }], words: ['x'] },
    { theme: 'light', font: 'serif', shelf: [{ t: 'a' }, { t: 'b' }], words: ['x'] },
    { theme: 'light', font: 'mono', shelf: [{ t: 'd' }, { t: 'a' }, { t: 'b' }], words: ['y', 'x'], added: 1 });
  assert.deepEqual(out, { theme: 'dark', font: 'mono', shelf: [{ t: 'd' }, { t: 'b' }, { t: 'c' }], words: ['y', 'x'], added: 1 }, 'what was put first here stays first');
});

test('settings: a list’s entries are one by their key, so none is kept twice, and one changed in both is this window’s', function () {
  var keys = { words: function (w) { return w.toLowerCase(); }, terms: function (e) { return e.term; } };
  var out = Windows.joinSettings(
    { words: ['very', 'Robust'], terms: [{ term: 'a', gloss: 'there' }, { term: 'b', gloss: 'new' }] },
    { words: ['very'], terms: [{ term: 'a', gloss: '' }, { term: 'b', gloss: '' }] },
    { words: ['very', 'robust', 'just'], terms: [{ term: 'b', gloss: '' }, { term: 'a', gloss: 'here' }] }, keys);
  assert.deepEqual(out, { words: ['very', 'robust', 'just'], terms: [{ term: 'b', gloss: 'new' }, { term: 'a', gloss: 'here' }] });
});

test('settings: a group of fields is joined field by field, and a value that isn’t the same kind is this window’s', function () {
  var out = Windows.joinSettings(
    { ghost: { siteUrl: 'there', proxyUrl: '' }, odd: [1] }, { ghost: { siteUrl: '', proxyUrl: '' }, odd: 'x' }, { ghost: { siteUrl: '', proxyUrl: 'here' }, odd: { a: 1 } });
  assert.deepEqual(out, { ghost: { siteUrl: 'there', proxyUrl: 'here' }, odd: { a: 1 } });
});

test('a list: what was added, changed or taken out on either side, in this side’s order', function () {
  function joined(stored, last, ours) { return Windows.joinList(stored.split(''), last.split(''), ours.split('')).join(''); }
  assert.equal(joined('abc', 'abc', 'cab'), 'cab', 'nothing came: ours, in its order');
  assert.equal(joined('xabyc', 'abc', 'cab'), 'xcaby', 'each entry that came follows the one it followed there');
  assert.equal(joined('bcd', 'abc', 'c'), 'cd', 'taken out on both sides, or on this one alone, it stays out');
  assert.equal(joined('b', 'abc', 'abcd'), 'bd', 'taken out there, it goes here');
  assert.equal(joined('', 'a', ''), '');
  assert.equal(joined('xyz', '', 'n'), 'xyzn');
});
