'use strict';

// The rules of Cut, Copy and Paste (src/clips.js, docs/adr/0089).
var test = require('node:test');
var assert = require('node:assert/strict');
var Clips = require('../src/clips.js');

test('the clipboard holds the same words however a browser or a system writes their spaces', function () {
  assert.ok(Clips.same('One\u00a0two\u200B\nthree ', 'One two\r\nthree'));
  assert.ok(Clips.same('\u{1D465}\n2', 'x\n2'), 'maths letters are copied as plain ones');
  assert.ok(!Clips.same('One two', 'One too'));
});

test('other takes and ghosted text are what the words alone don\'t hold', function () {
  function block(more) { return Object.assign({ type: 'p', variants: ['One [two](https://example.com/) ^[Aside.]'], activeVariant: 0 }, more); }
  assert.equal(Clips.blocksHoldMore([block()]), false);
  assert.equal(Clips.blocksHoldMore([block(), block({ ghosted: true })]), true);
  assert.equal(Clips.blocksHoldMore([block({ variants: ['One', 'Two'] })]), true);
  assert.equal(Clips.blocksHoldMore([block({ variants: ['One {two || too}'] })]), true);
  assert.equal(Clips.blocksHoldMore([block({ variants: ['One {~~two~~}'] })]), true);
  assert.equal(Clips.blocksHoldMore([block({ type: 'code', variants: ['{two || too}'] })]), false);
});

test('linked takes pasted beside others of their number get one of their own', function () {
  var pair = '{#1:a || b} {#1:c || d}';
  assert.equal(Clips.ownGroups(pair, 'One {x || y}.', null), pair, 'none linked there');
  assert.equal(Clips.ownGroups(pair, 'One ' + pair + ' {#2:x || y}.', null), '{#3:a || b} {#3:c || d}', 'linked to each other, and to no other');
  assert.equal(Clips.ownGroups('{#1:a || b} {#2:c || d}', '{#1:x || y}', null), '{#3:a || b} {#2:c || d}');
  assert.equal(Clips.ownGroups('One', pair, null), 'One');
});

test('a linked take put back where it was cut stays linked; a second copy of it doesn\'t', function () {
  var left = 'One {#1:c || d}.';
  assert.equal(Clips.ownGroups('{#1:a || b}', left, left), '{#1:a || b}');
  assert.equal(Clips.ownGroups('{#1:a || b}', 'One {#1:a || b} {#1:c || d}.', left), '{#2:a || b}', 'Undo, or a paste, has put it back already');
});

test('the pictures words show are found by their ids, and copied', function () {
  var images = { a: { dataUri: 'x' }, b: { dataUri: 'y' } };
  var found = Clips.pictures([{ variants: ['One ![Cap](wo-img://a) ![Gone](wo-img://c)'] }], images);
  assert.deepEqual(found, { a: { dataUri: 'x' } });
  assert.notEqual(found.a, images.a);
  assert.deepEqual(Clips.pictures(['![](wo-img://a)'], null), {});
});

test('a picture with no words round it is known by the page\'s own HTML of it, and no other', function () {
  var md = '![Cap](wo-img://a)';
  assert.equal(Clips.samePictures(md, '<span class="wo-inline-image" data-img-src="wo-img%3A%2F%2Fa"><img></span>'), true);
  assert.equal(Clips.samePictures(md, '<span class="wo-inline-image" data-img-src="wo-img%3A%2F%2Fb"><img></span>'), false);
  assert.equal(Clips.samePictures('One', '<b>One</b>'), false);
});

test('a picture on the clipboard is only of words when the words beside it say more than which picture it is', function () {
  assert.equal(Clips.wordsWithPicture('Boat\tTide\r\nGull\tlow', 'Boat Tide Gull low', ['image.png']), true, 'a spreadsheet\'s cells');
  assert.equal(Clips.wordsWithPicture('Gulls wait', null, ['image.png']), true, 'and as text alone');
  assert.equal(Clips.wordsWithPicture('', '', ['image.png']), false, 'Copy image: an img with no words');
  assert.equal(Clips.wordsWithPicture('https://example.com/a.png', '', ['image.png']), false, 'with its address as text');
  assert.equal(Clips.wordsWithPicture('https://example.com/a.png', null, ['image.png']), false, 'or its address alone');
  assert.equal(Clips.wordsWithPicture('gull one.png\rtern', null, ['gull one.png', 'tern.jpg']), false, 'files copied by name');
  assert.equal(Clips.wordsWithPicture('gull one.png\rtern notes', null, ['gull one.png', 'tern.jpg']), true);
  assert.equal(Clips.wordsWithPicture(' \r\n', 'x', ['image.png']), false, 'no text for a paste to put in');
  assert.equal(Clips.wordsWithPicture('', null, ['image.png']), false);
});
