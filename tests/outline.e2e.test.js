'use strict';

// The outline beside the page (writing help item 10) and "AI gives feedback only" (item 13),
// in jsdom. The outline lists each paragraph's job with its flags and a one-line note; notes are
// kept in the draft's own data (doc.meta.paragraphNotes), never in the .md file, sync carries
// them, and they find their paragraph again after a trip through Source. The on-page Spine stays.
// With feedback only on, `??`, the AI style review and AI trims bring back no wording, whatever
// the provider answers.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var ESSAY = '# Houses\n\n## Why\n\nTimber houses last longer than brick houses. Here is why.\n\n' +
  'This matters because damp rots walls.\n\nBrick houses never last as long as timber houses do.\n';

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 200); });
}

async function open(options) {
  var opts = options || {};
  var dom = appDom.openApp({
    storage: opts.storage || {},
    beforeParse: function (win) { appDom.stubBrowserServices(win); }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  await ctx.App.getState().recoveryReady;
  var essay = ctx.Core.parseWorkingMarkdown(ESSAY, { title: 'Houses' });
  ctx.App.getState().docs.unshift(essay);
  ctx.App.switchDraft(essay.id);
  await settle();
  return ctx;
}

async function close(ctx) {
  await settle();
  ctx.dom.window.close();
}

function texts(nodes) {
  return Array.prototype.map.call(nodes, function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); });
}

function toasts(ctx) {
  return texts(ctx.doc.querySelectorAll('#toastContainer .wo-toast'));
}

function noteInputs(ctx) {
  return ctx.doc.querySelectorAll('#outlineList .wo-outline-note');
}

function writeNote(ctx, i, text) {
  var input = noteInputs(ctx)[i];
  input.value = text;
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function aiAnswer(ctx, content) {
  var asked = [];
  var s = ctx.App.getState().settings;
  s.provider = 'openai';
  s.apiKey = 'sk-test';
  s.model = 'gpt-test';
  ctx.win.fetch = async function (url, init) {
    asked.push(String(url) + ' ' + (init && init.body ? init.body : ''));
    return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: content } }] }); } };
  };
  return asked;
}

test('Tools opens the outline panel beside the page; the Spine view stays as it is', async function () {
  var ctx = await open();
  var drawer = ctx.doc.getElementById('outlineDrawer');
  assert.ok(drawer.classList.contains('wo-hidden'));
  ctx.doc.getElementById('outlinePanelBtn').click();
  assert.ok(!drawer.classList.contains('wo-hidden'));
  assert.equal(ctx.doc.documentElement.getAttribute('data-open-drawers'), '1');
  var rows = Array.prototype.map.call(ctx.doc.querySelectorAll('#outlineList > li'), function (li) {
    return texts(li.children.length ? li.children : [li]).join(' | ').split('?')[0];
  });
  assert.deepEqual(rows, [
    'Houses', 'Why', '¶1 Timber houses last longer than brick houses. | The same job as paragraph 3',
    '¶2 This matters because damp rots walls. | Opens with “This”: its job leans on the paragraph before. What is its own point',
    '¶3 Brick houses never last as long as timber houses do. | The same job as paragraph 1'
  ]);
  // The on-page Spine is untouched and works beside the panel.
  ctx.doc.getElementById('spineViewBtn').click();
  assert.equal(ctx.App.getState().spineView, true);
  assert.ok(!drawer.classList.contains('wo-hidden'));
  ctx.App.toggleSpineView(false);
  // A job shows its paragraph; the command palette reaches the panel too.
  ctx.doc.querySelectorAll('#outlineList .wo-outline-job')[1].click();
  var para = ctx.App.getDoc().blocks[3].id;
  assert.equal(ctx.doc.activeElement.closest('.wo-block').getAttribute('data-block-id'), para);
  ctx.doc.getElementById('closeOutlineBtn').click();
  assert.ok(drawer.classList.contains('wo-hidden'));
  assert.equal(ctx.doc.documentElement.getAttribute('data-open-drawers'), '0');
  assert.ok(ctx.win.WriteOnCommands.COMMANDS.some(function (c) { return c.id === 'tools.outlinePanel' && c.controls[0] === 'outlinePanelBtn'; }));
  await close(ctx);
});

