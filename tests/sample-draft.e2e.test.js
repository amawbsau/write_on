'use strict';

// The app's own sample draft, worked from (removal 20 of the cut, docs/CUT.md), in jsdom: each kept
// feature its text shows is used here on the draft itself, and each thing it only names is where it
// says. Its text and how an untouched copy is known: welcome.test.js; an untouched one not sent to
// the account: sync.e2e.test.js; by touch, in every theme and on the hosted app: sample-draft.journey.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var core = require('../src/core.js');
var Welcome = require('../src/welcome.js');
var byId = appDom.byId;
var shown = appDom.shown;

var TITLE = 'Leave the Bread Alone';

function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 5); }); }
function click(ctx, id) { byId(ctx, id).click(); }

/** Runs `work` on the sample, opened from the first launch's line. */
async function onTheSample(work, options) {
  var ctx = appDom.open(Object.assign({ firstRun: true }, options));
  try {
    await ctx.App.getState().recoveryReady;
    await tick();
    click(ctx, 'startOfferSampleBtn');
    assert.equal(ctx.App.getDoc().title, TITLE);
    await work(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function press(ctx, init) {
  (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(new ctx.win.KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init)));
}

function textNodeWith(root, needle) {
  var walker = root.ownerDocument.createTreeWalker(root, 4);
  for (var n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue.indexOf(needle) !== -1) return n;
  }
  return null;
}

/** Put the caret (or, with select, a selection) on the words in the paragraph that shows them. */
function place(ctx, words, select) {
  var ed = Array.prototype.filter.call(ctx.doc.querySelectorAll('.wo-block .wo-editable'), function (e) { return textNodeWith(e, words); })[0];
  assert.ok(ed, 'a paragraph shows "' + words + '"');
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focusin', { bubbles: true }));
  var node = textNodeWith(ed, words);
  var at = node.nodeValue.indexOf(words);
  var r = ctx.doc.createRange();
  r.setStart(node, at);
  r.setEnd(node, select ? at + words.length : at);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function blockOf(ctx, text) {
  return ctx.App.getDoc().blocks.filter(function (b) { return b.variants.some(function (v) { return v.indexOf(text) !== -1; }); })[0];
}

function pageText(ctx) { return byId(ctx, 'editorContainer').textContent; }

test('it opens in Write as a finished page; Edits shows its takes and its ghost', async function () {
  await onTheSample(async function (ctx) {
    assert.equal(ctx.App.getViewMode(), 'write', 'the view is the writer\'s to choose (ADR 0067, decision 3)');
    ctx.doc.querySelector('#viewModeSwitch [data-mode="edits"]').click();
    assert.equal(ctx.App.getViewMode(), 'edits');
    assert.equal(ctx.doc.querySelectorAll('#editorContainer .wo-alt').length, 5);
    assert.match(ctx.doc.querySelector('#editorContainer .wo-ghost').textContent, /not brave enough to delete/);
    assert.match(ctx.doc.querySelector('#editorContainer .wo-inline-image img').src, /^data:image\/svg\+xml/);
    assert.ok(ctx.doc.querySelector('#editorContainer math'), 'its equations are drawn');
    assert.match(pageText(ctx), /\(Slow Loaf Society, 2016, p\. 4\)/, 'its citation finds its reference');
    assert.equal(ctx.doc.querySelectorAll('#editorContainer .wo-inline-image-missing').length, 0);
  });
});

test('its takes flip, one alone and the three that are tied together', async function () {
  await onTheSample(async function (ctx) {
    ctx.App.setViewMode('edits');
    place(ctx, 'mostly of yeast');
    press(ctx, { key: ']', code: 'BracketRight', altKey: true });
    assert.match(blockOf(ctx, 'For years').variants[0], /\{of nothing \|\| mostly of yeast \|\| >like a warm sponge\}/);
    place(ctx, 'a quarter of a teaspoon');
    press(ctx, { key: ']', code: 'BracketRight', altKey: true });
    assert.match(core.serializeWorkingMarkdown(ctx.App.getDoc()), /\{#1:a whole sachet \|\| a quarter of a teaspoon\}.*\{#1:for an hour \|\| overnight\}, \{#1:somewhere warm \|\| out on the counter\}/, 'one changed, the others followed');
    var two = blockOf(ctx, 'Bread is flour');
    ctx.App.cycleBlockAlt(two.id, 1);
    assert.match(pageText(ctx), /The secret of good bread is time/, 'the paragraph\'s other version');
  });
});

test('words ghost and leave the count; a card comes back from Overflow, and a paragraph goes there', async function () {
  await onTheSample(async function (ctx) {
    ctx.App.setViewMode('edits');
    var words = ctx.App.getStats().activeWords;
    place(ctx, 'without me', true);
    press(ctx, { key: 'G', ctrlKey: true, shiftKey: true });
    assert.match(blockOf(ctx, 'For years').variants[0], /\{~~without me~~\}/);
    assert.equal(ctx.App.getStats().activeWords, words - 2);

    assert.equal(byId(ctx, 'overflowBadge').textContent, '2', 'two cards waiting, as the text says');
    ctx.App.toggleOverflowDrawer(true);
    assert.match(byId(ctx, 'overflowDrawer').textContent, /My grandmother never weighed her flour/);
    var use = Array.prototype.filter.call(ctx.doc.querySelectorAll('#overflowDrawer .wo-card-use'), function (b) { return /grandmother/.test(b.closest('.wo-card').textContent); })[0];
    use.click();
    assert.ok(blockOf(ctx, 'grandmother'), 'on the page');
    place(ctx, 'A page you wrote today');
    press(ctx, { key: 'O', ctrlKey: true, shiftKey: true });
    assert.equal(blockOf(ctx, 'A page you wrote today'), undefined);
    assert.equal(byId(ctx, 'overflowBadge').textContent, '2');
  });
});

test('the Lab says of the winding paragraph what the text says it will; the numbers are there to tick; the switch brings Ideas…', async function () {
  await onTheSample(async function (ctx) {
    place(ctx, 'In order to actually');
    press(ctx, { key: 'L', ctrlKey: true, shiftKey: true });
    assert.equal(shown(ctx, 'labDrawer'), true);
    assert.equal(ctx.App.getViewMode(), 'review');
    var id = blockOf(ctx, 'In order to actually').id;
    var lens = Array.from(ctx.App.getState().labReport.findings).filter(function (f) { return f.blockId === id; }).map(function (f) { return f.type || f.kind; });
    ['veryLongSentence', 'filler', 'passive'].forEach(function (kind) { assert.ok(lens.indexOf(kind) !== -1, kind + ' in ' + lens.join()); });
    assert.match(byId(ctx, 'labVerifyList').textContent, /375/);
    assert.equal(shown(ctx, 'labIdeasBtn'), false);
    click(ctx, 'labClearWritingToggle');
    assert.equal(shown(ctx, 'labIdeasBtn'), true, 'a drawer of ideas beside the switch');
  });
});

test('through Source view, saved as a .md and opened again, nothing is lost', async function () {
  await onTheSample(async function (ctx) {
    var before = core.serializeWorkingMarkdown(ctx.App.getDoc());
    click(ctx, 'sourceToggleBtn');
    assert.match(byId(ctx, 'sourceTextarea').value, /\{of nothing \|\| >mostly of yeast \|\| like a warm sponge\}/, 'written as the text says it is');
    byId(ctx, 'sourceTextarea').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    click(ctx, 'sourceToggleBtn');
    assert.equal(core.serializeWorkingMarkdown(ctx.App.getDoc()), before);
    assert.equal(Welcome.untouched(ctx.App.getDoc()), true);

    var file = await ctx.App.saveWorkingMarkdown(false);
    var opened = core.parseWorkingMarkdown(file);
    assert.equal(core.serializeWorkingMarkdown(opened), before, 'the file holds all of it, the figure too');
    assert.equal(opened.title, TITLE);
  });
});

test('File\'s Markdown and web page have the takes as they stand, no ghosts, no Overflow (Word and LaTeX: the journey)', async function () {
  await onTheSample(async function (ctx) {
    var made = {};
    for (var id of ['menuExportCleanMd', 'menuExportHtml']) {
      click(ctx, id);
      if (shown(ctx, 'preflightModal')) click(ctx, 'preflightGoBtn');
      await tick(60);
      made[id] = ctx.App.getLastExport();
    }
    assert.deepEqual(Object.keys(made).map(function (k) { return made[k].kind; }), ['clean-md', 'html']);
    [made.menuExportCleanMd.data, made.menuExportHtml.data].forEach(function (text) {
      assert.match(text, /a loaf that tasted mostly of yeast/);
      assert.match(text, /Bread is flour, water, salt, yeast and time/);
      assert.doesNotMatch(text, /not brave enough|grandmother|secret of good bread/);
    });
    assert.match(made.menuExportHtml.data, /Slow Loaf Society\. \(2016\)\. <em>Give It a Night<\/em>\. Invented for this page\./, 'the reference list, owning up');
  });
});

test('what it only names is where it says', async function () {
  await onTheSample(async function (ctx) {
    function words(id) { return byId(ctx, id).textContent.replace(/\s+/g, ' '); }
    [/Outline & reorder/, /Read aloud/, /Time-Lapse/].forEach(function (name) {
      assert.match(words('toolsMenu'), name, 'in Tools');
      assert.match(words('mobileActions'), name, 'or under More');
    });
    assert.match(words('mobileActions'), /Edits.*Source.*Focus mode/);
    assert.match(words('fileMenu'), /Markdown.*Word.*LaTeX.*HTML/);
    assert.equal(byId(ctx, 'sourcesToggleBtn').previousElementSibling.id, 'overflowToggleBtn', 'Sources, beside Overflow');
    assert.match(words('newDraftBtn'), /New/);
    assert.ok(byId(ctx, 'settingSprints') && byId(ctx, 'settingStarter') && byId(ctx, 'settingTheme'));
    press(ctx, { key: 'k', ctrlKey: true });
    ['read aloud', 'outline', 'time-lapse', 'overflow', 'focus', 'sources', 'lab', 'settings', 'export'].forEach(function (name) {
      var input = byId(ctx, 'paletteInput');
      input.value = name;
      input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
      assert.ok(ctx.doc.querySelector('#paletteList [role="option"]'), 'the palette finds ' + name);
    });
  });
});

test('drafts the tutorial made, and a copy of the sample before, stay as they are; nothing offers a tour (removal 20)', async function () {
  var before = require('./helpers/sample-first.js').MARKDOWN;
  var drafts = [
    core.parseWorkingMarkdown('# Learn drafti.ng by doing\n\nThe fox made a {quick || >brisk} exit.\n\n<!-- overflow -->\n\nA card already waiting.', { title: 'Learn drafti.ng by doing' }),
    core.parseWorkingMarkdown(before, { title: 'Settling Into the Right Words' })
  ];
  var settings = { writeFirstTold: true, startOwed: { left: 0, sample: '' } };
  var ctx = appDom.open({ firstRun: true, drafts: drafts, settings: settings });
  try {
    await ctx.App.getState().recoveryReady;
    ctx.App.saveNow();
    await tick(300);
    var kept = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs;
    assert.deepEqual(kept.map(function (d) { return core.serializeWorkingMarkdown(d); }), drafts.map(function (d) { return core.serializeWorkingMarkdown(d); }));
    assert.deepEqual(kept.map(function (d) { return d.id; }), drafts.map(function (d) { return d.id; }));
    assert.equal(shown(ctx, 'startOffer'), false);
    ctx.doc.querySelectorAll('script, style').forEach(function (n) { n.remove(); });
    assert.doesNotMatch(byId(ctx, 'appRoot').parentElement.innerHTML.replace(/Learn drafti\.ng by doing/g, ''), /\btour\b(?!nament)|tutorial|Learn drafti/i);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
