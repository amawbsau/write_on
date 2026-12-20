'use strict';

// The Lab's other places (src/lab-places-ui.js, ADR 0037), in jsdom: Skim view's guards (no page, no
// box, a title the page already says, an empty draft, leaving it when it was entered from nowhere), the
// Lab Guide's lenses and overlay when something is missing, and the trim walkthrough's every guard.
// The journeys for what each place does when all is well are in skim.e2e, brief.e2e and lab.e2e.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var DRAFT = '# Notes\n\nThis is a very simple plan that is really quite basically fine. It was just approved.\n\n'
  + 'The second paragraph is very, very long and really needs to be cut back a little bit.\n';

async function open(markdown, settings) {
  var ctx = appDom.open({ settings: settings || { skimView: true } });
  await ctx.App.getState().recoveryReady;
  var doc = ctx.Core.parseWorkingMarkdown(markdown === undefined ? DRAFT : markdown, { title: 'Notes' });
  ctx.App.getState().docs.unshift(doc);
  ctx.App.switchDraft(doc.id);
  return ctx;
}

async function close(ctx) {
  await new Promise(function (r) { setTimeout(r, 100); });
  ctx.dom.window.close();
}

function modeOf(ctx) {
  return byId(ctx, 'viewModeSwitch').querySelector('[aria-checked="true"]').getAttribute('data-mode');
}