test('the outline follows the draft as it changes, and shows an empty state for a draft with no paragraphs', async function () {
  var ctx = await open();
  ctx.App.toggleOutlineDrawer(true);
  var doc = ctx.App.getDoc();
  doc.blocks[3].variants[0] = 'Walls breathe through lime.';
  ctx.App.refreshStatsAndLabIndicators();
  assert.match(ctx.doc.querySelectorAll('#outlineList .wo-outline-job')[1].textContent, /Walls breathe through lime\./);
  doc.blocks.splice(0, doc.blocks.length, ctx.Core.parseWorkingMarkdown('# Only a title\n').blocks[0]);
  ctx.App.refreshStatsAndLabIndicators();
  assert.match(ctx.doc.getElementById('outlineList').textContent, /No paragraphs yet/);
  await close(ctx);
});

test('a one-line note is kept in the draft’s own data, not its .md file, and is sent with sync', async function () {
  var ctx = await open();
  ctx.App.toggleOutlineDrawer(true);
  writeNote(ctx, 0, '  The claim,   in one line  ');
  var doc = ctx.App.getDoc();
  assert.deepEqual(JSON.parse(JSON.stringify(doc.meta.paragraphNotes)), [{ blockId: doc.blocks[2].id, lead: 'timber houses last longer than brick houses here', note: 'The claim, in one line' }]);
  assert.equal(noteInputs(ctx)[0].value, 'The claim, in one line');
  assert.ok(!ctx.Core.serializeWorkingMarkdown(doc).includes('The claim'), 'the .md file has no notes');
  assert.deepEqual(ctx.win.WriteOnSync.body(doc, '').meta.paragraphNotes, doc.meta.paragraphNotes, 'sync carries the notes, like the brief');
  writeNote(ctx, 0, '');
  assert.equal(doc.meta.paragraphNotes, undefined);
  await close(ctx);
});

test('a note finds its paragraph again after Source, and a note whose paragraph has gone can be removed', async function () {
  var ctx = await open();
  ctx.App.toggleOutlineDrawer(true);
  writeNote(ctx, 2, 'Says ¶1 again: cut?');
  ctx.App.toggleSourceMode();
  ctx.App.toggleSourceMode();
  await settle();
  var doc = ctx.App.getDoc();
  ctx.App.refreshStatsAndLabIndicators();
  assert.equal(noteInputs(ctx)[2].value, 'Says ¶1 again: cut?');
  assert.equal(doc.meta.paragraphNotes[0].blockId, doc.blocks[4].id, 'the note is relinked to the new block id');
  // The paragraph goes: its note is listed apart, and × lets it go.
  doc.blocks.splice(4, 1);
  ctx.App.refreshStatsAndLabIndicators();
  assert.ok(!ctx.doc.getElementById('outlineOrphans').classList.contains('wo-hidden'));
  assert.deepEqual(texts(ctx.doc.querySelectorAll('#outlineOrphanList li span')), ['Says ¶1 again: cut?']);
  ctx.doc.querySelector('#outlineOrphanList button').click();
  assert.equal(doc.meta.paragraphNotes, undefined);
  assert.ok(ctx.doc.getElementById('outlineOrphans').classList.contains('wo-hidden'));
  await close(ctx);
});

test('the panel waits while a note is typed, and catches up when the note loses focus', async function () {
  var ctx = await open();
  ctx.App.toggleOutlineDrawer(true);
  var input = noteInputs(ctx)[0];
  input.focus();
  ctx.App.getDoc().blocks[3].variants[0] = 'Walls breathe through lime.';
  ctx.App.refreshStatsAndLabIndicators();
  assert.equal(noteInputs(ctx)[0], input, 'not redrawn under the caret');
  input.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await settle(20);
  assert.notEqual(noteInputs(ctx)[0], input);
  assert.match(ctx.doc.querySelectorAll('#outlineList .wo-outline-job')[1].textContent, /Walls breathe/);
  await close(ctx);
});

