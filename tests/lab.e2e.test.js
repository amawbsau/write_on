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

// His trims (slice 15d, from Jason Fried's narration): a trim doesn't rewrite anything; it dims
// what it would cut, and each cut can be walked through, made or declined.
test('a trim dims every cut it proposes without changing the text, and each can be walked, made or declined', async function () {
  var ctx = open();
  var doc = ctx.doc;
  var state = ctx.App.getState();
  state.docs.unshift(ctx.Core.parseWorkingMarkdown('# Harbour\n\nWe just really wanted to finish.\n\nIt is very basically quite important that we actually do this in order to land.\n', { title: 'Trim' }));
  ctx.App.switchDraft(state.docs[0].id);
  var before = ctx.App.getDoc().blocks.map(function (b) { return b.variants[0]; });
  doc.querySelector('.js-trim-btn[data-pct="50"]').click();
  await new Promise(function (r) { setTimeout(r, 50); });
  var proposals = ctx.App.getState().trimProposals;
  assert.ok(proposals.length >= 2, 'the trim proposes cuts: ' + proposals.length);
  assert.equal(JSON.stringify(ctx.App.getDoc().blocks.map(function (b) { return b.variants[0]; })), JSON.stringify(before), 'nothing is rewritten');

  var dims = doc.querySelectorAll('#editorContainer .wo-trim-dim');
  assert.equal(dims.length, proposals.length, 'every proposed cut is dimmed on the page');
  assert.deepEqual(Array.prototype.map.call(dims, function (d) { return d.textContent.toLowerCase(); }).sort(),
    JSON.parse(JSON.stringify(proposals.map(function (p) { return p.phrase.toLowerCase(); }).sort())));
  var lit = doc.querySelectorAll('#editorContainer .wo-trim-dim.wo-walk-spotlight');
  assert.equal(lit.length, 1, 'the cut being looked at is picked out');
  assert.equal(lit[0].textContent.toLowerCase(), proposals[0].phrase.toLowerCase());

  doc.getElementById('trimWalkNextBtn').click();
  assert.equal(doc.querySelector('#editorContainer .wo-walk-spotlight').textContent.toLowerCase(), proposals[1].phrase.toLowerCase());

  var count = proposals.length;
  var declined = ctx.App.getState().trimProposals[1].phrase;
  doc.getElementById('trimWalkKeepBtn').click();
  assert.equal(doc.querySelectorAll('#editorContainer .wo-trim-dim').length, count - 1, 'a declined cut is no longer dimmed');
  assert.ok(ctx.App.getDoc().blocks.some(function (b) { return b.variants[0].indexOf(declined) !== -1; }), 'and its words stay');

  var made = ctx.App.getState().trimProposals[ctx.App.getState().walkthroughIndex].phrase;
  doc.getElementById('trimWalkGhostBtn').click();
  assert.ok(ctx.App.getDoc().blocks.some(function (b) { return b.variants[0].indexOf('{~~' + made) !== -1; }), 'a cut made is ghosted, not deleted');
});
