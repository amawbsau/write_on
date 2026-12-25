'use strict';

// F5 of stream #259 (the owner, 24 December 2026: "the draft should have a print stylesheet of its
// own that is finished"), in real Chromium with print media emulated and with page.pdf(). A draft
// that has everything a piece can hold (tests/helpers/print-draft.js) prints as the clean page:
// every page of it, black on white in every theme, at 11 pt on a column a reader can follow, with
// nothing of the app around it; the showing takes only and no ghosts; side notes in the margin;
// headings kept with what follows and figures, tables, quotations and code kept whole; a link's
// address after its words; and the same paper from Write, Edits, Review, Skim and Source, from a
// finished draft, and with the Library, the Lab, Overflow or Settings open.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;
var printDraft = require('./helpers/print-draft.js');

var app = staticPage();

// The paper's width inside the margins the stylesheet asks for (20 mm a side), in CSS pixels, so
// the emulated layout is the printed one.
var PAPER = { A4: { width: 643, height: 971 }, Letter: { width: 665, height: 905 } };
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark'];

async function open(viewport) {
  var context = await app.browser.newContext({ viewport: viewport || PAPER.A4 });
  var page = await context.newPage();
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await printDraft.seed(page);
  return { context: context, page: page, problems: problems };
}

function setUp(page, how) {
  return page.evaluate(function (given) {
    var select = document.getElementById('settingTheme');
    select.value = given.theme || 'light';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    window.WriteOnApp.setViewMode(given.view || 'write');
  }, how || {});
}