test('on a narrow screen the outline and the other drawers take turns', async function () {
  var ctx = await open();
  ctx.win.innerWidth = 800;
  ctx.App.toggleLabDrawer(true);
  ctx.App.toggleOutlineDrawer(true);
  assert.equal(ctx.App.getState().labOpen, false);
  ctx.App.toggleOverflowDrawer(true);
  assert.equal(ctx.App.getState().outlineOpen, false);
  ctx.App.toggleOutlineDrawer(true);
  assert.equal(ctx.App.getState().overflowOpen, false);
  ctx.App.toggleLabDrawer(true);
  assert.equal(ctx.App.getState().outlineOpen, false);
  await close(ctx);
});

test('AI gives feedback only: off by default, a switch in Settings beside the AI keys, kept as a setting', async function () {
  var ctx = await open();
  var box = ctx.doc.getElementById('settingAiFeedbackOnly');
  assert.ok(ctx.doc.getElementById('settingsPanel-ai').contains(box));
  assert.equal(ctx.App.getState().settings.aiFeedbackOnly, false);
  ctx.doc.getElementById('settingsBtn').click();
  assert.equal(box.checked, false);
  box.checked = true;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(ctx.App.getState().settings.aiFeedbackOnly, true);
  assert.equal(JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1')).aiFeedbackOnly, true);
  await close(ctx);
});

test('with feedback only on, ?? asks no AI and offers only offline synonyms', async function () {
  var ctx = await open();
  var asked = aiAnswer(ctx, JSON.stringify(['A rewritten sentence by the AI.']));
  ctx.App.getState().settings.aiFeedbackOnly = true;
  var doc = ctx.App.getDoc();
  ctx.App.openBlockAltPopover(doc.blocks[2].id);
  await ctx.App.triggerSuggestForCurrentAlt('');
  assert.deepEqual(asked, [], 'nothing was sent to the provider');
  assert.ok(!doc.blocks[2].variants.some(function (v) { return /rewritten/.test(v); }));
  // Off again: the provider's takes come back.
  ctx.App.getState().settings.aiFeedbackOnly = false;
  var added = await ctx.App.triggerSuggestForCurrentAlt('');
  assert.equal(asked.length, 1);
  assert.deepEqual(Array.from(added), ['A rewritten sentence by the AI.']);
  await close(ctx);
});

test('with feedback only on, the AI style review keeps its reasons and drops its wording', async function () {
  var ctx = await open();
  var doc = ctx.App.getDoc();
  aiAnswer(ctx, JSON.stringify([{ guideId: 'orwell', blockId: doc.blocks[2].id, ruleLabel: 'Plain', phrase: 'last longer', suggestion: 'endure', message: 'A plainer verb?' }]));
  ctx.App.getState().settings.aiFeedbackOnly = true;
  var res = await ctx.App.runAiStyleReview();
  assert.equal(res.findings[0].suggestion, '');
  assert.equal(res.findings[0].kind, 'question');
  assert.equal(res.findings[0].message, 'A plainer verb?');
  assert.ok(toasts(ctx).some(function (t) { return /1 suggested wording left out: AI gives feedback only/.test(t); }));
  await close(ctx);
});

test('with feedback only on, AI trims show what to cut and why, with no replacement', async function () {
  var ctx = await open();
  var doc = ctx.App.getDoc();
  aiAnswer(ctx, JSON.stringify([{ blockId: doc.blocks[2].id, phrase: 'Here is why.', replacement: 'Why:', reason: 'Signposting' }]));
  ctx.App.getState().settings.aiFeedbackOnly = true;
  var cuts = await ctx.App.runLabTrim(10, false);
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].replacement, '');
  assert.equal(cuts[0].reason, 'Signposting');
  assert.equal(cuts[0].wordsSaved, 3);
  assert.ok(toasts(ctx).some(function (t) { return /1 suggested wording left out/.test(t); }));
  await close(ctx);
});
