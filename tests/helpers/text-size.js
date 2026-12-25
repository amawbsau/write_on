'use strict';

// Measuring a place at the three text sizes (stream #259: F6, then Q2). A place that is open is
// measured at 19, 21 and 23 px of page text without closing it: its words are 1 px and then 2 px
// larger, never smaller; at the largest nothing leaves its place or the window (a control past the
// window's foot can be scrolled to), nothing scrolls sideways, no control's words wrap that did not wrap before, and by touch no control is smaller
// to press than it was. Used by tests/december-f6.journey.test.js, which walks the places, and by
// the journeys of places only the hosted app has.
var assert = require('node:assert/strict');

/** The page's text size, set as Settings › Appearance sets it, with whatever is open left open. */
function textSize(page, px) {
  return page.evaluate(function (size) {
    var input = document.getElementById('settingFontSize');
    input.value = String(size);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return getComputedStyle(document.documentElement).getPropertyValue('--wo-chrome-step').trim();
  }, px);
}

/**
 * A place as drawn: every element in it that shows words of its own (its size, by a path that is
 * the same at every text size), every control (its box), and whether the place scrolls sideways or
 * leaves the window.
 */
function look(page, selector) {
  return page.evaluate(function (sel) {
    var root = document.querySelector(sel);
    var box = root.getBoundingClientRect();
    function seen(n) { return n.getClientRects().length > 0 && n.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }); }
    function path(n) {
      var parts = [];
      for (var at = n; at && at !== root; at = at.parentElement) {
        parts.unshift(at.id ? '#' + at.id : at.tagName.toLowerCase() + ':' + Array.prototype.indexOf.call(at.parentElement.children, at));
        if (at.id) break;
      }
      return parts.join('>');
    }
    function ownWords(n) {
      return Array.prototype.some.call(n.childNodes, function (c) { return c.nodeType === 3 && /[A-Za-z]{2}/.test(c.nodeValue); });
    }
    // Not words that follow the chrome: the page's own text shown as a sample or in the skim, and glyphs drawn as letters.
    var NOT_CHROME = '.wo-size-sample, .wo-marker-sample, .wo-typeface-sample, .wo-typeface-note, .wo-blind-prose, .wo-skim-title, .wo-skim-go, .wo-icon-btn, .wo-icon-btn-sm, svg, option, .wo-sr-only, .wo-visually-hidden';
    /** How many lines a control's words are on. */
    function lines(n) {
      var range = document.createRange();
      range.selectNodeContents(n);
      var tops = {};
      Array.prototype.forEach.call(range.getClientRects(), function (r) { if (r.width > 0) tops[Math.round(r.top / 4)] = true; });
      return Object.keys(tops).length;
    }
    /** Whether a control's words reach past its box. */
    function wider(n, box) {
      var range = document.createRange();
      range.selectNodeContents(n);
      return Array.prototype.some.call(range.getClientRects(), function (r) { return r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1); });
    }
    var words = {};
    var fields = {};
    var controls = {};
    Array.prototype.forEach.call(root.querySelectorAll('*'), function (n) {
      if (!seen(n) || n.closest(NOT_CHROME)) return;
      var cs = getComputedStyle(n);
      var typed = /^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) && !/^(checkbox|radio|range|color|file)$/.test(n.type);
      if (ownWords(n) || typed) words[path(n)] = parseFloat(cs.fontSize);
      if (typed) fields[path(n)] = true;
      if (/^(BUTTON|SELECT|SUMMARY|A)$/.test(n.tagName) || typed || n.getAttribute('role') === 'menuitem') {
        var r = n.getBoundingClientRect();
        var clips = cs.textOverflow === 'ellipsis' || cs.overflowX !== 'visible';
        controls[path(n)] = {
          w: r.width, h: r.height, left: r.left, right: r.right, rows: n.tagName === 'TEXTAREA' || lines(n) > 2, // rows of text (a field, a card of several lines): taller with it, not wrapped
          spills: !clips && ownWords(n) && wider(n, r), // its words, not a larger target drawn round it
          // Past the top or the foot of the window with nothing to scroll it back by.
          cut: (r.top < -1 || r.bottom > innerHeight + 1) && !(function () { for (var p = n.parentElement; p; p = p.parentElement) { if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return true; } return document.documentElement.scrollHeight > innerHeight + 1 && !n.closest('[aria-modal="true"]') && (function () { for (var q = n; q; q = q.parentElement) { if (getComputedStyle(q).position === 'fixed') return false; } return true; })(); })(),
          scroller: (function () { for (var p = n.parentElement; p && p !== root.parentElement; p = p.parentElement) { if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; })()
        };
      }
    });
    var sideways = [];
    Array.prototype.forEach.call([root].concat(Array.prototype.slice.call(root.querySelectorAll('*'))), function (n) {
      if (!seen(n)) return;
      var cs = getComputedStyle(n);
      if (/auto|scroll/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1 && !/^(TEXTAREA|INPUT|PRE)$/.test(n.tagName) && !n.closest('pre, .wo-code-box, [data-scrolls-sideways]')) sideways.push(n === root ? sel : path(n));
    });
    return {
      words: words,
      fields: fields,
      controls: controls,
      sideways: sideways,
      box: { left: box.left, right: box.right, width: box.width },
      windowScrolls: document.documentElement.scrollWidth > innerWidth + 1,
      midnight: document.documentElement.getAttribute('data-theme') === 'jason-midnight',
      vw: innerWidth
    };
  }, selector);
}

