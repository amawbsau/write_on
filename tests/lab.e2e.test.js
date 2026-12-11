'use strict';

// The Lab as three things worth a look (slice 9 of docs/reviews/2026-12-11-ui-slices.md, mockup 6),
// in jsdom: three plain scores at the top, then the findings, most important first, each with its
// paragraph, a plain description and its remedy (a long sentence gets a shorter take, filler is
// ghosted, passive voice gets an active alternative, never Ghost), and each can be ignored. Trim,
// the style guides and the craft lenses fold away below; the bars beside paragraphs get a legend;
// the Lab button counts the findings and says so.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var LONG = 'The boats came home to the harbour at dusk and the crews tied them up along the wall while the ' +
  'gulls circled overhead and the lamps came on one by one across the water until the town slept.';

var DRAFT = [
  '# Harbour',
  '',
  'The report was written by the committee.',
  '',
  'We just really wanted to finish.',
  '',
  LONG,
  ''
].join('\n');

function open() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  var state = ctx.App.getState();
  state.docs.unshift(ctx.Core.parseWorkingMarkdown(DRAFT, { title: 'Harbour' }));
  ctx.App.switchDraft(state.docs[0].id);
  ctx.doc.getElementById('labToggleBtn').click();
  return ctx;
}

function texts(doc, selector) {
  return Array.prototype.map.call(doc.querySelectorAll(selector), function (n) { return n.textContent.trim(); });
}

function cards(doc) {
  return Array.prototype.slice.call(doc.querySelectorAll('#labFindingsList .wo-finding-card'));
}

function button(card, label) {
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) {
    return b.textContent.trim() === label;
  })[0];
}

function source(ctx, n) {
  return ctx.App.getDoc().blocks[n].variants[0];
}

test('the Lab opens on three plain scores, then the findings most important first', async function () {
  var ctx = open();
  var doc = ctx.doc;
  assert.deepEqual(texts(doc, '#labScores .wo-lab-score-label'), ['Clear sentences', 'Active voice', 'Long sentences']);
  assert.deepEqual(texts(doc, '#labScores .wo-lab-score-value'), ['75%', '75%', '1']);

  var list = cards(doc);
  assert.equal(list.length, 3);
  assert.deepEqual(list.map(function (c) { return c.querySelector('.wo-finding-place').textContent; }), ['¶ 4', '¶ 2', '¶ 3']);
  assert.match(list[0].textContent, /A very long sentence: 38 words/);
  assert.match(list[1].textContent, /Passive voice: “was written”/);
  assert.match(list[2].textContent, /Filler: “just”, “really”/);

  assert.ok(button(list[0], 'Try a shorter take'));
  assert.ok(button(list[1], 'Add an active alternative'));
  assert.equal(button(list[1], 'Ghost these'), undefined, 'passive voice is never ghosted');
  assert.ok(button(list[2], 'Ghost these'));
  assert.ok(list.every(function (c) { return button(c, 'Ignore'); }), 'every finding can be ignored');
  await appDom.closeApp(ctx.dom);
});

test('the Lab button counts the findings, and its tooltip says so', async function () {
  var ctx = open();
  var btn = ctx.doc.getElementById('labToggleBtn');
  assert.equal(ctx.doc.getElementById('labBadge').textContent, '3');
  assert.match(btn.title, /^Lab: 3 findings worth a look \(Ctrl\+Shift\+L\)$/);

  button(cards(ctx.doc)[2], 'Ignore').click();
  assert.equal(cards(ctx.doc).length, 2, 'an ignored finding leaves the list');
  assert.equal(ctx.doc.getElementById('labBadge').textContent, '2');
  assert.match(btn.title, /^Lab: 2 findings worth a look /);
  assert.match(source(ctx, 2), /just really/, 'ignoring changes nothing on the page');
  await appDom.closeApp(ctx.dom);
});

test('Ghost these ghosts the filler, and the finding goes', async function () {
  var ctx = open();
  button(cards(ctx.doc)[2], 'Ghost these').click();
  assert.equal(source(ctx, 2), 'We {~~just~~} {~~really~~} wanted to finish.');
  assert.equal(cards(ctx.doc).length, 2);
  ctx.App.performUndo();
  assert.equal(source(ctx, 2), 'We just really wanted to finish.', 'one undo brings the words back');
  await appDom.closeApp(ctx.dom);
});

test('Add an active alternative makes the passive words an alternative and opens it', async function () {
  var ctx = open();
  button(cards(ctx.doc)[1], 'Add an active alternative').click();
  assert.equal(source(ctx, 1), 'The report {was written || was written} by the committee.');
  assert.ok(!ctx.doc.getElementById('altPopover').classList.contains('wo-hidden'), 'the alternative is open to write in');
  await appDom.closeApp(ctx.dom);
});

test('Try a shorter take makes the long sentence an alternative and opens it', async function () {
  var ctx = open();
  button(cards(ctx.doc)[0], 'Try a shorter take').click();
  assert.equal(source(ctx, 3), '{' + LONG + ' || ' + LONG + '}');
  assert.ok(!ctx.doc.getElementById('altPopover').classList.contains('wo-hidden'));
  await appDom.closeApp(ctx.dom);
});

test('Trim, the style guides and the craft lenses fold away below; the bars have a legend', async function () {
  var ctx = open();
  var doc = ctx.doc;
  var folds = Array.prototype.slice.call(doc.querySelectorAll('#labDrawer details.wo-lab-fold'));
  assert.deepEqual(folds.map(function (d) { return d.querySelector('summary').textContent.trim(); }),
    ['Trim', 'Style guides', 'Craft lenses']);
  assert.ok(folds.every(function (d) { return !d.open; }), 'folded until asked for');
  assert.ok(folds[0].contains(doc.querySelector('.js-trim-btn')));
  assert.ok(folds[1].contains(doc.getElementById('labStyleGuidesSection')));
  assert.ok(folds[2].contains(doc.getElementById('labCraftSection')));
  var findings = doc.getElementById('labFindingsList');
  assert.ok(findings.compareDocumentPosition(folds[0]) & ctx.win.Node.DOCUMENT_POSITION_FOLLOWING, 'below the findings');

  var legend = doc.getElementById('labLegend').textContent;
  assert.match(legend, /red/i);
  assert.match(legend, /amber/i);
  var page = doc.getElementById('editorContainer');
  assert.ok(page.querySelector('.wo-block.is-lab-high'), 'the very long sentence has its bar');
  await appDom.closeApp(ctx.dom);
});
