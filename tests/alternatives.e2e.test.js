'use strict';

// Alternatives beside the word (slice 7 of docs/reviews/2026-12-11-ui-slices.md), in jsdom: the
// popover no longer docks at the left edge; each take is read in its sentence and marked as yours
// or suggested, the take on the page as showing; the main action keeps the take by name, the
// rarer ones are under More, and the keys are listed at the foot. Placement is in Chromium
// (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open(width) {
  return appDom.open({ width: width || 1400 });
}

function texts(doc, selector) {
  return Array.prototype.map.call(doc.querySelectorAll(selector), function (n) { return n.textContent; });
}

function press(ctx, target, key, mods) {
  var m = mods || {};
  var ev = new ctx.win.KeyboardEvent('keydown', { key: key, ctrlKey: Boolean(m.ctrl), bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
}

test('a word\'s takes are read in their sentence beside the word, not docked at the edge', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click(); // {older || >earlier || previous}

  assert.ok(appDom.shown(ctx, 'altPopover'));
  assert.ok(!doc.getElementById('altPopover').classList.contains('is-docked'), 'no longer docks at the left edge');
  assert.ok(doc.querySelector('#altPopover .wo-alt-pointer'), 'a pointer names the word');
  assert.equal(doc.getElementById('altPopoverTitle'), null, 'no heading: the Word tab names the scope (slice U11a)');
  assert.ok(doc.getElementById('altTabWord').classList.contains('is-active'));

  var rows = doc.querySelectorAll('#altOptionsList .wo-alt-option-row');
  assert.equal(rows.length, 3);
  Array.prototype.forEach.call(rows, function (row) {
    var context = row.querySelectorAll('.wo-alt-context');
    assert.equal(context.length, 2, 'each take sits in its sentence');
    assert.equal(context[0].textContent, '…and hope the ');
    assert.equal(context[1].textContent, ' version is buried…');
  });
  assert.deepEqual(Array.prototype.map.call(rows, function (r) { return r.querySelector('.wo-alt-option-input').value; }), ['older', 'earlier', 'previous']);
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-prov'), ['you', 'you · showing', 'you']);
  assert.equal(doc.getElementById('altSettleBtn').textContent, 'Keep “earlier”');

  doc.querySelectorAll('#altOptionsList .wo-alt-radio')[0].click();
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'older');
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-prov'), ['you · showing', 'you', 'you']);
  assert.equal(doc.getElementById('altSettleBtn').textContent, 'Keep “older”');
});

test('suggested takes are marked as suggested', async function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  doc.getElementById('altNewInput').value = '??';
  doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(function (r) { setTimeout(r, 10); });
  var labels = texts(doc, '#altOptionsList .wo-alt-prov');
  assert.ok(labels.length > 3);
  assert.ok(labels.some(function (l) { return /^suggested/.test(l); }), labels.join(', '));
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-prov.is-bot').length, labels.filter(function (l) { return /^suggested/.test(l); }).length);
});

test('Keep, Blind A/B and More: Switch with other choices…, Keep this, set the others aside, and Clear suggestions are under More', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  var more = doc.getElementById('altMoreBtn');
  assert.ok(more, 'a More button');
  assert.equal(more.getAttribute('aria-expanded'), 'false');
  assert.ok(!appDom.shown(ctx, 'altMoreMenu'));
  more.click();
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.ok(appDom.shown(ctx, 'altMoreMenu'));
  var menu = doc.getElementById('altMoreMenu');
  ['altChordBtn', 'altStashUnusedBtn', 'altClearBotBtn'].forEach(function (id) {
    assert.ok(menu.contains(doc.getElementById(id)), id + ' is under More');
  });
  // Plain names, each with a one-line note (slice U11a, 5B1).
  assert.equal(doc.querySelector('#altChordBtn .wo-menu-label').textContent, 'Switch with other choices…');
  assert.match(doc.querySelector('#altChordBtn .wo-menu-note').textContent, /switching one switches them all/);
  assert.equal(doc.querySelector('#altStashUnusedBtn .wo-menu-label').textContent, 'Keep this, set the others aside');
  assert.equal(doc.querySelector('#altStashUnusedBtn .wo-menu-note').textContent, 'Keeps “earlier” and moves older and previous to Overflow, in case you want them later.');
  assert.equal(doc.getElementById('altClearBotBtn').textContent, 'Clear suggestions');
  more.click();
  assert.ok(!appDom.shown(ctx, 'altMoreMenu'));

  // Choosing an item closes the menu, and the foot names the keys.
  more.click();
  doc.getElementById('altStashUnusedBtn').click();
  assert.ok(!appDom.shown(ctx, 'altMoreMenu'));
  assert.ok(!appDom.shown(ctx, 'altPopover'), 'Stash unused settles the alternative');
  doc.querySelector('.wo-alt').click();
  var keys = doc.getElementById('altKeys').textContent;
  assert.match(keys, /↑\s*↓\s*try in place/);
  assert.match(keys, /Ctrl\+Enter\s*keep/);
  assert.match(keys, /Esc\s*close/);
});