/** What print media shows: the words on the page, and every box drawn that is not the piece. */
function onPaper(page) {
  return page.evaluate(function () {
    var editor = document.getElementById('editorContainer');
    function shown(node) { return node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden'; }
    var around = Array.prototype.filter.call(document.body.querySelectorAll('*'), function (node) {
      return shown(node) && !editor.contains(node) && !node.contains(editor);
    }).map(function (node) { return node.id || String(node.className) || node.tagName; });
    var inPiece = Array.prototype.filter.call(editor.querySelectorAll('button, .wo-block-gutter, .wo-spine-controls, .wo-alt-dots, .wo-alt-badge, .wo-para-rail, .wo-ghost, .wo-ghost-gap, .wo-block.is-ghosted'), shown)
      .map(function (node) { return String(node.className); });
    return { words: editor.innerText, around: around, inPiece: inPiece };
  });
}

/** [r, g, b, a] of a computed colour. */
function rgba(value) {
  var parts = (String(value).match(/[\d.]+/g) || []).map(Number);
  return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
}

/** The inks and the fills print media gives the piece and what is behind it. */
function colours(page) {
  return page.evaluate(function () {
    var editor = document.getElementById('editorContainer');
    var inks = {};
    var fills = {};
    Array.prototype.forEach.call(editor.querySelectorAll('*'), function (node) {
      if (!node.getClientRects().length || node.closest('img, svg, .katex')) return;
      var style = getComputedStyle(node);
      if (node.textContent.trim()) inks[style.color + ' opacity ' + style.opacity] = node.className || node.tagName;
      fills[style.backgroundColor] = node.className || node.tagName;
      ['::before', '::after'].forEach(function (pseudo) {
        var drawn = getComputedStyle(node, pseudo);
        if (drawn.content !== 'none' && drawn.content !== 'normal') inks[drawn.color + ' opacity ' + drawn.opacity] = (node.className || node.tagName) + pseudo;
      });
    });
    var behind = [document.documentElement, document.body, document.getElementById('appRoot'), document.getElementById('pageContainer'), document.getElementById('pageView'), editor]
      .map(function (node) { return getComputedStyle(node).backgroundColor; });
    return { inks: inks, fills: fills, behind: behind };
  });
}

function assertBlackOnWhite(seen, theme) {
  Object.keys(seen.inks).forEach(function (ink) {
    var c = rgba(ink);
    assert.ok(Math.max(c[0], c[1], c[2]) <= 80 && c[3] === 1 && / opacity 1$/.test(ink), theme + ': ' + seen.inks[ink] + ' prints in ' + ink);
  });
  Object.keys(seen.fills).concat(seen.behind).forEach(function (fill) {
    var c = rgba(fill);
    assert.ok(c[3] === 0 || Math.min(c[0], c[1], c[2]) === 255, theme + ': a fill of ' + fill + ' (' + (seen.fills[fill] || 'behind the piece') + ')');
  });
}

function styleOf(page, selector, props, pseudo) {
  return page.evaluate(function (given) {
    var node = document.querySelector(given.selector);
    var style = getComputedStyle(node, given.pseudo || null);
    var out = {};
    given.props.forEach(function (prop) { out[prop] = style.getPropertyValue(prop); });
    return out;
  }, { selector: selector, props: props, pseudo: pseudo });
}

/** How many pages a PDF has. */
function pagesOf(pdf) {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
}

test('print media shows the piece and nothing else: one title, the showing takes, no ghosts, no chrome', async function () {
  var s = await open();
  var page = s.page;
  await setUp(page, { view: 'review' });
  await page.emulateMedia({ media: 'print' });
  var paper = await onPaper(page);
  assert.deepEqual(paper.around, [], 'nothing of the app is drawn around the piece');
  assert.deepEqual(paper.inPiece, [], 'no handles, dots, badges or ghosts in the piece');
  assert.equal(paper.words.split('The case for the slow walk').length - 1, 1, 'the title once');
  printDraft.SHOWING.forEach(function (words) { assert.ok(paper.words.indexOf(words) !== -1, 'prints: ' + words); });
  printDraft.GHOSTED.concat(printDraft.NOT_SHOWING, [printDraft.OVERFLOW]).forEach(function (words) {
    assert.equal(paper.words.indexOf(words), -1, 'does not print: ' + words);
  });
  ['Smith & Jones, 2020, p. 12', 'Doe (2019)', 'Ring road', 'Figure 1. The two ends of the walk', 'function worthIt', 'It is solved by walking', 'In short'].forEach(function (words) {
    assert.ok(paper.words.indexOf(words) !== -1, 'prints: ' + words);
  });
  // The whole piece is laid out down the paper: nothing clips it to one screen.
  var flow = await page.evaluate(function () {
    return ['html', 'body', '#appRoot', '.wo-main-shell', '#pageContainer'].map(function (sel) {
      var style = getComputedStyle(document.querySelector(sel));
      return style.overflowY + ' ' + (document.querySelector(sel).scrollHeight > 3000);
    });
  });
  assert.deepEqual(flow, ['visible true', 'visible true', 'visible true', 'visible true', 'visible true']);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('black on white in every theme, whatever the view', async function () {
  var s = await open();
  var page = s.page;
  await page.emulateMedia({ media: 'print' });
  for (var i = 0; i < THEMES.length; i += 1) {
    await setUp(page, { theme: THEMES[i], view: i % 2 ? 'review' : 'edits' });
    assertBlackOnWhite(await colours(page), THEMES[i]);
    assert.equal((await styleOf(page, 'html', ['color-scheme']))['color-scheme'], 'light', THEMES[i]);
  }
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('11 pt on a column a reader can follow, on A4 and on US Letter, with side notes in the margin', async function () {
  for (var name of Object.keys(PAPER)) {
    var s = await open(PAPER[name]);
    var page = s.page;
    await setUp(page, { theme: 'jason-midnight' });
    await page.emulateMedia({ media: 'print' });
    var facts = await page.evaluate(function () {
      var first = document.querySelector('#editorContainer .wo-block[data-type="p"] .wo-editable');
      var style = getComputedStyle(first);
      var probe = document.createElement('span');
      probe.textContent = 'The towpath is narrow there and the water is the colour of tea, and for the length of it';
      first.appendChild(probe);
      var perChar = probe.getBoundingClientRect().width / probe.textContent.length;
      // One line only: the probe may wrap, so measure it unwrapped.
      probe.style.whiteSpace = 'nowrap';
      perChar = probe.getBoundingClientRect().width / probe.textContent.length;
      probe.remove();
      var column = first.getBoundingClientRect();
      var note = document.querySelector('.wo-note-side .wo-note-body').getBoundingClientRect();
      var table = document.querySelector('.wo-table').getBoundingClientRect();
      return {
        size: style.fontSize, leading: parseFloat(style.lineHeight) / parseFloat(style.fontSize),
        measure: Math.round(column.width / perChar),
        noteBesideColumn: note.left >= column.right, noteOnPaper: note.right <= window.innerWidth + 1,
        noteSize: getComputedStyle(document.querySelector('.wo-note-body')).fontSize,
        tableOnPaper: table.right <= window.innerWidth + 1 && table.left >= 0,
        sideways: document.documentElement.scrollWidth > window.innerWidth + 1
      };
    });
    assert.equal(facts.size, '14.6667px', name + ': 11 pt, whatever size the screen is set to');
    assert.ok(facts.leading >= 1.35 && facts.leading <= 1.6, name + ': leading ' + facts.leading);
    assert.ok(facts.measure >= 45 && facts.measure <= 80, name + ': ' + facts.measure + ' characters a line');
    assert.ok(facts.noteBesideColumn && facts.noteOnPaper, name + ': the side note is in the margin, on the paper');
    assert.equal(facts.noteSize, '10.6667px', name + ': notes at 8 pt');
    assert.ok(facts.tableOnPaper, name + ': the table is on the paper');
    assert.equal(facts.sideways, false, name + ': nothing runs off the side');
    assert.deepEqual(s.problems, []);
    await s.context.close();
  }
});

test('headings stay with what follows; figures, tables, quotations and code are not split; lines are not left alone', async function () {
  var s = await open();
  var page = s.page;
  await page.emulateMedia({ media: 'print' });
  for (var level = 1; level <= 6; level += 1) {
    var heading = await styleOf(page, '.wo-block[data-type="h' + level + '"]', ['break-after', 'break-inside']);
    assert.deepEqual(heading, { 'break-after': 'avoid', 'break-inside': 'avoid' }, 'heading ' + level);
  }
  var whole = ['.wo-block[data-type="quote"]', '.wo-editable.wo-code', '.wo-inline-image', '.wo-table tr', '.wo-block[data-type="ul"]'];
  for (var i = 0; i < whole.length; i += 1) {
    assert.equal((await styleOf(page, whole[i], ['break-inside']))['break-inside'], 'avoid', whole[i]);
  }
  assert.deepEqual(await styleOf(page, '.wo-block[data-type="p"] .wo-editable', ['orphans', 'widows']), { orphans: '3', widows: '3' });
  assert.equal((await styleOf(page, '.wo-table thead', ['display'])).display, 'table-header-group', 'a long table says its headings again on the next page');
  // The figure fits the column, and code wraps instead of running off the paper.
  var fit = await page.evaluate(function () {
    var column = document.querySelector('#editorContainer .wo-block[data-type="p"] .wo-editable').getBoundingClientRect();
    var img = document.querySelector('.wo-inline-image img').getBoundingClientRect();
    var code = document.querySelector('.wo-editable.wo-code');
    return { img: img.width > 100 && img.right <= column.right + 1, code: code.scrollWidth <= code.clientWidth + 1, wrap: getComputedStyle(code).whiteSpace };
  });
  assert.deepEqual(fit, { img: true, code: true, wrap: 'pre-wrap' });
  await s.context.close();
});

test('a link prints its address after its words; a citation and a take print as plain words', async function () {
  var s = await open();
  var page = s.page;
  await setUp(page, { view: 'review' });
  await page.emulateMedia({ media: 'print' });
  assert.equal((await styleOf(page, 'a.wo-link', ['content'], '::after')).content, '" (https://example.org/walking/the-long-way-round)"');
  var plain = ['.wo-alt', '.wo-cite', '.wo-style-mark', 'a.wo-link'];
  for (var i = 0; i < plain.length; i += 1) {
    var style = await styleOf(page, plain[i], ['border-bottom-style', 'text-decoration-line', 'background-image', 'padding-left']);
    assert.deepEqual(style, { 'border-bottom-style': 'none', 'text-decoration-line': 'none', 'background-image': 'none', 'padding-left': '0px' }, plain[i]);
  }
  await page.emulateMedia({ media: 'screen' });
  assert.equal((await styleOf(page, 'a.wo-link', ['content'], '::after')).content, 'none', 'on the screen a link is its words');
  await s.context.close();
});

test('Write, Edits, Review, Skim and Source, a finished draft, and open panels all print the same clean page', async function () {
  var s = await open();
  var page = s.page;
  await page.emulateMedia({ media: 'print' });
  var clean = (await onPaper(page)).words;
  for (var view of ['edits', 'review', 'skim']) {
    await setUp(page, { view: view });
    var paper = await onPaper(page);
    assert.equal(paper.words, clean, view + ' prints the page as Write shows it');
    assert.deepEqual(paper.around.concat(paper.inPiece), [], view);
  }
  await setUp(page, { view: 'write' });

  // Source: the page as it was when Source was opened, not a box of Markdown cut off at its edge.
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  var source = await onPaper(page);
  assert.equal(source.words, clean);
  assert.deepEqual(source.around, []);
  await page.emulateMedia({ media: 'screen' });
  assert.equal(await page.locator('#sourceTextarea').isVisible(), true, 'on the screen Source is still Source');
  assert.equal(await page.locator('#pageView').isVisible(), false);
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });

  // The Library, the Lab, Overflow and Settings open, a toast up and the words found: none of it prints.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(function () {
    window.WriteOnApp.toggleLabDrawer();
    window.WriteOnApp.toggleOverflowDrawer();
    document.getElementById('draftsSidebar').classList.remove('wo-hidden');
    document.getElementById('settingsModal').classList.remove('wo-hidden');
  });
  await page.keyboard.press('Control+f');
  await page.keyboard.type('canal');
  assert.equal(await page.locator('#findBar').isVisible(), true);
  await page.emulateMedia({ media: 'print' });
  var crowded = await onPaper(page);
  assert.deepEqual(crowded.around.concat(crowded.inPiece), []);
  assert.equal(crowded.words, clean);
  var found = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('.wo-find-current, .wo-find-hit, mark'), function (node) {
      var style = getComputedStyle(node);
      return style.outlineStyle + ' ' + style.backgroundColor;
    }).filter(function (v) { return v !== 'none rgba(0, 0, 0, 0)'; });
  });
  assert.deepEqual(found, [], 'what Find marked is not marked on paper');
  await page.emulateMedia({ media: 'screen' });
  await page.keyboard.press('Escape');
  await page.evaluate(function () { document.getElementById('settingsModal').classList.add('wo-hidden'); });

  // A finished draft: its "✓ Finished …" line and buttons are the app's, not the piece's.
  await page.evaluate(function () { window.WriteOnApp.markDraftFinished(window.WriteOnApp.getDoc().id); });
  assert.equal(await page.locator('#finishedNote').isVisible(), true);
  await page.emulateMedia({ media: 'print' });
  var finished = await onPaper(page);
  assert.deepEqual(finished.around, []);
  assert.equal(finished.words, clean);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('on a phone, with More open and Settings on a section, paper still has only the piece (P6\'s Back row and Focus mode entry)', async function () {
  var s = await open({ width: 390, height: 780 });
  var page = s.page;
  await page.evaluate(function () {
    document.getElementById('mobileActions').classList.remove('wo-hidden');
    document.getElementById('settingsModal').classList.remove('wo-hidden');
  });
  var onScreen = await page.evaluate(function () {
    return ['#mobileFocusBtn', '#settingsModal'].filter(function (sel) { return document.querySelector(sel).getClientRects().length > 0; });
  });
  assert.deepEqual(onScreen, ['#mobileFocusBtn', '#settingsModal'], 'both are on the screen');
  await page.emulateMedia({ media: 'print' });
  var paper = await onPaper(page);
  assert.deepEqual(paper.around.concat(paper.inPiece), []);
  var left = await page.evaluate(function () {
    return ['#mobileFocusBtn', '#settingsBackBtn', '.wo-settings-back-row', '#finishedNote'].filter(function (sel) {
      var node = document.querySelector(sel);
      return node && node.getClientRects().length > 0;
    });
  });
  assert.deepEqual(left, []);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('the PDF has every page of the piece, on A4 and on US Letter, in a dark theme as in a light one', async function () {
  var s = await open({ width: 1440, height: 900 });
  var page = s.page;
  var counts = {};
  for (var format of ['A4', 'Letter']) {
    for (var theme of ['light', 'jason-midnight']) {
      await setUp(page, { theme: theme, view: 'review' });
      counts[format + ' ' + theme] = pagesOf(await page.pdf({ format: format }));
    }
  }
  Object.keys(counts).forEach(function (key) {
    assert.ok(counts[key] >= 4 && counts[key] <= 7, key + ': ' + counts[key] + ' pages (4 to 7 expected; 1 means the page was cut at the window)');
  });
  // A phone's window prints the same paper as a desk's.
  await setUp(page, { theme: 'light' });
  await page.setViewportSize({ width: 390, height: 780 });
  assert.equal(pagesOf(await page.pdf({ format: 'A4' })), counts['A4 light']);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('the recovery codes still print as their own sheet, alone', async function () {
  var s = await open();
  var page = s.page;
  await page.evaluate(function () {
    var sheet = document.createElement('div');
    sheet.className = 'wo-print-sheet';
    sheet.innerHTML = '<h1>Recovery codes</h1><ol><li>abcd-efgh</li></ol>';
    document.body.appendChild(sheet);
    document.documentElement.classList.add('wo-print-codes');
  });
  await page.emulateMedia({ media: 'print' });
  var seen = await page.evaluate(function () {
    return { sheet: document.querySelector('.wo-print-sheet').getClientRects().length > 0, app: document.getElementById('appRoot').getClientRects().length > 0 };
  });
  assert.deepEqual(seen, { sheet: true, app: false });
  await s.context.close();
});
