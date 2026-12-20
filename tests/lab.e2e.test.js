'use strict';

// The Lab as three things worth a look (slice 9 of docs/reviews/2026-12-11-ui-slices.md, mockup 6),
// in jsdom: three plain scores at the top, then the findings, most important first, each with its
// paragraph, a plain description and its remedy (a long sentence gets a shorter take, filler is
// ghosted, passive voice gets an active take, never Ghost), and each can be ignored. Trim,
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

test('the Lab opens on three plain counts, then the findings most important first', async function () {
  var ctx = open();
  var doc = ctx.doc;
  assert.deepEqual(texts(doc, '#labScores .wo-lab-score-label'), ['Long sentences', 'Passive verbs', 'Filler words']);
  assert.deepEqual(texts(doc, '#labScores .wo-lab-score-value'), ['1 of 4', '1', '2'], 'counts, not invented percentages');

  var list = cards(doc);
  assert.equal(list.length, 3);
  assert.deepEqual(list.map(function (c) { return c.querySelector('.wo-finding-place').textContent; }), ['¶ 3', '¶ 1', '¶ 2'], 'numbered from the first paragraph, the title not counted (DR4)');
  assert.match(list[0].textContent, /A very long sentence: 38 words/);
  assert.match(list[1].textContent, /Passive voice: “was written”/);
  assert.match(list[2].textContent, /Filler: “just”, “really”/);

  assert.ok(button(list[0], 'Try a shorter take'));
  assert.ok(button(list[1], 'Add an active take'));
  assert.equal(button(list[1], 'Ghost these'), undefined, 'passive voice is never ghosted');
  assert.ok(button(list[2], 'Ghost these'));
  assert.ok(!list.some(function (c) { return c.getAttribute('data-lens') === 'echo'; }), 'Echo Radar keeps its repeats in its own list');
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

test('Add an active take makes the passive words a take and opens it', async function () {
  var ctx = open();
  button(cards(ctx.doc)[1], 'Add an active take').click();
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

test('things to verify, the reader’s report, Trim, the style guides and the craft lenses fold away below; the bars have a legend', async function () {
  var ctx = open();
  var doc = ctx.doc;
  var folds = Array.prototype.slice.call(doc.querySelectorAll('#labDrawer details.wo-lab-fold:not(.wo-hidden)'));
  assert.deepEqual(folds.map(function (d) { return d.querySelector('summary').textContent.trim(); }),
    ['Things to verify 0', 'Reader’s report', 'Trim', 'Style guides', 'Craft lenses']);
  assert.ok(doc.getElementById('labPlan').classList.contains('wo-hidden'), 'Plan (issue #147, TS2) only with the checks on');
  assert.ok(folds.every(function (d) { return !d.open; }), 'folded until asked for');
  assert.ok(folds[0].contains(doc.getElementById('labVerifyList')), 'writing help item 11');
  assert.ok(folds[1].contains(doc.getElementById('readerReportBtn')), 'writing help item 12');
  assert.ok(folds[2].contains(doc.querySelector('.js-trim-btn')));
  assert.ok(folds[3].contains(doc.getElementById('labStyleGuidesSection')));
  assert.ok(folds[4].contains(doc.getElementById('labCraftSection')));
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

// Writing help, item 1 (issue #22): the Lab's findings are always this draft's; the style guides'
// and craft lenses' findings rank into the same list with the remedy chosen in one place; each
// lens has its colour and a legend line; quoted words aren't flagged.

var WEAK = [
  '# Notes',
  '',
  'We leverage the synergy. The plan was approved and the budget was reduced by the board.',
  '',
  'She called it “basically fine”, and we basically agreed.',
  ''
].join('\n');

function openDraft(md) {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  var state = ctx.App.getState();
  state.docs.unshift(ctx.Core.parseWorkingMarkdown(md, { title: 'Notes' }));
  ctx.App.switchDraft(state.docs[0].id);
  ctx.doc.getElementById('labToggleBtn').click();
  return ctx;
}

function cardFor(doc, pattern) {
  return cards(doc).filter(function (c) { return pattern.test(c.textContent); })[0];
}

test('the style guides’ findings rank into the list, with their lens and the remedy chosen in one place', async function () {
  var ctx = openDraft(WEAK);
  var doc = ctx.doc;
  var passive = cardFor(doc, /Passive voice/);
  assert.match(passive.textContent, /“was approved”, “was reduced”/, 'two passives in a paragraph are one card');
  assert.ok(button(passive, 'Add an active take'));
  assert.equal(cards(doc).filter(function (c) { return /Passive|Active Over Passive/.test(c.textContent); }).length, 1,
    'Orwell’s passives repeat nothing the Lab says');

  var swap = cardFor(doc, /“leverage” → “use”/);
  assert.ok(swap, 'a style guide’s finding is in the list worth a look');
  assert.equal(swap.getAttribute('data-lens'), 'style');
  assert.ok(swap.querySelector('.wo-lens-swatch.wo-lens-style'), 'with its lens’s colour');
  assert.equal(button(swap, 'Ghost it'), undefined);
  button(swap, 'Stack as a take').click();
  assert.match(source(ctx, 1), /\{leverage \|\| >use\}/, 'the better word is stacked as an alternative');
  await appDom.closeApp(ctx.dom);
});

test('the Style guides fold lists its findings with the same remedies: never Ghost for a passive or a long sentence', async function () {
  var long = 'The committee met on Tuesday and decided after a long debate that ran well past midnight and into the small hours that the plan would go ahead as drafted.';
  var ctx = openDraft('# Notes\n\n' + long + '\n\nThe plan was approved, and we utilize it.\n');
  ctx.App.toggleStyleGuide('orwell', true);
  ctx.App.toggleStyleGuide('plain', true);
  var fold = Array.prototype.slice.call(ctx.doc.querySelectorAll('#styleFindingsList .wo-finding-card'));
  assert.ok(fold.length >= 1);
  fold.forEach(function (c) {
    assert.equal(c.getAttribute('data-lens'), 'style');
    assert.equal(button(c, 'Ghost'), undefined, 'no bare Ghost button');
  });
  var all = cards(ctx.doc).map(function (c) { return c.textContent; }).join('\n');
  assert.ok(!/Plain English/.test(all), 'the long sentence is the Lab’s, said once');
  assert.deepEqual(texts(ctx.doc, '#styleScorecardGrid .wo-count-chip').map(function (t) { return t.replace(/\d+/, 'N'); }),
    ['Flags: N', 'Passive verbs: N', 'Words you could cut: N']);
  assert.ok(!/%/.test(ctx.doc.getElementById('styleScorecardGrid').textContent), 'no invented percentages');
  await appDom.closeApp(ctx.dom);
});

test('a lens legend names each lens in the list, in its colour', async function () {
  var ctx = openDraft(WEAK);
  var lines = Array.prototype.slice.call(ctx.doc.querySelectorAll('#labLensLegend .wo-lens-legend-line'));
  var ids = lines.map(function (l) { return l.getAttribute('data-lens'); });
  assert.deepEqual(ids, ['lab', 'style']);
  lines.forEach(function (l) {
    assert.ok(l.querySelector('.wo-lens-swatch.wo-lens-' + l.getAttribute('data-lens')));
  });
  await appDom.closeApp(ctx.dom);
});

test('quoted words are not flagged', async function () {
  var ctx = openDraft(WEAK);
  var filler = cardFor(ctx.doc, /Filler/);
  assert.match(filler.textContent, /Filler: “basically”\./, 'only the one outside the quotation');
  await appDom.closeApp(ctx.dom);
});

test('after replacing the draft through Source, every finding is the new draft’s', async function () {
  var ctx = openDraft(WEAK);
  var doc = ctx.doc;
  ctx.doc.querySelector('#labStyleGuidesSection').closest('details').open = true;
  assert.ok(cardFor(doc, /leverage/));
  ctx.App.toggleSourceMode();
  doc.getElementById('sourceTextarea').value = '# Notes\n\nWe utilize the stakeholders.\n';
  ctx.App.toggleSourceMode();
  var shown = doc.getElementById('labDrawer').textContent;
  assert.ok(!/leverage|synergy|approved/.test(shown), 'nothing from the replaced draft');
  assert.ok(cardFor(doc, /“stakeholders”/), 'the new draft’s findings');
  assert.ok(/stakeholders/.test(doc.getElementById('styleFindingsList').textContent));
  var marks = Array.prototype.map.call(doc.querySelectorAll('#editorContainer .wo-style-mark'), function (m) { return m.textContent; });
  assert.ok(marks.indexOf('leverage') === -1 && marks.indexOf('stakeholders') !== -1, 'and the marks on the page');
  await appDom.closeApp(ctx.dom);
});

test('each lens marks the page in its own colour', async function () {
  var ctx = openDraft(WEAK);
  ctx.App.toggleLabLens('filler', true);
  ctx.App.toggleLabLens('tone', true);
  var page = ctx.doc.getElementById('editorContainer');
  assert.ok(page.querySelector('.wo-lens-mark.wo-lens-filler'), 'the filler lens has its class');
  assert.ok(page.querySelector('.wo-style-mark.wo-lens-style'), 'the style guides have theirs');
  assert.ok(page.querySelector('.wo-lens-mark.wo-lens-filler').title, 'and say which lens marked them');
  var filler = page.querySelector('.wo-lens-mark.wo-lens-filler');
  assert.match(filler.previousSibling.textContent, /and we $/, 'the word the lens found, not the one in the quotation');
  var overlay = ctx.doc.getElementById('labGuideOverlay');
  ['grammar', 'weak', 'long', 'convoluted', 'tone', 'filler'].forEach(function (id) {
    assert.ok(overlay.querySelector('.wo-lens-swatch.wo-lens-' + id), id + ' has its colour beside its switch');
  });
  await appDom.closeApp(ctx.dom);
});

test('with the Abstraction Thermometer on, a paragraph with few concrete words joins the list', async function () {
  var ctx = openDraft('# Notes\n\nStrategy matters. Alignment drives value. Framework enables capability. Quality follows. Process wins out.\n');
  assert.equal(cardFor(ctx.doc, /Few concrete words/), undefined, 'not while the lens is off');
  var toggle = ctx.doc.getElementById('craftAbstractToggle');
  toggle.checked = true;
  toggle.dispatchEvent(new ctx.win.Event('change'));
  var card = cardFor(ctx.doc, /Few concrete words: 0 concrete, 7 abstract/);
  assert.ok(card);
  assert.equal(card.getAttribute('data-lens'), 'abstract');
  assert.ok(button(card, 'Show me'));
  assert.match(ctx.doc.querySelector('#editorContainer .wo-abstract-pill').textContent, /^0 concrete · 7 abstract/);
  await appDom.closeApp(ctx.dom);
});

test('a draft that disagrees with itself gets one consistency card per clash, a question with counts', async function () {
  var ctx = openDraft('# Notes\n\nWe organise the shelves and realise the plan.\n\nThen we organized it, and sent an email.\n\nLater an e-mail came.\n');
  var spelling = cardFor(ctx.doc, /-ise twice, -ize once: which\?/);
  assert.ok(spelling, 'the -ise and -ize clash');
  assert.equal(spelling.getAttribute('data-lens'), 'consistency');
  assert.match(spelling.textContent, /¶ 2/, 'at the paragraph where the draft first strays');
  assert.ok(button(spelling, 'Show me'), 'a question, never a fix');
  assert.ok(cardFor(ctx.doc, /“email” once, “e-mail” once: which\?/), 'the email and e-mail clash');
  var legend = Array.prototype.map.call(ctx.doc.querySelectorAll('#labLensLegend .wo-lens-legend-line'), function (l) { return l.getAttribute('data-lens'); });
  assert.ok(legend.indexOf('consistency') !== -1, 'the lens has its legend line');
  button(spelling, 'Ignore').click();
  assert.equal(cardFor(ctx.doc, /-ise twice/), undefined, 'ignored, it goes');
  await appDom.closeApp(ctx.dom);
});

test('a consistency card goes once the draft agrees with itself', async function () {
  var ctx = openDraft('# Notes\n\nWe organise the shelves.\n\nThen we organized it.\n');
  assert.ok(cardFor(ctx.doc, /-ise once, -ize once: which\?/));
  ctx.App.toggleSourceMode();
  ctx.doc.getElementById('sourceTextarea').value = '# Notes\n\nWe organise the shelves.\n\nThen we organised it.\n';
  ctx.App.toggleSourceMode();
  assert.equal(cardFor(ctx.doc, /which\?/), undefined, 'recomputed for the draft as it is now');
  await appDom.closeApp(ctx.dom);
});

test('quoted words are not counted as the author’s spelling', async function () {
  var ctx = openDraft('# Notes\n\nWe organise our notes; the memo said “we organize ours”.\n');
  assert.equal(cardFor(ctx.doc, /which\?/), undefined);
  await appDom.closeApp(ctx.dom);
});

// Writing help, item 2b (issue #22): likely slips, asked as questions, one card a paragraph.

test('a paragraph’s likely slips are one card of questions, and the draft is left as it was', async function () {
  var ctx = openDraft('# Notes\n\nWe could of gone, but its a long way.\n\nThey ate a apple.\n');
  var card = cardFor(ctx.doc, /“could of”: did you mean “could have”\?/);
  assert.ok(card, 'the slips in the first paragraph');
  assert.equal(card.getAttribute('data-lens'), 'slips');
  assert.match(card.textContent, /“its a”: did you mean “it’s a”\?/, 'both asked on one card');
  assert.match(card.textContent, /¶ 1/);
  assert.ok(button(card, 'Show me'), 'a question, never a fix');
  assert.ok(cardFor(ctx.doc, /“a apple”: did you mean “an apple”\?/), 'the next paragraph’s slip is its own card');
  var legend = Array.prototype.map.call(ctx.doc.querySelectorAll('#labLensLegend .wo-lens-legend-line'), function (l) { return l.getAttribute('data-lens'); });
  assert.ok(legend.indexOf('slips') !== -1, 'the lens has its legend line');
  button(card, 'Show me').click();
  button(card, 'Ignore').click();
  assert.equal(cardFor(ctx.doc, /could of/), undefined, 'ignored, it goes');
  assert.match(JSON.stringify(ctx.App.getState().docs[0].blocks), /We could of gone, but its a long way/, 'the author’s words are as they were');
  await appDom.closeApp(ctx.dom);
});

test('a slip card goes once the slip is mended, and quoted words are left alone', async function () {
  var ctx = openDraft('# Notes\n\nWe could of gone.\n\nShe said “we could of won”.\n');
  assert.equal(ctx.doc.querySelectorAll('#labFindingsList [data-lens="slips"]').length, 1, 'the quotation is not asked about');
  ctx.App.toggleSourceMode();
  ctx.doc.getElementById('sourceTextarea').value = '# Notes\n\nWe could have gone.\n\nShe said “we could of won”.\n';
  ctx.App.toggleSourceMode();
  assert.equal(ctx.doc.querySelectorAll('#labFindingsList [data-lens="slips"]').length, 0, 'recomputed for the draft as it is now');
  await appDom.closeApp(ctx.dom);
});

// Writing help, item 4a (issue #22): the phrase lists, asked as questions, one card a paragraph,
// with their sources and licences in the Lab.

test('a paragraph’s listed phrases are one card of questions, and the draft is left as it was', async function () {
  var ctx = openDraft('# Notes\n\nWe met in the event of rain; it was a blessing in disguise.\n\nExperts agree it worked.\n');
  var card = cardFor(ctx.doc, /“in the event of”: would “if” do\?/);
  assert.ok(card, 'the phrases in the first paragraph');
  assert.equal(card.getAttribute('data-lens'), 'phrases');
  assert.match(card.textContent, /“blessing in disguise”: a stock phrase\. Can you say it your own way\?/, 'both asked on one card');
  assert.ok(button(card, 'Show me'), 'a question, never a fix');
  assert.ok(cardFor(ctx.doc, /“Experts agree”: who, exactly\?/), 'the next paragraph’s phrase is its own card');
  var legend = Array.prototype.map.call(ctx.doc.querySelectorAll('#labLensLegend .wo-lens-legend-line'), function (l) { return l.getAttribute('data-lens'); });
  assert.ok(legend.indexOf('phrases') !== -1, 'the lens has its legend line');
  button(card, 'Show me').click();
  button(card, 'Ignore').click();
  assert.equal(cardFor(ctx.doc, /in the event of/), undefined, 'ignored, it goes');
  assert.match(JSON.stringify(ctx.App.getState().docs[0].blocks), /We met in the event of rain; it was a blessing in disguise/, 'the author’s words are as they were');
  await appDom.closeApp(ctx.dom);
});

test('a phrase card goes once the phrase does, quoted words are left alone, and the Lab’s filler is not asked twice', async function () {
  var ctx = openDraft('# Notes\n\nWe met in the event of rain in order to win.\n\nShe said “we met in the event of rain”.\n');
  assert.equal(ctx.doc.querySelectorAll('#labFindingsList [data-lens="phrases"]').length, 1, 'the quotation is not asked about');
  assert.doesNotMatch(cardFor(ctx.doc, /would “if” do/).textContent, /in order to/, 'the Lab already calls “in order to” filler');
  ctx.App.toggleSourceMode();
  ctx.doc.getElementById('sourceTextarea').value = '# Notes\n\nWe met if it rained, to win.\n\nShe said “we met in the event of rain”.\n';
  ctx.App.toggleSourceMode();
  assert.equal(ctx.doc.querySelectorAll('#labFindingsList [data-lens="phrases"]').length, 0, 'recomputed for the draft as it is now');
  await appDom.closeApp(ctx.dom);
});

test('the Lab credits each phrase list’s source with its version, licence and notice', async function () {
  var ctx = openDraft('# Notes\n\nPlain words.\n');
  var notes = ctx.doc.getElementById('labPhraseSources');
  assert.ok(notes, 'the licence notes are in the Lab');
  var items = notes.querySelectorAll('[data-source]');
  assert.deepEqual(Array.prototype.map.call(items, function (i) { return i.getAttribute('data-source'); }),
    ['too-wordy', 'no-cliches', 'retext-simplify', 'proselint', 'govuk', 'plainlanguage', 'write-on']);
  assert.match(items[4].textContent, /GOV\.UK[\s\S]*OGL-UK-3\.0[\s\S]*Contains public sector information licensed under the Open Government Licence v3\.0/);
  assert.match(items[5].textContent, /plainlanguage\.gov[\s\S]*Public domain/);
  assert.match(items[0].textContent, /too-wordy[\s\S]*0\.3\.6[\s\S]*MIT[\s\S]*Copyright \(c\) 2014 Matt Blair/);
  assert.match(items[3].textContent, /proselint[\s\S]*0\.16\.0[\s\S]*BSD-3-Clause[\s\S]*Redistribution and use/);
  await appDom.closeApp(ctx.dom);
});

// Writing help, item 4b (issue #22): the author's watch list and "never check", kept as
// settings, edited in Settings, and asked through the phrase lens.

function openDraftWith(md, settings) {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: { [appDom.KEYS.settings]: JSON.stringify(settings) } });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  var state = ctx.App.getState();
  state.docs.unshift(ctx.Core.parseWorkingMarkdown(md, { title: 'Notes' }));
  ctx.App.switchDraft(state.docs[0].id);
  ctx.doc.getElementById('labToggleBtn').click();
  return ctx;
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

function setField(ctx, id, value) {
  var field = ctx.doc.getElementById(id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function phraseCards(ctx) {
  return ctx.doc.querySelectorAll('#labFindingsList [data-lens="phrases"]');
}

test('the watch list is edited in Settings, kept with the settings, and asked in the Lab', async function () {
  var ctx = openDraft('# Notes\n\nIt was a pivot for every stakeholder.\n');
  assert.equal(cardFor(ctx.doc, /on your watch list/), undefined, 'nothing on the watch list yet');
  ctx.doc.getElementById('settingsBtn').click();
  ctx.doc.getElementById('settingsTab-checks').click(); // the phrase lists are in Checks (DR6)
  var field = ctx.doc.getElementById('settingPhraseWatchList');
  assert.equal(field.tagName, 'TEXTAREA');
  assert.equal(field.value, '');
  setField(ctx, 'settingPhraseWatchList', 'pivot\n\n Every  stakeholder \npivot\n');
  assert.equal(field.value, 'pivot\nEvery stakeholder', 'shown as kept');
  assert.deepEqual(storedSettings(ctx).phraseWatchList, ['pivot', 'Every stakeholder']);
  var card = cardFor(ctx.doc, /“pivot”: on your watch list\. Is it what you mean here\?/);
  assert.ok(card, 'asked in the Lab');
  assert.match(card.textContent, /“every stakeholder”: on your watch list/, 'both on one card');
  assert.match(JSON.stringify(ctx.App.getState().docs[0].blocks), /It was a pivot for every stakeholder\./, 'the words are as they were');
  await appDom.closeApp(ctx.dom);
});

test('"never check" is edited in Settings, and its phrases and turned-off lists are not asked', async function () {
  var ctx = openDraft('# Notes\n\nWe met in the event of rain; it was a blessing in disguise.\n\nExperts agree it worked.\n');
  ctx.doc.getElementById('settingsBtn').click();
  ctx.doc.getElementById('settingsTab-checks').click(); // the phrase lists are in Checks (DR6)
  var boxes = ctx.doc.querySelectorAll('#settingPhraseLists input[type="checkbox"][data-phrase-list]');
  assert.deepEqual(Array.prototype.map.call(boxes, function (b) { return b.getAttribute('data-phrase-list'); }),
    ['wordy', 'cliches', 'hedges', 'weasel', 'redundancies', 'zombie-nouns', 'govuk', 'plainlanguage']);
  assert.match(ctx.doc.getElementById('settingPhraseLists').textContent, /GOV\.UK words to avoid[\s\S]*plainlanguage\.gov phrases/);
  assert.ok(Array.prototype.every.call(boxes, function (b) { return b.checked; }), 'every list asked by default');
  assert.match(ctx.doc.getElementById('settingPhraseLists').textContent, /Weasel attributions/);
  var weasel = ctx.doc.querySelector('[data-phrase-list="weasel"]');
  weasel.checked = false;
  weasel.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.deepEqual(storedSettings(ctx).phraseListsOff, ['weasel']);
  assert.equal(cardFor(ctx.doc, /who, exactly\?/), undefined, 'a list turned off is not asked');
  setField(ctx, 'settingPhraseNeverCheck', 'In the event of');
  assert.deepEqual(storedSettings(ctx).phraseNeverCheck, ['In the event of']);
  var card = cardFor(ctx.doc, /blessing in disguise/);
  assert.doesNotMatch(card.textContent, /in the event of/, 'a phrase never to check is not asked');
  await appDom.closeApp(ctx.dom);
});

test('GOV.UK’s words to avoid and plainlanguage.gov’s phrases are asked in the Lab, each list its own box', async function () {
  var ctx = openDraft('# Notes\n\nWe will collaborate and liaise.\n\nWe pay on a monthly basis.\n');
  assert.ok(cardFor(ctx.doc, /“collaborate”: would “work with” do\?/), 'GOV.UK’s word is asked');
  assert.match(cardFor(ctx.doc, /“collaborate”/).textContent, /“liaise”: would “work with” or “work alongside” do\?/, 'both on one card');
  assert.ok(cardFor(ctx.doc, /“on a monthly basis”: would “monthly” do\?/), 'plainlanguage.gov’s phrase is asked');
  ctx.doc.getElementById('settingsBtn').click();
  ctx.doc.getElementById('settingsTab-checks').click(); // the phrase lists are in Checks (DR6)
  var govuk = ctx.doc.querySelector('[data-phrase-list="govuk"]');
  govuk.checked = false;
  govuk.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.deepEqual(storedSettings(ctx).phraseListsOff, ['govuk']);
  assert.equal(cardFor(ctx.doc, /“collaborate”/), undefined, 'GOV.UK’s list turned off is not asked');
  assert.ok(cardFor(ctx.doc, /“on a monthly basis”/), 'plainlanguage.gov’s list is still asked');
  assert.match(JSON.stringify(ctx.App.getState().docs[0].blocks), /We will collaborate and liaise\./, 'the words are as they were');
  await appDom.closeApp(ctx.dom);
});

test('a phrase card offers to never check each of its phrases', async function () {
  var ctx = openDraft('# Notes\n\nWe met in the event of rain; it was a blessing in disguise.\n');
  var card = cardFor(ctx.doc, /would “if” do\?/);
  assert.ok(button(card, 'Never check “blessing in disguise”'), 'one for each phrase');
  button(card, 'Never check “in the event of”').click();
  assert.deepEqual(storedSettings(ctx).phraseNeverCheck, ['in the event of']);
  assert.equal(phraseCards(ctx).length, 1, 'the card stays for the other phrase');
  assert.doesNotMatch(phraseCards(ctx)[0].textContent, /in the event of/);
  ctx.doc.getElementById('settingsBtn').click();
  assert.equal(ctx.doc.getElementById('settingPhraseNeverCheck').value, 'in the event of', 'shown in Settings');
  await appDom.closeApp(ctx.dom);
});

test('the watch list and "never check" are read back from storage, a bad value as none', async function () {
  var ctx = openDraftWith('# Notes\n\nIt was a pivot in the event of rain. Experts agree.\n', {
    phraseWatchList: ['pivot', 3], phraseNeverCheck: 'in the event of', phraseListsOff: ['weasel', 'nope']
  });
  var state = ctx.App.getState();
  assert.equal(JSON.stringify(state.settings.phraseWatchList), '["pivot","3"]');
  assert.equal(JSON.stringify(state.settings.phraseNeverCheck), '[]');
  assert.equal(JSON.stringify(state.settings.phraseListsOff), '["weasel"]');
  var card = cardFor(ctx.doc, /on your watch list/);
  assert.match(card.textContent, /would “if” do\?/, 'a list is still asked');
  assert.doesNotMatch(card.textContent, /who, exactly/, 'a list turned off stays off');
  ctx.doc.getElementById('settingsBtn').click();
  assert.equal(ctx.doc.getElementById('settingPhraseWatchList').value, 'pivot\n3');
  assert.equal(ctx.doc.querySelector('[data-phrase-list="weasel"]').checked, false);
  await appDom.closeApp(ctx.dom);
});