test('with the popover open, Up and Down try the takes in place and Ctrl+Enter keeps one', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  doc.body.focus();
  press(ctx, doc.body, 'ArrowDown');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'previous');
  assert.equal(doc.getElementById('altSettleBtn').textContent, 'Keep “previous”');
  press(ctx, doc.body, 'ArrowUp');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'earlier');
  // In a take's text field the arrows stay the field's own.
  var input = doc.querySelectorAll('#altOptionsList .wo-alt-option-input')[0];
  input.focus();
  press(ctx, input, 'ArrowDown');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'older', 'focusing a take shows it; the arrow leaves it');

  var before = doc.querySelectorAll('.wo-alt').length;
  press(ctx, doc.body, 'Enter', { ctrl: true });
  assert.equal(doc.querySelectorAll('.wo-alt').length, before - 1);
  assert.ok(!appDom.shown(ctx, 'altPopover'));
  assert.match(ctx.App.getDoc().blocks[1].variants[0], /hope the older version/);
});

test('a paragraph\'s takes: the Paragraph tab is lit and Keep names the start of the take', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-gutter-btn.has-alts').click();
  assert.ok(appDom.shown(ctx, 'altPopover'));
  assert.ok(!doc.getElementById('altPopover').classList.contains('is-docked'));
  assert.ok(doc.getElementById('altTabParagraph').classList.contains('is-active'));
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-option-row').length, 2);
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-context').length, 0, 'a whole paragraph needs no context');
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-prov'), ['you · showing', 'you']);
  assert.match(doc.getElementById('altSettleBtn').textContent, /^Keep “.+…”$/);
});

// Who wrote each take, and his narrated behaviours (slice 15d, issue #21). Measured from Jason
// Fried's demo video; only the behaviours, in our words, are here.

function selectWord(ctx, editable, word) {
  var walker = ctx.doc.createTreeWalker(editable, ctx.win.NodeFilter.SHOW_TEXT);
  var node = walker.nextNode();
  while (node && node.nodeValue.indexOf(word) === -1) node = walker.nextNode();
  var at = node.nodeValue.indexOf(word);
  var range = ctx.doc.createRange();
  range.setStart(node, at);
  range.setEnd(node, at + word.length);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function rightClick(ctx, target) {
  target.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
}

function openDraft(ctx, markdown) {
  var Core = ctx.win.WriteOnCore;
  var draft = Core.parseWorkingMarkdown(markdown, { title: 'Takes' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

function sources(doc) {
  return Array.prototype.map.call(doc.querySelectorAll('#altOptionsList .wo-alt-option-row'), function (r) {
    return r.querySelector('.wo-alt-option-input').value + ':' + r.getAttribute('data-source');
  });
}

test('AI alternatives for a selection, from the right-click menu, open in the takes list marked as suggested', async function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nThe real problem is the scope.\n');
  var editable = doc.querySelectorAll('.wo-block .wo-editable')[1];
  selectWord(ctx, editable, 'problem');
  rightClick(ctx, editable);
  doc.getElementById('ctxSuggestBtn').click();
  await new Promise(function (r) { setTimeout(r, 10); });

  assert.ok(appDom.shown(ctx, 'altPopover'), 'the takes list opens');
  var rows = sources(doc);
  assert.equal(rows[0], 'problem:you', 'the word written is the author\'s');
  assert.ok(rows.length > 1, rows.join(', '));
  rows.slice(1).forEach(function (r) { assert.match(r, /:offline$/); });
  assert.match(texts(doc, '#altOptionsList .wo-alt-prov')[1], /^suggested offline/);
  var take = rows[1].split(':')[0];
  assert.equal(draft.meta.botOptions[take], 'offline', 'the source is kept in the draft');
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].title, 'Suggested by the offline generator');
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-radio')[0].title, 'Written by you');
});

test('a take the author types is theirs; takes marked as suggested before sources were kept read as AI', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nThe {bright || >gleaming} lamp.\n');
  draft.meta.botOptions = { gleaming: true };
  ctx.App.switchDraft(draft.id);
  doc.querySelector('.wo-alt').click();
  doc.getElementById('altNewInput').value = 'glowing';
  doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(sources(doc), ['bright:you', 'gleaming:ai', 'glowing:you']);
  assert.equal(draft.meta.botOptions.glowing, undefined, 'nothing is recorded for the author');
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-prov'), ['you', 'suggested by AI', 'you · showing']);
});

