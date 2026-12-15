'use strict';

// Point first, one sentence, Skim view (issue #42, slice CM5), in jsdom. Skim view is not in the
// view switch until Settings turns it on; then it is a fourth mode beside Write, Edits and Review,
// app-wide like them, showing the title, headings, first sentences, bold text and last line in the
// page's place, each line going back to its paragraph. The brief's one thing is asked of the
// opening and of each section, in the Lab and in Skim view, only while the draft has the checks on.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var ONE_THING = 'A Passivhaus retrofit keeps the house warm for a fraction of the heating bills.';

var BLOCKS = [
  ['p', 'The Joneses bought their 1930s semi in 2015. Ten years on, it is warm for a fraction of the **bills**.'],
  ['h2', 'The team'],
  ['p', 'Our directors met at university in 1998. They like cycling.'],
  ['h2', 'Heating'],
  ['p', 'The heat pump runs for an hour a day. Call us to see it.']
];

function draft(id, title, meta) {
  return {
    id: id, title: title, updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: meta || {},
    blocks: BLOCKS.map(function (b, i) { return { id: id + '-b' + i, type: b[0], variants: [b[1]], activeVariant: 0 }; })
  };
}

var withBrief = { clearWriting: true, brief: { oneThing: ONE_THING } };

function open(docs, settings) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: docs[0].id, docs: docs }) };
  if (settings) storage.writeon_settings_v1 = JSON.stringify(settings);
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function skimButtons(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('[role="radio"][data-mode="skim"]'));
}

function offered(ctx) {
  return ['viewModeSwitch', 'mobileViewModeSwitch'].map(function (id) {
    return skimButtons(ctx).some(function (b) { return byId(ctx, id).contains(b); });
  });
}

function tick(ctx, id, checked) {
  var box = byId(ctx, id);
  box.checked = checked;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1') || '{}');
}

function lines(ctx) {
  return Array.prototype.map.call(byId(ctx, 'skimView').querySelectorAll('.wo-skim-item'), function (li) {
    return li.className.match(/wo-skim-(heading|first|bold|last)/)[1] + ': ' + li.querySelector('.wo-skim-go').textContent;
  });
}

function asked(ctx) {
  return Array.prototype.map.call(byId(ctx, 'skimView').querySelectorAll('.wo-skim-ask'), function (p) { return p.textContent; });
}

function pointCards(ctx) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="point"]'));
}

test('Skim view is not in the view switch, nor the shortcut’s cycle, until Settings turns it on', async function () {
  var ctx = open([draft('doc-a', 'Case study', withBrief)]);
  assert.deepEqual(offered(ctx), [false, false], 'the top bar’s switch and the More sheet’s row');
  assert.equal(byId(ctx, 'settingSkimView').checked, false);
  assert.equal(ctx.App.setViewMode('skim'), 'review', 'asking for it changes nothing');
  ctx.App.setViewMode('review');
  assert.equal(ctx.App.getViewMode(), 'review');

  tick(ctx, 'settingSkimView', true);
  assert.deepEqual(offered(ctx), [true, true]);
  assert.equal(stored(ctx).skimView, true);
  assert.match(byId(ctx, 'minMarksBtn').getAttribute('aria-label'), /Next: Skim/);
  await appDom.closeApp(ctx.dom);
});

