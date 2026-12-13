'use strict';

// Clear writing and marketing, slice CM8 (issue #42): channel previews. Where the draft gets cut
// off on the LinkedIn feed's "see more" fold, in an email inbox row (subject and preview text), in
// a search result (title about 60 characters, description about 155) and in the Ghost excerpt
// (Ghost takes up to 300). Counts only: nothing is fetched.
var test = require('node:test');
var assert = require('node:assert/strict');
var Preview = require('../src/channel-preview.js');

function words(n) {
  var out = [];
  for (var i = 0; i < n; i += 1) out.push('word' + (i % 10));
  return out.join(' ');
}

function part(result, channel, id) {
  var c = result.channels.filter(function (x) { return x.id === channel; })[0];
  return c.parts.filter(function (p) { return p.id === id; })[0];
}

test('the limits are the ones the brief names', function () {
  assert.deepEqual(Preview.LIMITS, {
    linkedinChars: 210, linkedinLines: 3, subject: 60, inboxPreview: 90,
    searchTitle: 60, searchDescription: 155, ghostExcerpt: 300
  });
});

test('length counts characters, not UTF-16 units, so an emoji is one', function () {
  assert.equal(Preview.length('Passivhaus'), 10);
  assert.equal(Preview.length('Warm 🏠'), 6);
  assert.equal(Preview.length(''), 0);
  assert.equal(Preview.length(null), 0);
});

test('a line that fits is shown whole and counted', function () {
  assert.deepEqual(Preview.cut('A warm, quiet home', 60), {
    shown: 'A warm, quiet home', count: 18, limit: 60, cut: false, empty: false
  });
});

test('runs of space and line breaks are one space in a single-line place', function () {
  assert.equal(Preview.cut('  A warm\n\n quiet   home ', 60).shown, 'A warm quiet home');
});

test('a long line is cut at the last word before the limit, with an ellipsis', function () {
  var text = 'Our Passivhaus retrofit kept a Victorian terrace warm all winter on a fraction of the old bills';
  var c = Preview.cut(text, 60);
  assert.equal(c.cut, true);
  assert.equal(c.count, Preview.length(text));
  assert.equal(c.shown, 'Our Passivhaus retrofit kept a Victorian terrace warm all…');
  assert.ok(Preview.length(c.shown) <= 61);
});

test('one very long word is cut at the limit itself', function () {
  var c = Preview.cut('x'.repeat(100), 60);
  assert.equal(c.shown, 'x'.repeat(60) + '…');
  assert.equal(c.cut, true);
});

test('an empty line is empty', function () {
  assert.deepEqual(Preview.cut('   ', 60), { shown: '', count: 0, limit: 60, cut: false, empty: true });
});

test('the LinkedIn fold falls after three lines, blank lines included', function () {
  var post = 'First line.\n\nSecond paragraph.\n\nThird paragraph, below the fold.';
  var f = Preview.linkedinFold(post);
  assert.equal(f.shown, 'First line.\n\nSecond paragraph.…');
  assert.equal(f.cut, true);
  assert.equal(f.count, Preview.length('First line.\n\nSecond paragraph.'));
  assert.equal(f.total, Preview.length(post));
  assert.equal(f.limit, 210);
});

test('the LinkedIn fold falls at about 210 characters inside a long first paragraph', function () {
  var post = words(60);
  var f = Preview.linkedinFold(post);
  assert.equal(f.cut, true);
  assert.ok(f.count <= 210 && f.count > 180, 'cut near 210: ' + f.count);
  assert.equal(f.shown, post.slice(0, f.count) + '…');
});

test('a short post shows whole above the fold', function () {
  var f = Preview.linkedinFold('One line.\nTwo lines.\r\nThree lines.');
  assert.deepEqual(f, {
    shown: 'One line.\nTwo lines.\nThree lines.', count: 33, total: 33, limit: 210, cut: false, empty: false
  });
});

test('an empty post is empty', function () {
  assert.equal(Preview.linkedinFold('').empty, true);
  assert.equal(Preview.linkedinFold(undefined).cut, false);
});