test('Blind A/B keeps who wrote each take hidden', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nThe {bright || >gleaming} lamp.\n');
  draft.meta.botOptions = { gleaming: 'ai' };
  doc.querySelector('.wo-alt').click();
  doc.getElementById('altBlindSettleBtn').click();
  var modal = doc.getElementById('blindSettleModal');
  assert.ok(!modal.classList.contains('wo-hidden'));
  assert.equal(modal.querySelectorAll('[data-source], .wo-alt-prov').length, 0);
  assert.doesNotMatch(modal.textContent, /suggested|Written by you/);
});

test('the showing take\'s dot is lit, so a dot past the first says the page shows a variation', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  openDraft(ctx, '# Notes\n\nMuch of the {>tension || pressure || struggle} comes from trying.\n');
  function lit() {
    return Array.prototype.map.call(doc.querySelectorAll('#editorContainer .wo-alt .wo-alt-dot'), function (d) { return d.classList.contains('is-active'); });
  }
  assert.deepEqual(lit(), [true, false, false], 'the original showing: the first dot');
  var alt = doc.querySelector('#editorContainer .wo-alt');
  alt.dispatchEvent(new ctx.win.MouseEvent('mouseover', { bubbles: true }));
  press(ctx, doc.body, 'ArrowDown');
  assert.equal(doc.querySelector('#editorContainer .wo-alt .wo-alt-label').textContent, 'pressure', 'hovering and an arrow try the next take in place');
  assert.deepEqual(lit(), [false, true, false], 'a variation: the middle dot');
});

test('hovering a paragraph with takes and pressing the arrows tries its takes in place', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\n:::alt [1]\nThe first way to say it.\n---\nA second way to say it.\n---\nA third.\n:::\n\nAnother paragraph.\n');
  var block = doc.querySelectorAll('.wo-block')[1];
  block.dispatchEvent(new ctx.win.MouseEvent('mouseover', { bubbles: true }));
  press(ctx, doc.body, 'ArrowDown');
  assert.equal(draft.blocks[1].activeVariant, 1);
  press(ctx, doc.body, 'ArrowUp');
  press(ctx, doc.body, 'ArrowUp');
  assert.equal(draft.blocks[1].activeVariant, 2, 'it wraps round');

  // Typing in the page, the arrows stay the caret's.
  var editable = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-editable');
  editable.focus();
  doc.querySelectorAll('.wo-block')[1].dispatchEvent(new ctx.win.MouseEvent('mouseover', { bubbles: true }));
  press(ctx, editable, 'ArrowDown');
  assert.equal(draft.blocks[1].activeVariant, 2);

  // Off the paragraph, the arrows are the page's again.
  doc.querySelectorAll('.wo-block')[1].dispatchEvent(new ctx.win.MouseEvent('mouseout', { bubbles: true, relatedTarget: doc.body }));
  doc.body.focus();
  press(ctx, doc.body, 'ArrowDown');
  assert.equal(draft.blocks[1].activeVariant, 2);
});

test('selected text is stashed in Overflow from the right-click menu', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nKeep this. Stash this aside for later.\n');
  var editable = doc.querySelectorAll('.wo-block .wo-editable')[1];
  selectWord(ctx, editable, 'Stash this aside for later.');
  rightClick(ctx, editable);
  doc.getElementById('ctxOverflowBtn').click();
  assert.match(draft.blocks[1].variants[0], /^Keep this\.\s*$/);
  var stashed = JSON.stringify(ctx.App.getState().overflowItems || draft.overflow || draft.meta);
  assert.match(stashed, /Stash this aside for later\./);
});

test('Ghost from the right-click menu dims a selection, and Revive brings it back', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nKeep this. Maybe lose this.\n');
  var editable = doc.querySelectorAll('.wo-block .wo-editable')[1];
  selectWord(ctx, editable, 'Maybe lose this.');
  rightClick(ctx, editable);
  doc.getElementById('ctxGhostBtn').click();
  var ghost = doc.querySelector('.wo-block .wo-ghost');
  assert.ok(ghost, 'the selection is ghosted');
  assert.equal(ghost.textContent.trim(), 'Maybe lose this.');
  rightClick(ctx, ghost);
  assert.ok(appDom.shown(ctx, 'ctxRestoreGhostBtn'));
  doc.getElementById('ctxRestoreGhostBtn').click();
  assert.equal(doc.querySelector('.wo-block .wo-ghost'), null);
  assert.equal(draft.blocks[1].variants[0], 'Keep this. Maybe lose this.');
});