function change(ctx, id, checked) {
  var box = byId(ctx, id);
  box.checked = checked;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

test('Skim view leaves for Write when it was entered from nowhere, and Settings turning it off leaves for Review', async function () {
  var ctx = await open();
  ctx.App.setViewMode('skim', true);
  ctx.App.getState().skimFrom = null;
  ctx.doc.querySelector('.wo-skim-go').click();
  assert.equal(modeOf(ctx), 'write');
  ctx.App.setViewMode('skim', true);
  ctx.App.getState().skimFrom = null;
  change(ctx, 'settingSkimView', false);
  assert.equal(modeOf(ctx), 'review');
  assert.equal(ctx.doc.querySelector('[data-mode="skim"]'), null, 'its button leaves the switch');
  change(ctx, 'settingSkimView', false);
  assert.equal(modeOf(ctx), 'review', 'off again, while not in it, changes nothing');
  close(ctx);
});

test('Skim view says nothing to skim for an empty draft, and the title once when the page does not say it', async function () {
  var ctx = await open('');
  ctx.App.setViewMode('skim', true);
  assert.match(byId(ctx, 'skimView').textContent, /Nothing to skim yet/);
  close(ctx);
  var said = await open('# Notes\n\nA first line. A second.\n');
  said.App.setViewMode('skim', true);
  assert.equal(said.doc.querySelectorAll('.wo-skim-title').length, 0, 'the heading already says the title');
  close(said);
  var silent = await open('Just a line. And another.\n');
  silent.App.setViewMode('skim', true);
  assert.equal(silent.doc.querySelectorAll('.wo-skim-title').length, 1);
  close(silent);
});

test('Skim view draws nothing when its box is not on the page', async function () {
  var ctx = await open();
  byId(ctx, 'skimView').remove();
  assert.doesNotThrow(function () { ctx.App.setViewMode('skim', true); });
  close(ctx);
});

test('Lab Guide: badges and lenses cope with a missing analysis, an unknown lens and a missing overlay', async function () {
  var ctx = await open();
  var Guides = ctx.win.WriteOnGuides;
  var analyze = Guides.analyzeLabGuideLenses;
  var lenses = Guides.LAB_GUIDE_LENSES;
  Guides.LAB_GUIDE_LENSES = undefined;
  assert.deepEqual(Array.from(ctx.App.toggleLabLens('nothing', true)), ['nothing'], 'a lens the guide does not list still counts as on');
  ctx.App.toggleLabLens('nothing', false);
  Guides.LAB_GUIDE_LENSES = lenses;
  assert.deepEqual(Array.from(ctx.App.toggleLabLens('adverbs', true)), ['adverbs']);
  assert.deepEqual(Array.from(ctx.App.toggleLabLens('adverbs', true)), ['adverbs'], 'on twice is on once');
  assert.deepEqual(Array.from(ctx.App.toggleLabLens('other', false)), ['adverbs'], 'off when it was not on changes nothing');
  assert.deepEqual(Array.from(ctx.App.toggleLabLens('adverbs')), [], 'with no word, the lens flips');
  assert.equal(ctx.App.getState().labLensReport, null);
  assert.deepEqual(Array.from(ctx.App.toggleLabLens('adverbs')), ['adverbs'], 'and flips back');
  Guides.analyzeLabGuideLenses = undefined;
  assert.deepEqual(Array.from(ctx.App.toggleLabLens('adverbs', false)), []);
  assert.equal(ctx.App.openLabGuideOverlay(true), true, 'opens, with no analysis to count');
  Guides.analyzeLabGuideLenses = analyze;
  byId(ctx, 'labGuideOverlay').remove();
  assert.equal(ctx.App.openLabGuideOverlay(true), false, 'no overlay, nothing opens');
  close(ctx);
});

function proposals(ctx) {
  return ctx.win.WriteOnOfflineTakes.proposeOfflineTrims(ctx.App.getDoc(), 40);
}

test('the trim walkthrough does nothing with no cuts, and every step guards its start', async function () {
  var ctx = await open();
  var state = ctx.App.getState();
  assert.equal(ctx.App.startTrimWalkthrough(null), false);
  assert.equal(ctx.App.startTrimWalkthrough([], 'x'), false);
  assert.ok(ctx.doc.querySelector('#toastContainer').textContent.indexOf('No trim candidates') !== -1);
  assert.equal(ctx.App.keepCurrentWalkthroughCut(), false);
  assert.equal(ctx.App.ghostCurrentWalkthroughCut(), false);
  assert.equal(ctx.App.makeAllWalkthroughCuts(), false);
  state.trimProposals = null;
  assert.equal(ctx.App.makeAllWalkthroughCuts(), false);
  state.trimProposals = [];
  assert.doesNotThrow(function () { ctx.App.walkthroughStep(1); });
  assert.equal(state.walkthroughActive, false);
  close(ctx);
});

test('the trim walkthrough steps through cuts, keeps one, ghosts one and makes the rest', async function () {
  var ctx = await open();
  var state = ctx.App.getState();
  var cuts = proposals(ctx);
  assert.ok(cuts.length >= 3, 'the draft has cuts to walk through: ' + cuts.length);
  assert.equal(ctx.App.startTrimWalkthrough(cuts), true);
  assert.match(byId(ctx, 'trimWalkSummary').textContent, /^Trim preview · 1 of /, 'unnamed, it is a trim preview');
  ctx.App.walkthroughStep(-1);
  assert.equal(state.walkthroughIndex, cuts.length - 1, 'back from the first wraps to the last');
  ctx.App.walkthroughStep(1);
  assert.equal(state.walkthroughIndex, 0);
  state.trimProposals[0].replacement = 'x';
  ctx.App.walkthroughStep(0);
  assert.match(byId(ctx, 'trimWalkPhrase').textContent, /→ "x"/);
  var before = state.trimProposals.length;
  assert.equal(ctx.App.keepCurrentWalkthroughCut(), true);
  assert.equal(state.trimProposals.length, before - 1);
  assert.equal(ctx.App.ghostCurrentWalkthroughCut(), true);
  assert.equal(ctx.App.makeAllWalkthroughCuts(), true);
  assert.equal(state.walkthroughActive, false);
  assert.ok(byId(ctx, 'trimWalkthroughBar').classList.contains('wo-hidden'));
  close(ctx);
});

test('keeping or ghosting the last cut ends the walkthrough', async function () {
  var ctx = await open();
  var state = ctx.App.getState();
  var cuts = proposals(ctx);
  ctx.App.startTrimWalkthrough([cuts[0]], 'One cut');
  assert.match(byId(ctx, 'trimWalkSummary').textContent, /^One cut · 1 of 1/);
  assert.equal(ctx.App.keepCurrentWalkthroughCut(), true);
  assert.equal(state.walkthroughActive, false, 'the last cut kept ends it');
  ctx.App.startTrimWalkthrough([cuts[0]], 'One cut');
  assert.equal(ctx.App.ghostCurrentWalkthroughCut(), true);
  assert.equal(state.walkthroughActive, false, 'the last cut ghosted ends it');
  close(ctx);
});

test('the walkthrough bar copes with missing parts and a cut index past the end', async function () {
  var ctx = await open();
  var state = ctx.App.getState();
  var cuts = proposals(ctx);
  ctx.App.startTrimWalkthrough(cuts, 'Cuts');
  state.walkthroughIndex = 99;
  byId(ctx, 'trimWalkSummary').remove();
  byId(ctx, 'trimWalkPhrase').remove();
  ctx.App.walkthroughStep(0);
  assert.equal(state.walkthroughIndex < cuts.length, true, 'the index is brought back in range');
  byId(ctx, 'labGuideOverlay').remove();
  ctx.App.startTrimWalkthrough(cuts, 'Again');
  byId(ctx, 'trimWalkthroughBar').remove();
  assert.doesNotThrow(function () { ctx.App.walkthroughStep(1); });
  assert.doesNotThrow(function () { ctx.App.stopTrimWalkthrough(); });
  close(ctx);
});
