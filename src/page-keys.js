/*
 * Write_On page keys
 * The rules of the page for the keyboard and a screen reader (review of 23 December 2026, ED-07,
 * ED-08; docs/adr/0062): where an arrow, Home or End moves among a row of choices, and what a
 * paragraph's handle is called. The page's part is src/page-keys-ui.js.
 */
(function (root) {
  'use strict';

  /** A radio group's keys: Left and Up go back, Right and Down go on, Home and End go to the ends. */
  var RADIO_KEYS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'first', End: 'last' };
  /** A menu's keys: Up and Down, Home and End. */
  var MENU_KEYS = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' };

  /** The place `key` moves to from `at` among `count`, wrapping at both ends; -1 when the key moves nothing. */
  function stepFor(keys, key, at, count) {
    var move = Object.prototype.hasOwnProperty.call(keys, key) ? keys[key] : 0;
    if (!move || !count) return -1;
    if (move === 'first') return 0;
    if (move === 'last') return count - 1;
    return (at + move + count) % count;
  }

  /**
   * What a handle is called: by the paragraph it acts on ("Actions for paragraph 3"), and by its
   * takes when it has them, as a press then opens those.
   */
  function handleName(kind, position, showing, takes) {
    var what = String(kind).toLowerCase() + ' ' + position;
    return takes > 1 ? 'Takes of ' + what + ': ' + showing + ' of ' + takes + ' showing' : 'Actions for ' + what;
  }

  /** The level of a heading block's type ('h2' is 2); 0 for any other block. */
  function headingLevel(type) {
    var level = /^h([1-6])$/.exec(String(type || ''));
    return level ? Number(level[1]) : 0;
  }

  var WriteOnPageKeys = { RADIO_KEYS: RADIO_KEYS, MENU_KEYS: MENU_KEYS, stepFor: stepFor, handleName: handleName, headingLevel: headingLevel };

  root.WriteOnPageKeys = WriteOnPageKeys;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPageKeys;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