// Slice 15e: Midnight blue's takes list keeps only the takes and the row they're typed in, so the
// rarer actions on a take are on the right-click menu (a word's) and the paragraph menu (a
// paragraph's), in every theme.
test('Blind A/B, Stash unused, Switch with other choices and Clear suggestions are on the right-click menu of a take', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nThe {bright || >gleaming} lamp and the {old || worn} rope.\n');
  draft.meta.botOptions = { gleaming: 'ai' };
  var ids = ['ctxBlindAltBtn', 'ctxStashUnusedBtn', 'ctxChordAltBtn', 'ctxClearBotBtn'];
  var editable = doc.querySelectorAll('.wo-block .wo-editable')[1];
  rightClick(ctx, editable);
  ids.forEach(function (id) { assert.ok(!appDom.shown(ctx, id), id + ' only on a take'); });

  rightClick(ctx, doc.querySelector('.wo-alt'));
  ids.forEach(function (id) { assert.ok(appDom.shown(ctx, id), id + ' on a take'); });
  assert.deepEqual(ids.map(function (id) { return doc.getElementById(id).textContent.trim(); }),
    ['Blind A/B…', 'Stash unused takes', 'Switch with other choices…', 'Clear suggestions']);
  doc.getElementById('ctxBlindAltBtn').click();
  assert.ok(!doc.getElementById('blindSettleModal').classList.contains('wo-hidden'), 'Blind A/B opens');
  doc.getElementById('closeBlindSettleBtn').click();

  rightClick(ctx, doc.querySelectorAll('.wo-alt')[1]);
  doc.getElementById('ctxStashUnusedBtn').click();
  assert.match(draft.blocks[1].variants[0], /the old rope\.$/, 'the take showing is kept');
  assert.match(JSON.stringify(draft.overflow || draft.meta), /worn/, 'and the other goes to Overflow');

  rightClick(ctx, doc.querySelector('.wo-alt'));
  doc.getElementById('ctxChordAltBtn').click();
  assert.match(draft.blocks[1].variants[0], /\{#\d+:/, 'the take is linked into a chord');

  rightClick(ctx, doc.querySelector('.wo-alt'));
  doc.getElementById('ctxClearBotBtn').click();
  assert.doesNotMatch(draft.blocks[1].variants[0], /gleaming/, 'the suggestion goes');
});

test('Blind A/B and Stash unused are on the paragraph menu of a paragraph with takes', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nThe first way.\n');
  draft.blocks[1].variants = ['The first way.', 'The second way.'];
  ctx.App.switchDraft(draft.id);
  var gutter = function () { return doc.querySelectorAll('.wo-gutter-btn')[1]; };
  gutter().dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  assert.ok(appDom.shown(ctx, 'blockMenu'));
  assert.equal(doc.getElementById('blkBlindAltBtn').disabled, false);
  doc.getElementById('blkBlindAltBtn').click();
  assert.ok(!doc.getElementById('blindSettleModal').classList.contains('wo-hidden'), 'Blind A/B opens');
  doc.getElementById('blindChooseRightBtn').click();
  assert.ok(doc.getElementById('blindSettleModal').classList.contains('wo-hidden'), 'one round picks the winner');
  assert.equal(draft.blocks[1].variants.length, 2, 'both takes are kept');
  assert.equal(ctx.App.getState().altTarget, null, 'no closed take is left as the one open');

  gutter().dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  var showing = draft.blocks[1].variants[draft.blocks[1].activeVariant];
  var other = draft.blocks[1].variants.filter(function (v) { return v !== showing; })[0];
  doc.getElementById('blkStashUnusedBtn').click();
  assert.equal(JSON.stringify(draft.blocks[1].variants), JSON.stringify([showing]), 'the take showing is kept');
  assert.ok(JSON.stringify(draft.overflow || draft.meta).indexOf(other) !== -1, 'and the other goes to Overflow');
});

// Slice 15f: in Midnight blue a take typed in the list's last row shows on the page as it's
// typed, as the reference's does, without becoming a take until Return. "??" previews nothing.
function openMidnight(theme) {
  return appDom.open({ settings: { theme: theme || 'jason-midnight', viewMode: 'edits' }, width: 1548 });
}

