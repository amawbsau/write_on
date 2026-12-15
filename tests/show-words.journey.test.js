'use strict';

// "Show me" marks the repeated words (slice U8, issue #21), in real Chromium: from the Lab's own
// card, B at desktop width in all five themes (each fill over its word, a circle round it, the
// bracket and the note in the margin left of the text, clear of it and on screen, in Caveat), A on
// a phone and on an iPad with the Lab open, a used-often word marked across paragraphs, the marks
// following a resize and gone after a few seconds. Which words and what clears them: jsdom
// (tests/show-words.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var OPENER = ['Writing rarely moves in a straight line. You test two openings and keep the stronger. You fade a doubtful line rather than cut it.',
  'Most drafts get better by small turns, a word here and a line there, until the piece says what it meant to say.'];
var HARBOUR = ['The boats came in late to the harbour, and the tide was already turning against them.',
  'Nobody waited on the quay. The harbour lights were out, and the gulls had gone to roost.',
  'By morning the harbour was full again, and the boats rode at their moorings as if nothing had happened.'];

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The app in theme at viewport on a new draft of texts, the Lab open with Rhythm and Used often on. */
async function openDraft(theme, viewport, texts, device) {
  var context = await browser.newContext(Object.assign({ viewport: viewport }, device || {}));
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function (list) {
    var App = window.WriteOnApp;
    App.createNewDraft();
    var doc = App.getDoc();
    doc.blocks[1].variants[0] = list[0];
    list.slice(1).forEach(function (t) { doc.blocks.push(window.WriteOnCore.createBlock('p', [t])); });
    App.switchDraft(doc.id);
    App.toggleLabDrawer(true);
    ['craftCadenceToggle', 'craftRepeatsToggle'].forEach(function (id) {
      var box = document.getElementById(id);
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, texts);
  await page.evaluate(function () { return document.fonts.ready; });
  return { context: context, page: page, errors: errors };
}

/** Click Show me on the Lab's card whose text matches. */
async function showMe(page, cardText) {
  var card = page.locator('#labFindingsList > *').filter({ hasText: cardText }).first();
  await card.getByRole('button', { name: 'Show me' }).click();
}

/** What is drawn, in viewport px, with the marked words' own rects to compare against. */
function lookAtMarks(page, words) {
  return page.evaluate(function (w) {
    function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 4).map(Number); }
    function lum(c) {
      return rgb(c).slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function rect(n) { var r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
    var wordRects = [];
    document.querySelectorAll('#editorContainer .wo-editable').forEach(function (ed) {
      var walker = document.createTreeWalker(ed, 4);
      while (walker.nextNode()) {
        var node = walker.currentNode;
        var re = new RegExp('\\b' + w + '\\b', 'gi');
        var m;
        while ((m = re.exec(node.nodeValue))) {
          var range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          wordRects.push(rect(range));
        }
      }
    });
    var box = document.getElementById('shownWords');
    var note = box.querySelector('.wo-shown-note');
    var fill = box.querySelector('.wo-shown-fill');
    var page = getComputedStyle(document.getElementById('pageContainer')).backgroundColor;
    return {
      layout: box.getAttribute('data-layout'),
      words: wordRects,
      fills: Array.prototype.map.call(box.querySelectorAll('.wo-shown-fill'), rect),
      circles: Array.prototype.map.call(box.querySelectorAll('.wo-shown-circle'), rect),
      brackets: Array.prototype.map.call(box.querySelectorAll('.wo-shown-bracket'), rect),
      note: note ? { rect: rect(note), text: note.textContent, font: getComputedStyle(note).fontFamily, contrast: contrast(getComputedStyle(note).color, page) } : null,
      fillColour: fill ? getComputedStyle(fill).fill : null,
      textLeft: document.querySelector('#editorContainer .wo-editable').getBoundingClientRect().left,
      gutterLeft: Array.prototype.reduce.call(document.querySelectorAll('#editorContainer .wo-block-gutter > *, #editorContainer .wo-list-marker'), function (left, part) {
        var r = part.getBoundingClientRect();
        return r.width > 0 ? Math.min(left, r.left) : left;
      }, document.querySelector('#editorContainer .wo-editable').getBoundingClientRect().left),
      bracketPaths: Array.prototype.map.call(box.querySelectorAll('.wo-shown-bracket'), function (p) { return p.getAttribute('d'); }),
      pulsed: document.querySelectorAll('.wo-block.is-pulse').length,
      scrollWidth: document.documentElement.scrollWidth,
      width: document.documentElement.clientWidth
    };
  }, words);
}

function covers(outer, inner, slack) {
  return outer.left <= inner.left + slack && outer.right >= inner.right - slack &&
    outer.top <= inner.top + slack && outer.bottom >= inner.bottom - slack;
}

function assertFillsOnWords(m, where) {
  assert.equal(m.fills.length, m.words.length, where + 'a fill a word');
  m.words.forEach(function (w, i) {
    assert.ok(covers(m.fills[i], w, 1), where + 'fill ' + i + ' lies on its word: ' + JSON.stringify([m.fills[i], w]));
  });
  assert.ok(m.fillColour && !/none|rgba\(0, 0, 0, 0\)/.test(m.fillColour), where + 'the fill is coloured: ' + m.fillColour);
}

test('at desktop width, in all five themes, Show me on a repeated opener draws B: fills, circles, a bracket and a note in the margin', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var where = THEMES[t] + ': ';
    var s = await openDraft(THEMES[t], { width: 1280, height: 860 }, OPENER);
    try {
      await showMe(s.page, 'opens 2 sentences');
      var m = await lookAtMarks(s.page, 'You');
      assert.equal(m.layout, 'B', where + 'B with the room');
      assertFillsOnWords(m, where);
      assert.equal(m.circles.length, 2, where + 'a circle a word');
      m.circles.forEach(function (c, i) { assert.ok(covers(c, m.words[i], 0), where + 'circle ' + i + ' goes round its word'); });
      assert.equal(m.brackets.length, 1, where + 'one bracket');
      var b = m.brackets[0];
      assert.ok(b.right < m.textLeft, where + 'the bracket is left of the text');
      assert.ok(/Q/.test(m.bracketPaths[0]) && !/C/.test(m.bracketPaths[0]), where + 'the margin notes\' wavy rule (U18): ' + m.bracketPaths[0]);
      assert.ok(b.right <= m.gutterLeft - 6, where + 'the rule is clear of the handle, the takes counter and bullets: ' + b.right + ' vs ' + m.gutterLeft);
      assert.ok(b.top <= m.words[0].top + 1 && b.bottom >= m.words[1].bottom - 1, where + 'the bracket joins both lines');
      assert.equal(m.note.text, '“You…” twice');
      assert.match(m.note.font, /Caveat/, where + 'the note is in Caveat');
      assert.ok(m.note.rect.right <= b.left, where + 'the note is before the bracket');
      assert.ok(m.note.rect.left >= 0, where + 'the note is on screen');
      assert.ok(m.note.rect.top <= b.top + 4 && m.note.rect.bottom >= b.top, where + 'the note is by the first marked line');
      assert.ok(m.note.contrast >= 3, where + 'the note is 3:1 against the page: ' + m.note.contrast.toFixed(2));
      assert.equal(m.pulsed, 0, where + 'no paragraph pulse');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
});

// U8 follow-up (slice U7): the note was capped at the room less 34 px but ends 36 px left of the
// text, so at its widest it started 2 px off the page. It reaches that width while Caveat is still
// loading (outside Midnight the note is the first thing in Caveat), which made the test above fail
// now and then. A note at its widest, here forced by a wide face, stays on the page, or the marks
// fall back to A.
test('a note too wide for the margin is never drawn off the page: it fits, or the marks are A', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var where = THEMES[t] + ': ';
    var s = await openDraft(THEMES[t], { width: 1280, height: 860 }, OPENER);
    try {
      await s.page.addStyleTag({ content: '.wo-shown-note { font-family: monospace !important; font-size: 30px !important; }' });
      await showMe(s.page, 'opens 2 sentences');
      var m = await lookAtMarks(s.page, 'You');
      var pageLeft = await s.page.evaluate(function () { return Math.max(0, document.getElementById('pageContainer').getBoundingClientRect().left); });
      if (m.layout === 'B') {
        assert.ok(m.note.rect.left >= pageLeft - 0.5, where + 'the note is on the page: ' + m.note.rect.left + ' from ' + pageLeft);
      } else {
        assert.equal(m.layout, 'A', where + 'A when the note has no room');
        assert.equal(m.note, null, where + 'and no note');
      }
      assertFillsOnWords(m, where);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
});

test('a word used often is marked in each paragraph, B, and the marks follow a resize to A', async function () {
  var s = await openDraft('light', { width: 1280, height: 860 }, HARBOUR);
  try {
    await showMe(s.page, '“harbour”');
    var m = await lookAtMarks(s.page, 'harbour');
    assert.equal(m.layout, 'B');
    assertFillsOnWords(m, '');
    assert.equal(m.brackets.length, 3, 'a bracket a paragraph');
    assert.equal(m.note.text, '“harbour” 3 times');
    await s.page.setViewportSize({ width: 820, height: 860 });
    await s.page.waitForTimeout(150);
    m = await lookAtMarks(s.page, 'harbour');
    assert.equal(m.layout, 'A', 'the Lab open at 820 px leaves no room for B');
    assertFillsOnWords(m, 'after the resize: ');
    assert.equal(m.note, null);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, Show me draws A, on screen, without scrolling the page sideways; the marks go after a few seconds', async function () {
  var s = await openDraft('jason-midnight', { width: 390, height: 844 }, OPENER, { hasTouch: true, isMobile: true });
  try {
    await s.page.evaluate(function () {
      window.WriteOnApp.toggleLabDrawer(false);
      window.WriteOnApp.showLabFinding({ kind: 'opener', matches: ['You'], blockId: window.WriteOnApp.getDoc().blocks[1].id });
    });
    var m = await lookAtMarks(s.page, 'You');
    assert.equal(m.layout, 'A');
    assertFillsOnWords(m, '');
    assert.equal(m.circles.length + m.brackets.length, 0, 'no circles or bracket on a phone');
    m.fills.forEach(function (f) { assert.ok(f.left >= 0 && f.right <= m.width, 'on screen'); });
    assert.ok(m.scrollWidth <= m.width, 'no sideways scroll');
    await s.page.waitForTimeout(markLasts() + 300);
    m = await lookAtMarks(s.page, 'You');
    assert.equal(m.fills.length, 0, 'gone after a few seconds');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on an iPad with the Lab open, A', async function () {
  var s = await openDraft('gwilym-dark', { width: 1024, height: 768 }, OPENER, { hasTouch: true });
  try {
    await showMe(s.page, 'opens 2 sentences');
    var m = await lookAtMarks(s.page, 'You');
    assert.equal(m.layout, 'A');
    assertFillsOnWords(m, '');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

function markLasts() {
  return require('../src/show-words.js').LASTS;
}