test('Skim view shows the title, headings, first sentences, bold text and last line in the page’s place', async function () {
  var ctx = open([draft('doc-a', 'Case study')], { skimView: true });
  var before = JSON.stringify(ctx.App.getDoc().blocks);
  byId(ctx, 'viewModeSwitch').querySelector('[data-mode="skim"]').click();
  assert.ok(ctx.doc.documentElement.classList.contains('wo-mode-skim'));
  assert.equal(stored(ctx).viewMode, 'skim');
  assert.equal(byId(ctx, 'skimView').querySelector('.wo-skim-title').textContent, 'Case study');
  assert.deepEqual(lines(ctx), [
    'first: The Joneses bought their 1930s semi in 2015.',
    'bold: Boldbills',
    'heading: The team',
    'first: Our directors met at university in 1998.',
    'heading: Heating',
    'first: The heat pump runs for an hour a day.',
    'last: Last lineCall us to see it.'
  ]);
  assert.deepEqual(asked(ctx), [], 'with the checks off, nothing is asked and no one thing is shown');
  assert.equal(byId(ctx, 'skimView').querySelector('.wo-skim-one'), null);
  assert.equal(JSON.stringify(ctx.App.getDoc().blocks), before, 'the draft is untouched');
  assert.ok(byId(ctx, 'editorContainer').querySelector('.wo-block'), 'the page is still there, only hidden');
  await appDom.closeApp(ctx.dom);
});

test('a line goes back to its paragraph, in the mode Skim was entered from', async function () {
  var ctx = open([draft('doc-a', 'Case study')], { skimView: true, viewMode: 'edits' });
  ctx.App.setViewMode('skim');
  var go = byId(ctx, 'skimView').querySelector('.wo-skim-go[data-block-id="doc-a-b2"]');
  go.click();
  assert.equal(ctx.App.getViewMode(), 'edits');
  assert.ok(byId(ctx, 'editorContainer').querySelector('[data-block-id="doc-a-b2"]').classList.contains('is-pulse'));
  await appDom.closeApp(ctx.dom);
});

test('with the checks on, the opening and an off-point section are asked, in Skim view and in the Lab', async function () {
  var ctx = open([draft('doc-a', 'Case study', withBrief), draft('doc-b', 'Other')], { skimView: true });
  var cards = pointCards(ctx);
  assert.equal(cards.length, 2);
  assert.match(cards[0].textContent, /Your point comes after the first sentence/);
  assert.match(cards[1].textContent, /This section’s first sentence doesn’t touch your one thing/);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="point"]'), 'the legend names the lens');

  ctx.App.setViewMode('skim');
  assert.equal(byId(ctx, 'skimView').querySelector('.wo-skim-one').textContent, 'Your one thing: ' + ONE_THING);
  assert.deepEqual(asked(ctx).length, 2);
  var flagged = Array.prototype.map.call(byId(ctx, 'skimView').querySelectorAll('.wo-skim-item.is-asked .wo-skim-go'), function (b) {
    return b.getAttribute('data-block-id');
  });
  assert.deepEqual(flagged, ['doc-a-b0', 'doc-a-b2']);

  ctx.App.switchDraft('doc-b');
  assert.deepEqual(asked(ctx), [], 'another draft with the checks off asks nothing');
  assert.equal(byId(ctx, 'skimView').querySelector('.wo-skim-title').textContent, 'Other');
  await appDom.closeApp(ctx.dom);
});

test('a one thing of more than one sentence is asked to be one', async function () {
  var meta = { clearWriting: true, brief: { oneThing: 'Warm homes. Low bills.' } };
  var ctx = open([draft('doc-a', 'Case study', meta)], { skimView: true, viewMode: 'skim' });
  assert.equal(ctx.App.getViewMode(), 'skim');
  assert.ok(asked(ctx).indexOf('Your one thing runs to 2 sentences. Can you say it in one?') !== -1);
  await appDom.closeApp(ctx.dom);
});

test('turning Skim view off in Settings leaves it for the mode before, and takes it out of the switch', async function () {
  var ctx = open([draft('doc-a', 'Case study')], { skimView: true, viewMode: 'write' });
  ctx.App.setViewMode('skim');
  tick(ctx, 'settingSkimView', false);
  assert.equal(ctx.App.getViewMode(), 'write');
  assert.deepEqual(offered(ctx), [false, false]);
  assert.equal(stored(ctx).skimView, false);
  assert.ok(!ctx.doc.documentElement.classList.contains('wo-mode-skim'));
  await appDom.closeApp(ctx.dom);
});