function typeTake(ctx, value) {
  var input = ctx.doc.getElementById('altNewInput');
  input.value = value;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function markdownOf(ctx) {
  return ctx.win.WriteOnCore.serializeWorkingMarkdown(ctx.App.getDoc());
}

test('Midnight blue: a word\'s take previews on the page as it is typed, and is added only on Return', function () {
  var ctx = openMidnight();
  var doc = ctx.doc;
  openDraft(ctx, '# Notes\n\nThe {bright || >gleaming} lamp.\n');
  var before = markdownOf(ctx);
  doc.querySelector('.wo-alt').click();
  var label = function () { return doc.querySelector('.wo-block .wo-alt .wo-alt-label').textContent; };
  assert.equal(label(), 'gleaming');

  typeTake(ctx, 'glow');
  assert.equal(label(), 'glow', 'the page shows the take being typed');
  assert.ok(doc.querySelector('.wo-alt').classList.contains('is-previewing'));
  typeTake(ctx, 'glowing  softly');
  assert.equal(label(), 'glowing softly');
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-option-row').length, 2, 'no take is added while typing');
  assert.equal(markdownOf(ctx), before, 'the draft is unchanged while typing');

  typeTake(ctx, '?? warmer');
  assert.equal(label(), 'gleaming', '"??" asks for suggestions: nothing to preview');
  assert.ok(!doc.querySelector('.wo-alt').classList.contains('is-previewing'));
  typeTake(ctx, '');
  assert.equal(label(), 'gleaming');

  typeTake(ctx, 'glowing');
  doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  assert.deepEqual(sources(doc), ['bright:you', 'gleaming:you', 'glowing:you']);
  assert.equal(label(), 'glowing', 'Return adds it, showing');
  assert.equal(doc.querySelectorAll('.is-previewing').length, 0);
  assert.match(markdownOf(ctx), /\{bright \|\| gleaming \|\| >glowing\}/);
});

test('Midnight blue: leaving the row or closing the takes puts the showing take back', function () {
  var ctx = openMidnight();
  var doc = ctx.doc;
  openDraft(ctx, '# Notes\n\nThe {bright || >gleaming} lamp.\n');
  doc.querySelector('.wo-alt').click();
  typeTake(ctx, 'dim');
  doc.getElementById('altNewInput').dispatchEvent(new ctx.win.Event('blur'));
  assert.equal(doc.querySelector('.wo-block .wo-alt .wo-alt-label').textContent, 'gleaming', 'blur restores the page');

  typeTake(ctx, 'dim');
  press(ctx, doc.getElementById('altNewInput'), 'Escape');
  assert.equal(doc.querySelector('.wo-block .wo-alt .wo-alt-label').textContent, 'gleaming', 'Esc restores the page');
  assert.equal(doc.querySelectorAll('.is-previewing').length, 0);
});

test('Midnight blue: a paragraph\'s take previews in place of the paragraph, the draft untouched', function () {
  var ctx = openMidnight();
  var doc = ctx.doc;
  var before = markdownOf(ctx);
  var gutter = doc.querySelector('.wo-gutter-btn.has-alts');
  var block = gutter.closest('.wo-block');
  var editable = block.querySelector('.wo-editable');
  var shownText = editable.textContent;
  gutter.click();
  assert.ok(block.classList.contains('is-alt-target'), 'the paragraph whose takes are open is the one set apart');
  assert.equal(ctx.doc.querySelectorAll('.wo-block.is-alt-target').length, 1);
  typeTake(ctx, 'A paragraph typed afresh.');
  var preview = block.querySelector('.wo-take-preview');
  assert.ok(preview, 'the paragraph shows a preview');
  assert.equal(preview.textContent, 'A paragraph typed afresh.');
  assert.equal(preview.getAttribute('aria-hidden'), 'true');
  assert.ok(!preview.hasAttribute('contenteditable'));
  assert.ok(editable.classList.contains('is-previewed'), 'the paragraph itself is hidden, not changed');
  assert.equal(editable.textContent, shownText);
  assert.equal(markdownOf(ctx), before);
  typeTake(ctx, '');
  assert.equal(block.querySelector('.wo-take-preview'), null);
  assert.ok(!editable.classList.contains('is-previewed'));
});

test('other themes add a take on Return as before, with no preview while typing', function () {
  var ctx = openMidnight('dark');
  var doc = ctx.doc;
  openDraft(ctx, '# Notes\n\nThe {bright || >gleaming} lamp.\n');
  doc.querySelector('.wo-alt').click();
  typeTake(ctx, 'glow');
  assert.equal(doc.querySelector('.wo-block .wo-alt .wo-alt-label').textContent, 'gleaming');
  assert.equal(doc.querySelectorAll('.is-previewing, .wo-take-preview').length, 0);
});

// Slice U11a (issue #21, the owner's iPad feedback of 13 December 2026, 1A): opening a tab never
// changes the draft; a paragraph's takes read as they will print, Edit opens the raw text; with
// one take the tab offers "Write another take".

function blocksNow(ctx) {
  return JSON.stringify(ctx.App.getDoc().blocks);
}

function paragraphWithTakes(ctx) {
  return ctx.App.getDoc().blocks.filter(function (b) { return b.variants.length > 1; })[0];
}

test('opening the Word, Sentence and Paragraph tabs leaves the draft as it was', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var before = blocksNow(ctx);
  doc.querySelector('.wo-alt').click();
  ['altTabSentence', 'altTabParagraph', 'altTabWord', 'altTabParagraph', 'altTabSentence'].forEach(function (id) {
    doc.querySelector('.wo-alt').click();
    doc.getElementById(id).click();
    assert.equal(blocksNow(ctx), before, id + ' changed the draft');
  });
  doc.querySelector('.wo-gutter-btn.has-alts').click();
  doc.getElementById('altTabParagraph').click();
  doc.getElementById('altTabSentence').click();
  assert.equal(blocksNow(ctx), before);
  assert.equal(doc.querySelectorAll('.wo-para-count, .wo-gutter-btn.has-alts').length >= 1, true);
});

