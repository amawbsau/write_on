/*
 * Write_On focus loop
 * Keeping the keyboard inside a place that covers the page (a dialog, the Board, the drawing
 * place): Tab from its last control goes to its first, Shift+Tab from its first (or from a title
 * before it that only a script can focus) goes to its last. The rule is here; which controls a
 * place has, and which are on screen, is the caller's to say.
 */
(function (root) {
  'use strict';

  /** What Tab can stop on, before asking which are on screen. */
  var TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [contenteditable="true"]:not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

  var FOLLOWS = 4; // Node.DOCUMENT_POSITION_FOLLOWING

  /** Whether `b` comes after `a` in the document. */
  function follows(a, b) {
    return Boolean(a.compareDocumentPosition(b) & FOLLOWS);
  }

  /** Whether the focus is at or before the place's first stop, or not in the place at all. */
  function atStart(place, items, active) {
    return active === items[0] || !place.contains(active) || follows(active, items[0]);
  }

  /** Whether the focus is at or after the place's last stop, or not in the place at all. */
  function atEnd(place, items, active) {
    var last = items[items.length - 1];
    return active === last || !place.contains(active) || (follows(last, active) && !last.contains(active));
  }

  /**
   * Where a Tab press should put the focus to stay in `place`, whose stops on screen are `items` in
   * document order: the other end when the focus is at an end, else null (the browser's own move stays inside).
   */
  function wrap(place, items, active, back) {
    if (!items.length || !active) return null;
    if (back) return atStart(place, items, active) ? items[items.length - 1] : null;
    return atEnd(place, items, active) ? items[0] : null;
  }

  /** Answer a keydown: a Tab that would leave `place` goes round instead. True when it did. */
  function turn(ev, place, items, active) {
    if (ev.key !== 'Tab') return false;
    var to = wrap(place, items, active, ev.shiftKey);
    if (!to) return false;
    ev.preventDefault();
    to.focus();
    return true;
  }

  /** Whether a control is on screen: it has a box, and is not hidden with its box kept. */
  function onScreen(node) {
    return node.getClientRects().length > 0 && node.ownerDocument.defaultView.getComputedStyle(node).visibility !== 'hidden';
  }

  /** Of a group of radio buttons Tab stops only on the chosen one (on each, while none is chosen). */
  function radioStop(node, nodes) {
    if (node.type !== 'radio' || node.checked) return true;
    return !nodes.some(function (other) { return other.type === 'radio' && other.name === node.name && other.checked; });
  }

  /** The place's Tab stops that are on screen, in document order. */
  function stops(place) {
    var nodes = Array.prototype.filter.call(place.querySelectorAll(TABBABLE), onScreen);
    return nodes.filter(function (node) { return radioStop(node, nodes); });
  }

  /** A place's keydown handler's line: keep a Tab inside it. */
  function keep(ev, place) {
    return ev.key === 'Tab' && turn(ev, place, stops(place), place.ownerDocument.activeElement);
  }

  var WriteOnFocusLoop = { TABBABLE: TABBABLE, wrap: wrap, turn: turn, stops: stops, keep: keep };

  root.WriteOnFocusLoop = WriteOnFocusLoop;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFocusLoop;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