test('the shortcut’s cycle takes in Skim while it is on', async function () {
  var ctx = open([draft('doc-a', 'Case study')], { skimView: true, viewMode: 'review' });
  var next = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.mode'; })[0];
  ctx.App.runCommand(next);
  assert.equal(ctx.App.getViewMode(), 'skim');
  ctx.App.runCommand(next);
  assert.equal(ctx.App.getViewMode(), 'write');
  await appDom.closeApp(ctx.dom);
});

// Specific, and a strong end (issue #42, slice CM6): with the checks on, a vague word is asked for
// the number or the telling detail and a weak last paragraph for the next step and the brief's
// call to action, in the Lab and, for the ending, under Skim view's last line. Off, nothing shows.

var VAGUE_END = [
  ['p', 'A Passivhaus retrofit keeps the house warm, and the bills fall significantly.'],
  ['p', 'If you have any questions, don’t hesitate to contact us.']
];

function vagueDraft(id, meta) {
  return {
    id: id, title: 'Vague', updatedAt: 2, overflow: [], meta: meta || {},
    blocks: VAGUE_END.map(function (b, i) { return { id: id + '-b' + i, type: b[0], variants: [b[1]], activeVariant: 0 }; })
  };
}

function cards(ctx, lens) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'));
}

test('with the checks off, vague words and a weak ending show nothing', async function () {
  var ctx = open([vagueDraft('doc-a')], { skimView: true });
  assert.deepEqual(cards(ctx, 'vague'), []);
  assert.deepEqual(cards(ctx, 'end'), []);
  assert.doesNotMatch(byId(ctx, 'labFindingsList').textContent, /telling detail|weak ending/);
  ctx.App.setViewMode('skim');
  assert.deepEqual(asked(ctx), []);
  await appDom.closeApp(ctx.dom);
});

test('turned on, a vague word and a weak ending are asked, with the brief’s call to action', async function () {
  var meta = { clearWriting: true, brief: { oneThing: ONE_THING, callToAction: 'Book a visit to the house in Leeds.' } };
  var ctx = open([vagueDraft('doc-a', meta)], { skimView: true });
  var vague = cards(ctx, 'vague');
  assert.equal(vague.length, 1);
  assert.match(vague[0].textContent, /“significantly”: how much, how many, or what exactly\? Give the number or the telling detail\./);
  var end = cards(ctx, 'end');
  assert.equal(end.length, 1);
  assert.match(end[0].textContent, /“any questions”, “don’t hesitate”: a weak ending\. What is the next step for the reader, and when\?/);
  assert.match(end[0].textContent, /Your call to action isn’t in the last paragraph: “Book a visit to the house in Leeds\.” Does the ending ask for it\?/);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="vague"]'));
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="end"]'));

  ctx.App.setViewMode('skim');
  var last = byId(ctx, 'skimView').querySelector('.wo-skim-item.is-asked .wo-skim-go[data-block-id="doc-a-b1"]');
  assert.ok(last, 'the last line carries the ending’s questions');
  assert.equal(last.querySelector('.wo-skim-label').textContent, 'Last line');
  assert.equal(asked(ctx).length, 2, 'the weak ending and the call to action; the opening says the point');
  await appDom.closeApp(ctx.dom);
});

// U15 (issue #21, the owner's decision of 15 December 2026): focus mode's dots are the view modes,
// so Skim gets a fourth dot, at the same spacing, while Settings turns Skim view on.
function dots(ctx) {
  return Array.prototype.map.call(byId(ctx, 'minMarksBtn').querySelectorAll('.wo-mid-dot'), function (c) {
    return c.getAttribute('data-dot') + '@' + c.getAttribute('cx');
  });
}