test('a paragraph with one take shows it once and offers "Write another take", an editable copy', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var blk = ctx.App.getDoc().blocks[1];
  ctx.App.openBlockAltPopover(blk.id);
  assert.ok(appDom.shown(ctx, 'altOneTake'));
  assert.match(doc.getElementById('altOneTake').textContent, /One take so far[\s\S]*Write another take/, 'a take is called a take');
  assert.equal(blk.variants.length, 1, 'no copy pushed on opening');
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-option-row').length, 1);
  var read = doc.querySelector('#altOptionsList .wo-alt-read');
  assert.match(read.textContent, /^Most writing software treats a draft like code/);
  assert.doesNotMatch(read.textContent, /\{|\|\|/, 'no markup in the read view');
  assert.equal(doc.querySelector('#altOptionsList .wo-alt-read-choice').textContent, 'earlier', 'an inline choice shows its showing word, dotted');
  assert.equal(doc.getElementById('altSettleBtn').disabled, true, 'nothing to keep yet');

  doc.getElementById('altAnotherBtn').click();
  assert.equal(blk.variants.length, 2);
  assert.equal(blk.variants[1], blk.variants[0]);
  assert.ok(!appDom.shown(ctx, 'altOneTake'));
  var rows = doc.querySelectorAll('#altOptionsList .wo-alt-option-row');
  assert.equal(rows.length, 2);
  var editor = rows[1].querySelector('.wo-alt-option-textarea');
  assert.ok(!editor.classList.contains('wo-hidden'), 'the copy opens for editing');
  assert.equal(doc.activeElement, editor);
  assert.ok(appDom.shown(ctx, 'altParaHint'));
  assert.equal(doc.getElementById('altParaHint').textContent, 'Return adds a take · Shift+Return for a new line');
});

test('each paragraph take reads as it will print, its differences marked; Edit opens its raw text', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var blk = paragraphWithTakes(ctx);
  blk.variants = ['Frequently you hesitate over a single {word || >term}, and the piece truly needs it.', 'Often you stall over one word, and the piece needs it.'];
  blk.activeVariant = 0;
  ctx.App.switchDraft(ctx.App.getDoc().id);
  ctx.App.openBlockAltPopover(blk.id);
  assert.ok(appDom.shown(ctx, 'altReadKey'));
  var rows = doc.querySelectorAll('#altOptionsList .wo-alt-option-row');
  assert.equal(rows[0].querySelector('.wo-alt-read').textContent, 'Frequently you hesitate over a single term, and the piece truly needs it.');
  assert.equal(rows[0].querySelector('.wo-alt-read-choice').textContent, 'term');
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-option-row:nth-child(2) mark.wo-alt-diff'), ['Often', 'stall', 'one word,']);
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-option-row:nth-child(2) del.wo-alt-cut'), ['Frequently', 'hesitate', 'a single term,', 'truly']);
  Array.prototype.forEach.call(rows, function (row) {
    assert.ok(row.querySelector('.wo-alt-option-textarea').classList.contains('wo-hidden'), 'the raw text waits for Edit');
  });
  rows[1].querySelector('.wo-alt-edit-btn').click();
  var raw = rows[1].querySelector('.wo-alt-option-textarea');
  assert.ok(!raw.classList.contains('wo-hidden'));
  assert.equal(raw.value, 'Often you stall over one word, and the piece needs it.');
  assert.ok(rows[1].querySelector('.wo-alt-read').classList.contains('wo-hidden'));
  // Tapping a take's text opens it too: Midnight shows Edit only on a focused take.
  rows[0].querySelector('.wo-alt-read').click();
  assert.ok(!rows[0].querySelector('.wo-alt-option-textarea').classList.contains('wo-hidden'));
});

