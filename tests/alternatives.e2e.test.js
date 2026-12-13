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
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win, 'innerWidth', { value: width || 1400, configurable: true });
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function shown(doc, id) {
  var node = doc.getElementById(id);
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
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

  assert.ok(shown(doc, 'altPopover'));
  assert.ok(!doc.getElementById('altPopover').classList.contains('is-docked'), 'no longer docks at the left edge');
  assert.ok(doc.querySelector('#altPopover .wo-alt-pointer'), 'a pointer names the word');
  assert.equal(doc.getElementById('altPopoverTitle').textContent, 'Word · 3 takes');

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

// Offline, ?? only tightens a phrase (writing help item 6: no synonyms for a single word), so
// these suggestions are asked of a phrase with filler in it.
test('suggested takes are marked as suggested', async function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  openDraft(ctx, '# Notes\n\nWe {need the scope || really just need the whole scope || >truly need the scope} now.\n');
  doc.querySelector('.wo-alt').click();
  doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  doc.getElementById('altNewInput').value = '??';
  doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(function (r) { setTimeout(r, 10); });
  var labels = texts(doc, '#altOptionsList .wo-alt-prov');
  assert.ok(labels.length > 3);
  assert.ok(labels.some(function (l) { return /^suggested/.test(l); }), labels.join(', '));
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-prov.is-bot').length, labels.filter(function (l) { return /^suggested/.test(l); }).length);
});

test('Keep, Blind A/B and More: Link chord, Stash unused and Clear suggestions are under More', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  var more = doc.getElementById('altMoreBtn');
  assert.ok(more, 'a More button');
  assert.equal(more.getAttribute('aria-expanded'), 'false');
  assert.ok(!shown(doc, 'altMoreMenu'));
  more.click();
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.ok(shown(doc, 'altMoreMenu'));
  var menu = doc.getElementById('altMoreMenu');
  ['altChordBtn', 'altStashUnusedBtn', 'altClearBotBtn'].forEach(function (id) {
    assert.ok(menu.contains(doc.getElementById(id)), id + ' is under More');
  });
  assert.equal(doc.getElementById('altChordBtn').textContent, 'Link chord');
  assert.equal(doc.getElementById('altStashUnusedBtn').textContent, 'Stash unused');
  assert.equal(doc.getElementById('altClearBotBtn').textContent, 'Clear suggestions');
  more.click();
  assert.ok(!shown(doc, 'altMoreMenu'));

  // Choosing an item closes the menu, and the foot names the keys.
  more.click();
  doc.getElementById('altStashUnusedBtn').click();
  assert.ok(!shown(doc, 'altMoreMenu'));
  assert.ok(!shown(doc, 'altPopover'), 'Stash unused settles the alternative');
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
  assert.ok(!shown(doc, 'altPopover'));
  assert.match(ctx.App.getDoc().blocks[1].variants[0], /hope the older version/);
});

test('a paragraph\'s takes: the heading counts them and Keep names the start of the take', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-gutter-btn.has-alts').click();
  assert.ok(shown(doc, 'altPopover'));
  assert.ok(!doc.getElementById('altPopover').classList.contains('is-docked'));
  assert.equal(doc.getElementById('altPopoverTitle').textContent, 'Paragraph · 2 takes');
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
  var draft = openDraft(ctx, '# Notes\n\nThe problem is really just the whole scope.\n');
  var editable = doc.querySelectorAll('.wo-block .wo-editable')[1];
  selectWord(ctx, editable, 'really just the whole scope');
  rightClick(ctx, editable);
  doc.getElementById('ctxSuggestBtn').click();
  await new Promise(function (r) { setTimeout(r, 10); });

  assert.ok(shown(doc, 'altPopover'), 'the takes list opens');
  var rows = sources(doc);
  assert.equal(rows[0], 'really just the whole scope:you', 'the words written are the author\'s');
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
  assert.ok(shown(doc, 'ctxRestoreGhostBtn'));
  doc.getElementById('ctxRestoreGhostBtn').click();
  assert.equal(doc.querySelector('.wo-block .wo-ghost'), null);
  assert.equal(draft.blocks[1].variants[0], 'Keep this. Maybe lose this.');
});

// Slice 15e: Midnight blue's takes list keeps only the takes and the row they're typed in, so the
// rarer actions on a take are on the right-click menu (a word's) and the paragraph menu (a
// paragraph's), in every theme.
test('Blind A/B, Stash unused, Link chord and Clear suggestions are on the right-click menu of a take', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  var draft = openDraft(ctx, '# Notes\n\nThe {bright || >gleaming} lamp and the {old || worn} rope.\n');
  draft.meta.botOptions = { gleaming: 'ai' };
  var ids = ['ctxBlindAltBtn', 'ctxStashUnusedBtn', 'ctxChordAltBtn', 'ctxClearBotBtn'];
  var editable = doc.querySelectorAll('.wo-block .wo-editable')[1];
  rightClick(ctx, editable);
  ids.forEach(function (id) { assert.ok(!shown(doc, id), id + ' only on a take'); });

  rightClick(ctx, doc.querySelector('.wo-alt'));
  ids.forEach(function (id) { assert.ok(shown(doc, id), id + ' on a take'); });
  assert.deepEqual(ids.map(function (id) { return doc.getElementById(id).textContent.trim(); }),
    ['Blind A/B…', 'Stash Unused Takes', 'Link Chord', 'Clear Suggestions']);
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
  assert.ok(shown(doc, 'blockMenu'));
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
  var dom = appDom.openApp({
    storage: { writeon_settings_v1: JSON.stringify({ theme: theme || 'jason-midnight', viewMode: 'edits' }) },
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win, 'innerWidth', { value: 1548, configurable: true });
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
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