test('focus mode’s dots are three without Skim view and four with it, the fourth Skim’s and lit in Skim', async function () {
  var ctx = open([draft('doc-a', 'Case study')]);
  var svg = byId(ctx, 'minMarksBtn').querySelector('svg');
  assert.deepEqual(dots(ctx), ['write@4.5', 'edits@13', 'review@21.5']);
  assert.equal(svg.getAttribute('viewBox'), '0 0 26 17');

  tick(ctx, 'settingSkimView', true);
  assert.deepEqual(dots(ctx), ['write@4.5', 'edits@13', 'review@21.5', 'skim@30'], 'the same 8.5 between them');
  assert.equal(svg.getAttribute('viewBox'), '0 0 34.5 17', 'the box widens by one step');
  assert.equal(svg.querySelector('.wo-mid-on').getAttribute('width'), '34.5', 'the line under them too');
  assert.equal(byId(ctx, 'minMarksBtn').getAttribute('data-dots'), '4');

  ctx.App.setViewMode('review');
  byId(ctx, 'minMarksBtn').click();
  assert.equal(ctx.App.getViewMode(), 'skim', 'the dots cycle through Skim, as the switch does');
  assert.equal(byId(ctx, 'minMarksBtn').getAttribute('data-mode'), 'skim', 'the fourth dot is lit');
  byId(ctx, 'minMarksBtn').click();
  assert.equal(ctx.App.getViewMode(), 'write');

  tick(ctx, 'settingSkimView', false);
  assert.deepEqual(dots(ctx), ['write@4.5', 'edits@13', 'review@21.5'], 'off again, three');
  assert.equal(svg.getAttribute('viewBox'), '0 0 26 17');
  assert.equal(svg.querySelector('.wo-mid-on').getAttribute('width'), '26');
  await appDom.closeApp(ctx.dom);
});

test('opened with Skim view on and in Skim, the fourth dot is there and lit', async function () {
  var ctx = open([draft('doc-a', 'Case study')], { skimView: true, viewMode: 'skim' });
  assert.deepEqual(dots(ctx), ['write@4.5', 'edits@13', 'review@21.5', 'skim@30']);
  assert.equal(byId(ctx, 'minMarksBtn').getAttribute('data-mode'), 'skim');
  await appDom.closeApp(ctx.dom);
});

// U15 (issue #21, the owner's decision of 15 December 2026): Skim shows the draft's title once.
function titled(id, title) {
  var d = draft(id, title);
  d.blocks.unshift({ id: id + '-h', type: 'h1', variants: [title], activeVariant: 0 });
  return d;
}

function count(text, part) {
  return text.split(part).length - 1;
}

test('Skim view shows the title exactly once: the page\'s heading stays, Skim\'s own title line goes', async function () {
  var ctx = open([titled('doc-a', 'Case study')], { skimView: true });
  ctx.App.setViewMode('skim');
  var box = byId(ctx, 'skimView');
  assert.equal(count(box.textContent, 'Case study'), 1);
  assert.equal(box.querySelector('.wo-skim-title'), null, 'no title line of Skim\'s own');
  assert.equal(box.querySelector('.wo-skim-heading .wo-skim-go').textContent, 'Case study', 'the page\'s title, as a line that goes to it');
  assert.deepEqual(lines(ctx).slice(1), [
    'first: The Joneses bought their 1930s semi in 2015.',
    'bold: Boldbills',
    'heading: The team',
    'first: Our directors met at university in 1998.',
    'heading: Heating',
    'first: The heat pump runs for an hour a day.',
    'last: Last lineCall us to see it.'
  ], 'everything else in Skim is as it was');
  await appDom.closeApp(ctx.dom);
});

test('a draft with no heading for its title keeps Skim\'s title line, so the title still shows once', async function () {
  var ctx = open([draft('doc-a', 'Case study')], { skimView: true });
  ctx.App.setViewMode('skim');
  var box = byId(ctx, 'skimView');
  assert.equal(count(box.textContent, 'Case study'), 1);
  assert.equal(box.querySelector('.wo-skim-title').textContent, 'Case study');
  await appDom.closeApp(ctx.dom);
});