test('the Sentence tab on a word offers the sentence, made a take only by "Write another take"', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var before = blocksNow(ctx);
  doc.querySelector('.wo-alt').click(); // {older || >earlier || previous}
  doc.getElementById('altTabSentence').click();
  assert.ok(doc.getElementById('altTabSentence').classList.contains('is-active'));
  assert.ok(appDom.shown(ctx, 'altOneTake'));
  assert.equal(doc.querySelector('#altOptionsList .wo-alt-read').textContent, 'Most writing software treats a draft like code: you overwrite a line, save a copy, and hope the earlier version is buried somewhere in undo history.');
  assert.equal(blocksNow(ctx), before);
  doc.getElementById('altAnotherBtn').click();
  assert.notEqual(blocksNow(ctx), before);
  var inputs = doc.querySelectorAll('#altOptionsList .wo-alt-option-input');
  assert.equal(inputs.length, 2);
  assert.match(inputs[1].value, /^Most writing software .* and hope the earlier version is buried somewhere in undo history\.$/);
  assert.equal(doc.activeElement, inputs[1]);
});

test('Return in a paragraph take goes to the new take line; Shift+Return stays a line break', async function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-gutter-btn.has-alts').click();
  var row = doc.querySelectorAll('#altOptionsList .wo-alt-option-row')[1];
  row.querySelector('.wo-alt-edit-btn').click();
  var ta = row.querySelector('.wo-alt-option-textarea');
  var shift = new ctx.win.KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true });
  ta.dispatchEvent(shift);
  assert.equal(shift.defaultPrevented, false, 'Shift+Return breaks the line');
  assert.equal(doc.activeElement, ta);
  var ret = press(ctx, ta, 'Enter');
  assert.equal(ret.defaultPrevented, true);
  assert.equal(doc.activeElement, doc.getElementById('altNewInput'));
  // The on-screen keyboard's Return: a bare line break, with no keydown first (a later task).
  await new Promise(function (r) { setTimeout(r, 0); });
  row = doc.querySelectorAll('#altOptionsList .wo-alt-option-row')[1];
  row.querySelector('.wo-alt-edit-btn').click();
  ta = row.querySelector('.wo-alt-option-textarea');
  var br = new ctx.win.InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true });
  ta.dispatchEvent(br);
  assert.equal(br.defaultPrevented, true);
  assert.equal(doc.activeElement, doc.getElementById('altNewInput'));
});

test('a second ?? asks about the take the first one added, so it offers new words', async function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  async function ask() {
    doc.getElementById('altNewInput').value = '??';
    doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(function (r) { setTimeout(r, 10); });
    return Array.prototype.map.call(doc.querySelectorAll('#altOptionsList .wo-alt-option-input'), function (i) { return i.value; });
  }
  var first = await ask();
  var asked = doc.getElementById('altSettleBtn').textContent;
  assert.equal(asked, 'Keep “' + first[3] + '”', 'the first new take shows');
  var second = await ask();
  assert.ok(second.length > first.length, 'the second ?? added: ' + second.join(', '));
  assert.notEqual(doc.getElementById('altSettleBtn').textContent, asked, 'and moved on to its own new take');
});

test('on a Mac the keys line draws Return as a line, the ↩ kept as text to read aloud', function () {
  var dom = appDom.open({
    beforeParse: function (win) {
      Object.defineProperty(win.navigator, 'platform', { value: 'MacIntel', configurable: true });
    }
  }).dom;
  var doc = dom.window.document;
  doc.querySelector('.wo-alt').click();
  var keep = Array.prototype.filter.call(doc.querySelectorAll('#altKeys kbd'), function (k) { return k.querySelector('svg'); });
  assert.equal(keep.length, 1);
  assert.equal(keep[0].textContent, '⌘↩︎');
  assert.ok(keep[0].querySelector('svg.wo-key-return'));
  assert.ok(keep[0].querySelector('.wo-sr-only'));
});

// WH20 (issue #22, the owner's decision of 15 December 2026): "a" or "an" follows the take shown,
// with the one rule W13 made (src/articles.js); the change is a normal edit, so it undoes with it.
function openArticleDraft(text) {
  var draft = { id: 'd-wh20', title: 'Fruit', updatedAt: 2, blocks: [{ id: 'b-wh20', type: 'p', variants: [text], activeVariant: 0 }], overflow: [], meta: {} };
  return appDom.open({ drafts: [draft], width: 1400 });
}

function page(ctx) {
  return ctx.doc.querySelector('.wo-block[data-block-id="b-wh20"]').textContent.replace(/[⋮↑↓⁠]|\d\/\d/g, '');
}

function cleanMarkdown(ctx) {
  return ctx.win.WriteOnCore.serializeCleanMarkdown(ctx.App.getDoc()).trim();
}

