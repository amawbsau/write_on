'use strict';

// F5 of stream #259 (the owner, 24 December 2026: "the draft should have a print stylesheet of its
// own that is finished"), in real Chromium with print media emulated and with page.pdf(). A draft
// that has everything a piece can hold (tests/helpers/print-draft.js) prints as the clean page:
// every page of it, black on white in every theme, at 11 pt on a column a reader can follow, with
// nothing of the app around it; the showing takes only and no ghosts; side notes in the margin;
// headings kept with what follows and figures, tables, quotations and code kept whole; a link's
// address after its words; and the same paper from Write, Edits, Review, Skim and Source, from a
// finished draft, and with the Library, the Lab, Overflow or Settings open.
// Q3 (the owner, 25 December 2026): the piece ends with its reference list, as the Word and HTML
// exports do (OQ-17), and every page has its number at the foot in the middle (OQ-18, ADR 0076). K3 (the owner,
// 27 December 2026): a one-page piece has no number (fq-02), and what was typed in Source is printed (fq-35).
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;
var printDraft = require('./helpers/print-draft.js');
var pdfText = require('./helpers/pdf-text.js');

var app = staticPage();

// The paper's width inside the margins the stylesheet asks for (20 mm a side), in CSS pixels, so
// the emulated layout is the printed one.
var PAPER = { A4: { width: 643, height: 971 }, Letter: { width: 665, height: 905 } };
var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];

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
    select.value = given.theme || 'tock-light';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    window.WriteOnApp.setViewMode(given.view || 'write');
  }, how || {}).then(function () { return lookSettled(page); }); // the theme is set a frame late
}

