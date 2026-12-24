'use strict';

// The page's rules for the keyboard and a screen reader (review of 23 December 2026, ED-07, ED-08,
// ED-09; ADR 0062): where a key moves among a row of choices, a handle's name, a heading's level.
var test = require('node:test');
var assert = require('node:assert/strict');
var Keys = require('../src/page-keys.js');

test('a radio group: Right and Down go on, Left and Up go back, both wrap; Home and End go to the ends', function () {
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'ArrowRight', 0, 3), 1);
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'ArrowDown', 2, 3), 0, 'past the last is the first');
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'ArrowLeft', 0, 3), 2, 'before the first is the last');
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'ArrowUp', 2, 3), 1);
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'Home', 2, 3), 0);
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'End', 0, 3), 2);
});

test('any other key moves nothing, and nor does a key with nothing to move among', function () {
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'a', 0, 3), -1);
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'toString', 0, 3), -1, 'a key is not looked up on Object');
  assert.equal(Keys.stepFor(Keys.RADIO_KEYS, 'ArrowRight', 0, 0), -1);
  assert.equal(Keys.stepFor(Keys.MENU_KEYS, 'ArrowRight', 0, 3), -1, 'a menu is walked by Up and Down only');
});

test('a menu: Down from nothing focused is its first item, Up its last', function () {
  assert.equal(Keys.stepFor(Keys.MENU_KEYS, 'ArrowDown', -1, 4), 0);
  assert.equal(Keys.stepFor(Keys.MENU_KEYS, 'ArrowUp', 0, 4), 3);
  assert.equal(Keys.stepFor(Keys.MENU_KEYS, 'End', 1, 4), 3);
});

test('a handle is named for the paragraph it acts on, and for its takes when it has them', function () {
  assert.equal(Keys.handleName('Paragraph', 3, 1, 1), 'Actions for paragraph 3');
  assert.equal(Keys.handleName('Heading', 1, 1, 1), 'Actions for heading 1');
  assert.equal(Keys.handleName('Paragraph', 4, 2, 3), 'Takes of paragraph 4: 2 of 3 showing');
});

test('a heading block has its level; nothing else has one', function () {
  assert.equal(Keys.headingLevel('h1'), 1);
  assert.equal(Keys.headingLevel('h6'), 6);
  assert.equal(Keys.headingLevel('p'), 0);
  assert.equal(Keys.headingLevel('hr'), 0);
  assert.equal(Keys.headingLevel(null), 0);
});