test('switching takes changes "a" or "an" before them, on the page and in the Markdown, and back again', function () {
  var ctx = openArticleDraft('I ate an {orange || pear} today.');
  ctx.doc.querySelector('.wo-alt').click();

  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  assert.match(page(ctx), /I ate a pear today\./);
  assert.match(cleanMarkdown(ctx), /I ate a pear today\.$/);
  assert.equal(ctx.App.getDoc().blocks[0].variants[0], 'I ate a {orange || >pear} today.');

  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[0].click();
  assert.match(page(ctx), /I ate an orange today\./);
  assert.match(cleanMarkdown(ctx), /I ate an orange today\.$/);

  ctx.doc.getElementById('altNewInput').value = 'apple';
  ctx.doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[2].click();
  assert.match(cleanMarkdown(ctx), /I ate an apple today\.$/, 'a take typed and shown');

  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  ctx.doc.getElementById('altSettleBtn').click();
  assert.equal(ctx.App.getDoc().blocks[0].variants[0], 'I ate a pear today.', 'Keep keeps the take and its article');
  ctx.App.performUndo();
  assert.equal(ctx.App.getDoc().blocks[0].variants[0], 'I ate a {orange || >pear || apple} today.', 'Undo brings the takes back with the article that goes with the one shown');
  ctx.doc.querySelector('.wo-alt').click();
  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[0].click();
  assert.match(cleanMarkdown(ctx), /I ate an orange today\.$/);
});

test('a capital A starting the sentence keeps its case; Plan A inside a sentence stays', function () {
  var ctx = openArticleDraft('A {pear || apple} fell on Plan A {plots || orchards}.');
  var alts = ctx.doc.querySelectorAll('.wo-alt');
  alts[0].click();
  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  assert.match(cleanMarkdown(ctx), /An apple fell on Plan A plots\.$/);

  ctx.doc.querySelectorAll('.wo-alt')[1].click();
  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  assert.match(cleanMarkdown(ctx), /An apple fell on Plan A orchards\.$/);
});

// + Take on a take (stream #259, ED-01 A): with the caret on or in a take, Ctrl+/ and + Take open
// that take's list with the box for a new take focused; nothing is wrapped.

function caretIn(ctx, node, offset) {
  var range = ctx.doc.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function textNodeIn(ctx, el) {
  return ctx.doc.createTreeWalker(el, ctx.win.NodeFilter.SHOW_TEXT).nextNode();
}

var BEANS = '# Notes\n\nThe {beans || >lovely} morning came.\n';
var BEANS_SOURCE = 'The {beans || >lovely} morning came.';

function assertTakesOpenUnwrapped(ctx, draft) {
  assert.equal(draft.blocks[1].variants[0], BEANS_SOURCE, 'nothing is wrapped');
  assert.equal(ctx.doc.querySelectorAll('.wo-block .wo-alt').length, 1);
  assert.equal(ctx.doc.querySelectorAll('.wo-block .wo-editable')[1].textContent.indexOf('{'), -1, 'the page shows no braces');
  assert.ok(appDom.shown(ctx, 'altPopover'), 'the take\'s list opens');
  assert.deepEqual(
    Array.prototype.map.call(ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-input'), function (i) { return i.value; }),
    ['beans', 'lovely']
  );
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('altNewInput'), 'with the box for a new take focused');
}

test('Ctrl+/ with the caret in a take opens that take\'s list, ready for a new take; nothing is wrapped', function () {
  var ctx = open(1400);
  var draft = openDraft(ctx, BEANS);
  var span = ctx.doc.querySelector('.wo-block .wo-alt');
  span.click();
  press(ctx, ctx.doc.getElementById('altNewInput'), 'Escape');
  ctx.doc.getElementById('altPopover').classList.add('wo-hidden');
  caretIn(ctx, textNodeIn(ctx, span), 2);
  ctx.App.runCommand({ run: 'inlineAlt' });
  assertTakesOpenUnwrapped(ctx, draft);
});

test('+ Take on a selection that reaches into a take opens the take\'s list instead of wrapping its markup', function () {
  var ctx = open(1400);
  var draft = openDraft(ctx, BEANS);
  var editable = ctx.doc.querySelectorAll('.wo-block .wo-editable')[1];
  var span = editable.querySelector('.wo-alt');
  var range = ctx.doc.createRange();
  range.setStart(editable.firstChild, 0);
  range.setEnd(textNodeIn(ctx, span), 3);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  ctx.doc.getElementById('selAltBtn').click();
  assertTakesOpenUnwrapped(ctx, draft);
});

test('+ Take on a plain word beside a take still makes a new take of that word', function () {
  var ctx = open(1400);
  var draft = openDraft(ctx, BEANS);
  var editable = ctx.doc.querySelectorAll('.wo-block .wo-editable')[1];
  selectWord(ctx, editable, 'morning');
  ctx.App.runCommand({ run: 'inlineAlt' });
  assert.equal(draft.blocks[1].variants[0], 'The {beans || >lovely} {morning || morning} came.');
});