/** What print media shows: the words on the page, and every box drawn that is not the piece. */
function onPaper(page) {
  return page.evaluate(function () {
    var editor = document.getElementById('editorContainer');
    function shown(node) { return node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden'; }
    var around = Array.prototype.filter.call(document.body.querySelectorAll('*'), function (node) {
      return shown(node) && !editor.contains(node) && !node.contains(editor) && !node.closest('#printReferences');
    }).map(function (node) { return node.id || String(node.className) || node.tagName; });
    var inPiece = Array.prototype.filter.call(editor.querySelectorAll('button, .wo-block-gutter, .wo-spine-controls, .wo-alt-dots, .wo-alt-badge, .wo-para-rail, .wo-ghost, .wo-ghost-gap, .wo-block.is-ghosted'), shown)
      .map(function (node) { return String(node.className); });
    var list = Array.prototype.filter.call(document.getElementById('printReferences').children, shown).map(function (node) { return node.innerText; });
    return { words: editor.innerText, around: around, inPiece: inPiece, list: list };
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
    Array.prototype.forEach.call(document.querySelectorAll('#editorContainer *, #printReferences, #printReferences *'), function (node) {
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

var pagesOf = pdfText.pageCount;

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
  await toPaper(page, 3);
  for (var i = 0; i < THEMES.length; i += 1) {
    await setUp(page, { theme: THEMES[i], view: i % 2 ? 'review' : 'edits' });
    var seen = await colours(page);
    assertBlackOnWhite(seen, THEMES[i]);
    assert.equal(await page.locator('#printReferences p').count(), 2, THEMES[i] + ': the reference list is among what was looked at');
    assert.equal((await styleOf(page, 'html', ['color-scheme']))['color-scheme'], 'light', THEMES[i]);
  }
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

// How many characters a printed line holds, by look and paper. The check-in look's is kept to what a
// reader can follow, 45 to 80. gwilym.blog's Alegreya Sans is narrower, so the same 122 mm hold a little
// more than that: held here at what they are, by name, until the owner has decided on them (item 5 of
// docs/pitches/polish/pitch.md). Counted in the letters' own widths, in the embedded face once it is
// loaded: a machine that hints its letters rounds each to whole pixels, which gives 84 and 88.
var MEASURE = {
  'tock-dark': { A4: [45, 80], Letter: [45, 80] },
  'gwilym-light': { A4: [82, 82], Letter: [86, 86] }
};

test('11 pt on a column a reader can follow, on A4 and on US Letter, with side notes in the margin, in each look', async function () {
  for (var at of Object.keys(MEASURE).flatMap(function (theme) { return Object.keys(PAPER).map(function (paper) { return [theme, paper]; }); })) {
    var name = at.join(' on ');
    var allowed = MEASURE[at[0]][at[1]];
    var s = await open(PAPER[at[1]]);
    var page = s.page;
    await setUp(page, { theme: at[0] });
    await page.emulateMedia({ media: 'print' });
    var facts = await page.evaluate(async function () {
      var first = document.querySelector('#editorContainer .wo-block[data-type="p"] .wo-editable');
      var style = getComputedStyle(first);
      var probe = document.createElement('span');
      probe.textContent = 'The towpath is narrow there and the water is the colour of tea, and for the length of it';
      var faces = await document.fonts.load(style.fontSize + ' ' + style.fontFamily, probe.textContent);
      first.appendChild(probe);
      probe.style.whiteSpace = 'nowrap'; // one line only: the probe may wrap
      probe.style.textRendering = 'geometricPrecision';
      var perChar = probe.getBoundingClientRect().width / probe.textContent.length;
      probe.remove();
      var column = first.getBoundingClientRect();
      var note = document.querySelector('.wo-note-side .wo-note-body').getBoundingClientRect();
      var table = document.querySelector('.wo-table').getBoundingClientRect();
      return {
        face: faces.map(function (f) { return f.family.replace(/"/g, ''); }).join(), size: style.fontSize, leading: parseFloat(style.lineHeight) / parseFloat(style.fontSize),
        measure: Math.round(column.width / perChar),
        noteBesideColumn: note.left >= column.right, noteOnPaper: note.right <= window.innerWidth + 1,
        noteSize: getComputedStyle(document.querySelector('.wo-note-body')).fontSize,
        tableOnPaper: table.right <= window.innerWidth + 1 && table.left >= 0,
        sideways: document.documentElement.scrollWidth > window.innerWidth + 1
      };
    });
    assert.equal(facts.face, at[0] === 'tock-dark' ? 'Inter' : 'Alegreya Sans', name + ': measured in the look\'s embedded face');
    assert.equal(facts.size, '14.6667px', name + ': 11 pt, whatever size the screen is set to');
    assert.ok(facts.leading >= 1.35 && facts.leading <= 1.6, name + ': leading ' + facts.leading);
    assert.ok(facts.measure >= allowed[0] && facts.measure <= allowed[1], name + ': ' + facts.measure + ' characters a line');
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
    for (var theme of ['tock-light', 'tock-dark']) {
      await setUp(page, { theme: theme, view: 'review' });
      counts[format + ' ' + theme] = pagesOf(await page.pdf({ format: format }));
    }
  }
  Object.keys(counts).forEach(function (key) {
    assert.ok(counts[key] >= 4 && counts[key] <= 7, key + ': ' + counts[key] + ' pages (4 to 7 expected; 1 means the page was cut at the window)');
  });
  // A phone's window prints the same paper as a desk's.
  await setUp(page, { theme: 'tock-light' });
  await page.setViewportSize({ width: 390, height: 780 });
  assert.equal(pagesOf(await page.pdf({ format: 'A4' })), counts['A4 tock-light']);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

/** Print media, once the page has heard of it and drawn its list (the query's change comes with the next frame). */
async function toPaper(page, lines) {
  await page.emulateMedia({ media: 'print' });
  await page.waitForFunction(function (n) { return document.getElementById('printReferences').children.length === n; }, lines);
}

var REFERENCES = ['References', 'Doe, J. (2019). A Book of Paths. Press.', 'Smith, J., & Jones, B. (2020). Walking and the wandering mind. Journal of Things.'];

test('a printed piece ends with its reference list, in the piece\'s column; the screen never shows it (OQ-17)', async function () {
  var s = await open();
  var page = s.page;
  await setUp(page, { view: 'review' });
  var onScreen = await page.evaluate(function () {
    var list = document.getElementById('printReferences');
    return { drawn: list.getClientRects().length, display: getComputedStyle(list).display };
  });
  assert.deepEqual(onScreen, { drawn: 0, display: 'none' }, 'not on the screen');
  assert.equal(await page.locator('#printReferences *').count(), 0, 'nor drawn at all until the page is printed');

  // The media turning to print is enough to draw it (a browser with no beforeprint says only that).
  await toPaper(page, 3);
  var paper = await onPaper(page);
  assert.deepEqual(paper.list, REFERENCES, 'the works cited, by author then year, as the exports list them');
  assert.deepEqual(paper.around, [], 'and still nothing of the app');
  var place = await page.evaluate(function () {
    var editor = document.getElementById('editorContainer').getBoundingClientRect();
    var column = document.querySelector('#editorContainer .wo-block[data-type="p"] .wo-editable').getBoundingClientRect();
    var list = document.getElementById('printReferences');
    var lines = Array.prototype.map.call(list.children, function (node) { return node.getBoundingClientRect(); });
    var heading = getComputedStyle(list.querySelector('h2'));
    var line = getComputedStyle(list.querySelector('p'));
    var title = getComputedStyle(document.querySelector('#editorContainer .wo-block[data-type="h2"] .wo-editable'));
    return {
      last: lines[0].top >= editor.bottom && list.nextElementSibling.getClientRects().length === 0,
      inColumn: lines.every(function (r) { return Math.abs(r.left - column.left) < 1 && r.right <= column.right + 1; }),
      heading: [heading.fontSize === title.fontSize, heading.fontFamily === title.fontFamily, heading.breakAfter],
      line: [line.fontSize, line.fontFamily === getComputedStyle(document.querySelector('#editorContainer .wo-editable')).fontFamily, line.breakInside],
      italics: Array.prototype.map.call(list.querySelectorAll('em'), function (node) { return node.textContent; })
    };
  });
  assert.deepEqual(place, {
    last: true, inColumn: true,
    heading: [true, true, 'avoid'], line: ['14.6667px', true, 'avoid'],
    italics: ['A Book of Paths', 'Journal of Things']
  });

  // Back on the screen it is drawn but not shown, and no screen reader is told of it.
  await page.emulateMedia({ media: 'screen' });
  assert.equal(await page.locator('#printReferences h2').count(), 1);
  assert.equal(await page.getByRole('heading', { name: 'References', exact: true }).count(), 0, 'not in what a screen reader reads');

  // A piece with no notes sits in the middle of the paper, and its list with it.
  await page.evaluate(function () {
    var plain = window.WriteOnCore.parseWorkingMarkdown('# Short\n\nOne source [@doe2019].\n\n<!-- overflow-notes -->\n\n<!-- references -->\n\n```bibtex\n@book{doe2019, author = {Doe, John}, title = {A Book of Paths}, publisher = {Press}, year = 2019}\n```\n', { title: 'Short' });
    window.WriteOnApp.getState().docs.unshift(plain);
    window.WriteOnApp.switchDraft(plain.id);
  });
  await toPaper(page, 2);
  var middle = await page.evaluate(function () {
    var column = document.querySelector('#editorContainer .wo-editable').getBoundingClientRect();
    var line = document.querySelector('#printReferences p').getBoundingClientRect();
    return { same: Math.abs(line.left - column.left) < 1, centred: Math.abs((line.left + line.right) / 2 - window.innerWidth / 2) < 2, lines: document.getElementById('printReferences').children.length };
  });
  assert.deepEqual(middle, { same: true, centred: true, lines: 2 });

  // Nothing cited: no list, no heading, no gap for one.
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(function () {
    var none = window.WriteOnCore.parseWorkingMarkdown('# None\n\nNo sources here.', { title: 'None' });
    window.WriteOnApp.getState().docs.unshift(none);
    window.WriteOnApp.switchDraft(none.id);
  });
  await toPaper(page, 0);
  assert.deepEqual((await onPaper(page)).list, []);
  assert.equal(await page.evaluate(function () { return document.getElementById('printReferences').getClientRects().length; }), 0);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('the PDF ends with the list as the draft is when it is printed: a citation typed since the last printing is in it', async function () {
  var s = await open({ width: 1440, height: 900 });
  var page = s.page;
  var before = pdfText.textsPerPage(await page.pdf({ format: 'A4' }));
  var drawn = await page.evaluate(function () { return Array.prototype.map.call(document.getElementById('printReferences').children, function (node) { return node.textContent; }); });
  assert.deepEqual(drawn, REFERENCES, 'printing drew it');
  await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.filter(function (b) { return b.type === 'p'; })[1].id; }).then(function (id) {
    return page.locator('.wo-block[data-block-id="' + id + '"] .wo-editable').click();
  });
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' And once more [@doe2019].');
  // The second citation of a work already listed adds no line; taking the first work's only citation away removes its line.
  var after = pdfText.textsPerPage(await page.pdf({ format: 'A4' }));
  assert.equal(after.length, before.length);
  assert.deepEqual(await page.evaluate(function () { return document.getElementById('printReferences').children.length; }), 3);
  await page.evaluate(function () {
    var meta = window.WriteOnApp.getDoc().meta;
    meta.references = meta.references.replace('A Book of Paths', 'A Longer Book of Paths');
  });
  await page.pdf({ format: 'A4' });
  assert.equal(await page.evaluate(function () { return document.querySelector('#printReferences p').textContent; }), 'Doe, J. (2019). A Longer Book of Paths. Press.');
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('every page has its number at the foot, a one-page piece none (fq-02), and the number is the only thing its style element adds (OQ-18)', async function () {
  var s = await open({ width: 1440, height: 900 });
  var page = s.page;
  // Chromium reads the rule: a margin box at the foot in the middle that counts the pages, in black.
  var rule = await page.evaluate(function () {
    var sheet = document.getElementById('pageNumberStyle').sheet;
    var box = sheet.cssRules[0].cssRules[0];
    return { media: sheet.media.mediaText, rules: sheet.cssRules.length, page: sheet.cssRules[0].constructor.name, box: box.name, content: box.style.content, colour: box.style.color, size: box.style.fontSize };
  });
  assert.deepEqual(rule, { media: 'print', rules: 4, page: 'CSSPageRule', box: 'bottom-center', content: 'counter(page)', colour: 'rgb(0, 0, 0)', size: '9pt' });

  // On paper: each page draws one piece of text more with the element than without it.
  async function numbered(format) {
    var withNumber = pdfText.textsPerPage(await page.pdf({ format: format }));
    await page.evaluate(function () { document.getElementById('pageNumberStyle').media = 'not all'; });
    var without = pdfText.textsPerPage(await page.pdf({ format: format }));
    await page.evaluate(function () { document.getElementById('pageNumberStyle').media = 'print'; });
    assert.equal(withNumber.length, without.length, format + ': the number moves nothing to another page');
    return withNumber.map(function (count, i) { return count - without[i]; });
  }
  var a4 = await numbered('A4');
  assert.ok(a4.length >= 4, 'the piece is ' + a4.length + ' pages');
  assert.deepEqual(a4, a4.map(function () { return 1; }), 'A4: one number a page');
  var letter = await numbered('Letter');
  assert.deepEqual(letter, letter.map(function () { return 1; }), 'US Letter: one number a page');
  await setUp(page, { theme: 'gwilym-dark', view: 'review' });
  var dark = await numbered('A4');
  assert.deepEqual(dark, dark.map(function () { return 1; }), 'a dark theme: one number a page');

  await page.evaluate(function () {
    var one = window.WriteOnCore.parseWorkingMarkdown('# One page\n\nA short piece.', { title: 'One page' });
    window.WriteOnApp.getState().docs.unshift(one);
    window.WriteOnApp.switchDraft(one.id);
  });
  assert.deepEqual(await numbered('A4'), [0], 'a one-page piece has no number');
  assert.deepEqual(await numbered('Letter'), [0]);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('fq-02: the first page\'s number is a 1, not the count of pages it is written from', async function () {
  var s = await open({ width: 1440, height: 900 });
  var page = s.page;
  var numbered = pdfText.drawnPerPage(await page.pdf({ format: 'A4' }));
  await page.evaluate(function () { document.getElementById('pageNumberStyle').media = 'not all'; });
  var bare = pdfText.drawnPerPage(await page.pdf({ format: 'A4' }));
  // What each page draws with the element and not without it: its number, as the font's glyphs.
  var numbers = numbered.map(function (drawn, i) {
    var left = drawn.slice();
    bare[i].forEach(function (text) { left.splice(left.indexOf(text), 1); });
    return left.join();
  });
  assert.ok(numbers.length >= 4 && numbers.every(Boolean), numbers.join(' '));
  assert.equal(new Set(numbers).size, numbers.length, 'each page has a number of its own, so the first is not the last page\'s: ' + numbers.join(' '));
  await s.context.close();
});

test('fq-35: printing from Source prints what was just typed there, its citation in the list, and Source stays open as it was', async function () {
  var s = await open({ width: 1440, height: 900 });
  var page = s.page;
  await page.evaluate(function () {
    var one = window.WriteOnCore.parseWorkingMarkdown('# One page\n\nA short piece.\n\n<!-- overflow-notes -->\n\n<!-- references -->\n\n```bibtex\n@book{doe2019, author = {Doe, John}, title = {A Book of Paths}, publisher = {Press}, year = 2019}\n```\n', { title: 'One page' });
    window.WriteOnApp.getState().docs.unshift(one);
    window.WriteOnApp.switchDraft(one.id);
    window.WriteOnApp.toggleSourceMode();
  });
  await page.focus('#sourceTextarea');
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.type(' Typed in Source a moment ago [@doe2019].');
  var typed = await page.inputValue('#sourceTextarea');
  await page.pdf({ format: 'A4' });
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'sourceTextarea', 'the caret stays where it was typing');
  await page.emulateMedia({ media: 'print' });
  var paper = await onPaper(page);
  assert.match(paper.words, /A short piece\. Typed in Source a moment ago \(Doe, 2019\)\./);
  assert.deepEqual(paper.list, ['References', 'Doe, J. (2019). A Book of Paths. Press.'], 'the list is of the words just typed');
  await page.emulateMedia({ media: 'screen' });
  assert.equal(await page.locator('#sourceTextarea').isVisible(), true);
  assert.equal(await page.inputValue('#sourceTextarea'), typed);
  await page.focus('#sourceTextarea'); // the emulated paper had hidden it
  await page.keyboard.type(' And on.');
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  assert.match(await page.locator('#editorContainer').innerText(), /Typed in Source a moment ago \(Doe, 2019\)\. And on\./);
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

// Stream #309, T8: paper is the same in every theme (F5, ADR 0065): the check-in look's heavier,
// tighter headings are the screen's alone (ADR 0095). Held against the other look in the same face.
test('one typeface prints alike in both looks, light and dark: headings and words at the same weight, size, tracking and colour', async function () {
  var seen = {};
  var themes = ['gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark'];
  for (var i = 0; i < themes.length; i += 1) {
    var s = await open();
    try {
      await setUp(s.page, { theme: themes[i] });
      // Each look has its own typeface, and Alegreya Sans its own headings: both are given one face here,
      // so that anything left between them is the look's.
      await s.page.evaluate(function () { document.documentElement.setAttribute('data-font', 'sans'); });
      await s.page.emulateMedia({ media: 'print' });
      seen[themes[i]] = {};
      var types = ['h1', 'h2', 'p'];
      for (var t = 0; t < types.length; t += 1) {
        seen[themes[i]][types[t]] = await styleOf(s.page, '#editorContainer .wo-block[data-type="' + types[t] + '"] .wo-editable', ['font-weight', 'font-size', 'line-height', 'letter-spacing', 'color']);
      }
    } finally {
      await s.context.close();
    }
  }
  assert.equal(seen['tock-light'].h1['font-weight'], '700');
  themes.forEach(function (theme) { assert.deepEqual(seen[theme], seen['gwilym-light'], theme); });
});