test('the opening is the first paragraphs’ text, enough for every preview', function () {
  var paras = [{ text: 'First.' }, { text: '' }, { text: 'Second.' }];
  assert.equal(Preview.opening(paras), 'First. Second.');
  var many = [];
  for (var i = 0; i < 20; i += 1) many.push({ text: words(20) });
  var o = Preview.opening(many);
  assert.ok(Preview.length(o) >= 400 && Preview.length(o) < 1000, 'stops once there is enough');
  assert.equal(Preview.opening(null), '');
});

test('previews build each channel from the title, excerpt, post and opening', function () {
  var r = Preview.previews({
    title: 'How we kept a Victorian terrace warm on a fraction of the old heating bills',
    excerpt: '',
    linkedin: 'Short post.',
    opening: 'The terrace was cold and damp. ' + words(40)
  });
  assert.deepEqual(r.channels.map(function (c) { return c.id; }), ['linkedin', 'email', 'search', 'ghost']);
  assert.deepEqual(r.channels.map(function (c) { return c.label; }), [
    'LinkedIn feed', 'Email inbox', 'Search result', 'Ghost excerpt'
  ]);
  var subject = part(r, 'email', 'subject');
  assert.equal(subject.limit, 60);
  assert.equal(subject.cut, true);
  assert.equal(part(r, 'email', 'preview').limit, 90);
  assert.match(part(r, 'email', 'preview').shown, /^The terrace was cold and damp\./);
  assert.equal(part(r, 'search', 'title').limit, 60);
  assert.equal(part(r, 'search', 'description').limit, 155);
  assert.equal(part(r, 'search', 'description').from, 'opening');
  assert.equal(part(r, 'linkedin', 'fold').cut, false);
  var ghost = part(r, 'ghost', 'excerpt');
  assert.equal(ghost.from, 'opening');
  assert.equal(ghost.limit, 300);
  assert.equal(r.oneThing, '');
});

test('a written excerpt is the search description, inbox preview and Ghost excerpt', function () {
  var r = Preview.previews({ title: 'T', excerpt: 'A warm home for less.', linkedin: '', opening: 'Opening text.' });
  assert.equal(part(r, 'search', 'description').shown, 'A warm home for less.');
  assert.equal(part(r, 'search', 'description').from, 'excerpt');
  assert.equal(part(r, 'email', 'preview').shown, 'A warm home for less.');
  assert.equal(part(r, 'ghost', 'excerpt').from, 'excerpt');
});

test('an excerpt over 300 characters is too long for Ghost', function () {
  var r = Preview.previews({ title: 'T', excerpt: 'x '.repeat(170), linkedin: '', opening: '' });
  var ghost = part(r, 'ghost', 'excerpt');
  assert.equal(ghost.over, true);
  assert.match(Preview.note(ghost), /^339 characters: Ghost takes up to 300, so it won’t save this excerpt$/);
});

test('the brief’s one thing comes with the previews, to set them against', function () {
  var r = Preview.previews({ title: 'T', brief: { oneThing: '  A Passivhaus retrofit pays back.  ' } });
  assert.equal(r.oneThing, 'A Passivhaus retrofit pays back.');
  assert.equal(Preview.previews({ brief: null }).oneThing, '');
  assert.equal(Preview.previews().channels.length, 4);
});

test('each part’s note says its count against its limit', function () {
  assert.equal(Preview.note({ count: 0, limit: 60, empty: true, cut: false }), 'Empty');
  assert.equal(Preview.note({ count: 0, limit: 300, empty: true, cut: false, from: 'opening' }),
    'Empty: write an opening or an excerpt');
  assert.equal(Preview.note({ count: 48, limit: 60, cut: false }), '48 of about 60 characters: shown whole');
  assert.equal(Preview.note({ count: 82, limit: 60, cut: true }), '82 characters: cut after about 60');
  assert.equal(Preview.note({ count: 120, limit: 300, cut: false, from: 'opening' }),
    'No excerpt: Ghost uses the opening, 120 of up to 300 characters');
  assert.equal(Preview.note({ count: 900, limit: 300, cut: true, from: 'opening' }),
    'No excerpt: Ghost uses the opening, cut after about 300');
  assert.equal(Preview.note({ id: 'fold', count: 33, total: 33, limit: 210, cut: false }),
    '33 characters, all above “see more”');
  assert.equal(Preview.note({ id: 'fold', count: 180, total: 640, limit: 210, cut: true }),
    '180 of 640 characters above “see more”');
});
