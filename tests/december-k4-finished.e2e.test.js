'use strict';

// Stream #259 slice K4, fq-37 (from Q1 #340; ADR 0065): on a finished page the Lab's, Overflow's,
// Sources' and the Board's actions that would change the text are greyed and say why, not only
// refused when pressed; what does not change the text (Ignore, Show me, Copy, Edit a card, moving a
// card on the Board) stays; moved back to Drafts, each is a control again. In jsdom; the look and
// the keyboard are tests/december-k4.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var WALK = '# The slow walk\n\nMost mornings I really just walk to work the long way, basically.\n\nThe short way is very quick and loud, and in order to take it you ask nothing.\n';
var NOTICE = 'This piece is finished. Move back to Drafts to change it.';

function open(meta) {
  var ctx = appDom.open({ width: 1400 });
  var draft = ctx.Core.parseWorkingMarkdown(WALK, { title: 'The slow walk' });
  draft.overflow = [{ id: 'card1', text: 'Words set aside.', createdAt: 1 }];
  draft.meta.sourceCards = { sources: [{ id: 's1', title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' }], cards: [{ id: 'c1', sourceId: 's1', excerpt: 'Walking keeps the body busy.', page: '', note: '', createdAt: 1 }] };
  Object.assign(draft.meta, meta || { finished: true, finishedAt: Date.now() });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.id = draft.id;
  return ctx;
}

function draft(ctx) { return ctx.App.getState().docs.filter(function (d) { return d.id === ctx.id; })[0]; }
function words(ctx) { return ctx.Core.serializeWorkingMarkdown(draft(ctx)); }
function notices(ctx) {
  return Array.prototype.filter.call(byId(ctx, 'toastContainer').children, function (t) { return t.firstChild.textContent === NOTICE; });
}
function buttons(ctx, rootId, label) {
  return Array.prototype.filter.call(byId(ctx, rootId).querySelectorAll('button'), function (b) { return label.test(b.textContent); });
}
function off(btn) {
  return btn.getAttribute('aria-disabled') === 'true';
}
/** A greyed control says why: to a pointer by its title, to a screen reader by the line it is described by. */
function saysWhy(ctx, btn) {
  var by = ctx.doc.getElementById(btn.getAttribute('aria-describedby') || 'none');
  return btn.title === NOTICE && Boolean(by) && by.textContent === NOTICE;
}

test('on a finished page the Lab\'s actions that change the text are greyed and say why; Ignore and Show me are not', async function () {
  var ctx = open();
  ctx.App.toggleLabDrawer();
  await appDom.settle(ctx);
  var ghost = buttons(ctx, 'labDrawer', /^Ghost these$/);
  assert.ok(ghost.length > 0, 'the Lab found filler');
  ghost.forEach(function (btn) {
    assert.equal(off(btn), true);
    assert.equal(saysWhy(ctx, btn), true);
    assert.equal(btn.disabled, false, 'still reached by Tab, so the reason can be heard');
  });
  buttons(ctx, 'labDrawer', /^Ignore$/).concat(buttons(ctx, 'labDrawer', /^Show me$/)).forEach(function (btn) {
    assert.equal(off(btn), false, btn.textContent + ' changes no word');
    assert.equal(btn.hasAttribute('aria-describedby'), false);
  });
  ['trimWalkGhostBtn', 'trimWalkMakeCutsBtn', 'planAddEstimateBtn'].forEach(function (id) {
    assert.equal(off(byId(ctx, id)), true, id);
    assert.equal(saysWhy(ctx, byId(ctx, id)), true, id);
  });
  var before = words(ctx);
  ghost[0].click();
  await appDom.settle(ctx);
  assert.equal(words(ctx), before, 'pressed all the same, it changes nothing');
  assert.equal(notices(ctx).length, 1, 'and the reason is said, with the way to change the piece');
  assert.equal(notices(ctx)[0].querySelector('button').textContent, 'Move back to Drafts');
  var ignored = buttons(ctx, 'labDrawer', /^Ignore$/).length;
  buttons(ctx, 'labDrawer', /^Ignore$/)[0].click();
  await appDom.settle(ctx);
  assert.equal(buttons(ctx, 'labDrawer', /^Ignore$/).length, ignored - 1, 'Ignore still works');
  assert.equal(buttons(ctx, 'labDrawer', /^Ghost these$/).every(off), true, 'the Lab drawn again: still greyed');
  await appDom.closeApp(ctx.dom);
});

test('Overflow\'s Use and a source card\'s Add to essay are greyed and say why; Edit, Copy and Delete are not', async function () {
  var ctx = open();
  ctx.App.toggleOverflowDrawer();
  var use = buttons(ctx, 'overflowDrawer', /^Use$/)[0];
  assert.equal(off(use), true);
  assert.equal(saysWhy(ctx, use), true);
  ['Edit', 'Copy', 'Delete'].forEach(function (label) {
    assert.equal(off(buttons(ctx, 'overflowDrawer', new RegExp('^' + label + '$'))[0]), false, label);
  });
  var before = words(ctx);
  use.click();
  await appDom.settle(ctx);
  assert.equal(words(ctx), before);
  assert.equal(draft(ctx).overflow.length, 1, 'the card is still in Overflow');
  assert.equal(notices(ctx).length, 1);

  byId(ctx, 'sourcesTab').click();
  var add = buttons(ctx, 'overflowDrawer', /^Add to essay$/)[0];
  assert.equal(off(add), true);
  assert.equal(saysWhy(ctx, add), true);
  add.click();
  await appDom.settle(ctx);
  assert.equal(words(ctx), before);
  await appDom.closeApp(ctx.dom);
});

test('the Board\'s Apply is greyed on a finished page and says why; moved back to Drafts, every one is a control again', async function () {
  var ctx = open();
  assert.equal(off(byId(ctx, 'boardApplyBtn')), true);
  assert.equal(saysWhy(ctx, byId(ctx, 'boardApplyBtn')), true);
  assert.equal(off(byId(ctx, 'boardNewBtn')), false, 'the board itself is not the piece: a card can still be planned');
  ctx.App.toggleLabDrawer();
  ctx.App.toggleOverflowDrawer();
  await appDom.settle(ctx);
  assert.equal(ctx.doc.querySelectorAll('[data-changes-text][aria-disabled="true"]').length > 3, true);

  byId(ctx, 'finishedMoveBackBtn').click();
  await appDom.settle(ctx);
  ctx.App.toggleLabDrawer(true);
  await appDom.settle(ctx);
  assert.equal(ctx.doc.querySelectorAll('[data-changes-text][aria-disabled]').length, 0, 'none greyed on a draft');
  assert.equal(ctx.doc.querySelectorAll('[data-changes-text][aria-describedby="finishedWhy"]').length, 0);
  assert.equal(ctx.doc.querySelectorAll('[data-changes-text][title="' + NOTICE + '"]').length, 0);
  assert.equal(byId(ctx, 'trimWalkGhostBtn').hasAttribute('title'), false, 'a control with no title of its own has none again');
  var ghost = buttons(ctx, 'labDrawer', /^Ghost these$/)[0];
  var before = words(ctx);
  ghost.click();
  await appDom.settle(ctx);
  assert.notEqual(words(ctx), before, 'on a draft the Lab\'s action works');
  await appDom.closeApp(ctx.dom);
});

test('a draft that is not finished greys nothing; a control with a title of its own gets it back when the draft is moved back', async function () {
  var ctx = open({});
  ctx.App.toggleOverflowDrawer();
  var use = buttons(ctx, 'overflowDrawer', /^Use$/)[0];
  assert.equal(off(use), false);
  assert.equal(ctx.doc.querySelectorAll('[aria-describedby="finishedWhy"]').length, 0);
  byId(ctx, 'boardApplyBtn').title = 'Its own words';
  ctx.App.markDraftFinished(ctx.id);
  await appDom.settle(ctx);
  assert.equal(byId(ctx, 'boardApplyBtn').title, NOTICE);
  assert.equal(off(byId(ctx, 'boardApplyBtn')), true);
  byId(ctx, 'finishedMoveBackBtn').click();
  await appDom.settle(ctx);
  assert.equal(byId(ctx, 'boardApplyBtn').title, 'Its own words');
  assert.equal(off(byId(ctx, 'boardApplyBtn')), false);
  await appDom.closeApp(ctx.dom);
});