/**
 * Measure a place that is open at 19, 21 and 23 px of page text and say what is wrong with it;
 * an empty list is a place that took the step and held. `touch` asks that nothing is smaller to press.
 */
async function wrongWith(page, name, selector, touch) {
  var wrong = [];
  assert.equal(await textSize(page, 19), '0px');
  var usual = await look(page, selector);
  assert.equal(await textSize(page, 21), '1px');
  var middle = await look(page, selector);
  assert.equal(await textSize(page, 23), '2px');
  var large = await look(page, selector);
  var paths = Object.keys(usual.words);
  assert.ok(paths.length > 0, name + ' shows words');
  if (process.env.F6_DEBUG) console.log(name, paths.length, 'words,', Object.keys(large.controls).length, 'controls');
  paths.forEach(function (p) {
    if (!(p in large.words) || !(p in middle.words)) return; // drawn again with other words
    var by = [middle.words[p] - usual.words[p], large.words[p] - usual.words[p]].map(function (d) { return Math.round(d * 10) / 10; });
    // By touch a field is 16 px, the least iOS leaves unzoomed: already larger than the words by it, it stays (as the title does, P7).
    if (touch && usual.fields[p] && usual.words[p] === 16 && by[1] === 0) return;
    // Midnight blue's own sizes are drawn at 20 px of page text, a step up already: they hold, then grow by one.
    if (usual.midnight && by[0] === 0 && by[1] === 1) return;
    if (by[0] !== 1 || by[1] !== 2) wrong.push(p + ' grows by ' + by.join(' and ') + ' from ' + usual.words[p]);
  });
  Object.keys(large.controls).forEach(function (p) {
    var c = large.controls[p];
    var was = usual.controls[p];
    if (c.spills) wrong.push(p + ' spills its words' + (process.env.F6_DEBUG && was ? ' [19: ' + was.spills + ']' : ''));
    if (!c.scroller && (c.left < large.box.left - 1 || c.right > large.box.right + 1)) wrong.push(p + ' leaves the place: ' + Math.round(c.left) + ' to ' + Math.round(c.right) + ' in ' + Math.round(large.box.left) + ' to ' + Math.round(large.box.right) + (process.env.F6_DEBUG && was ? ' [19: ' + Math.round(was.left) + ' to ' + Math.round(was.right) + ']' : ''));
    if (c.cut) wrong.push(p + ' is past the window\'s edge and cannot be scrolled to' + (process.env.F6_DEBUG && was ? ' [19: ' + was.cut + ']' : ''));
    if (!was) return;
    // A line more is 15 px or so: a control that was one line stays one line.
    if (!c.rows && !was.rows && c.h > was.h + 9) wrong.push(p + ' wraps: ' + Math.round(was.h) + ' px tall, now ' + Math.round(c.h));
    if (touch && (c.h < was.h - 0.5 || c.w < Math.min(was.w, 44) - 0.5)) wrong.push(p + ' is smaller to press: ' + [was.w, was.h, c.w, c.h].map(Math.round).join(' '));
  });
  large.sideways.forEach(function (p) { wrong.push(p + ' scrolls sideways' + (process.env.F6_DEBUG ? ' [19: ' + (usual.sideways.indexOf(p) !== -1) + ']' : '')); });
  if (large.box.left < -1 || large.box.right > large.vw + 1) wrong.push('the place leaves the window: ' + Math.round(large.box.left) + ' to ' + Math.round(large.box.right));
  if (large.windowScrolls) wrong.push('the window scrolls sideways');
  return wrong.map(function (w) { return name + ': ' + w; });
}

/** wrongWith for a journey of its own: the place measured, then the text size put back as it was. */
async function heldAtLargest(page, name, selector, touch) {
  var was = await page.evaluate(function () { return document.getElementById('settingFontSize').value; });
  var wrong = await wrongWith(page, name, selector, touch);
  await textSize(page, Number(was));
  return wrong;
}

module.exports = { textSize: textSize, look: look, wrongWith: wrongWith, heldAtLargest: heldAtLargest };
