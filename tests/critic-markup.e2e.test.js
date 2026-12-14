'use strict';

// The CriticMarkup export (writing help WH14c, issue #22), in jsdom. File's "CriticMarkup for
// review (.md)" and the palette's "Export CriticMarkup (.md)" write the draft with what is still
// open in it: alternatives as substitutions, ghosted words as deletions, side, margin and
// paragraph notes as comments. It goes through the check before export like every other export,
// and the desktop app's File menu sends it too.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open(electron) {
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win, 'innerWidth', { value: 1400, configurable: true });
      if (electron) electron(win);
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function openDraft(ctx, markdown) {
  var draft = ctx.Core.parseWorkingMarkdown(markdown, { title: 'Review' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

function shown(ctx, id) {
  return !ctx.doc.getElementById(id).classList.contains('wo-hidden');
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 20); });
}

var DRAFT = '# Review\n\nThe plan is {quick || >fast} and {~~very~~} cheap^[Says who?].\n\nThe second paragraph.\n';
var EXPECTED = '# Review\n\nThe plan is {~~quick~>fast~~} and {--very--} cheap{>>Says who?<<}.\n\n' +
  'The second paragraph. {>>Why it is here.<<}\n';

test('File exports the draft as CriticMarkup, after the check lists what is still open', async function () {
  var ctx = open();
  var draft = openDraft(ctx, DRAFT);
  draft.meta = draft.meta || {};
  draft.meta.paragraphNotes = [{ blockId: draft.blocks[2].id, lead: 'The second paragraph.', note: 'Why it is here.' }];

  ctx.doc.getElementById('menuExportCritic').click();
  assert.ok(shown(ctx, 'preflightModal'), 'the check before export comes first');
  ctx.doc.getElementById('preflightGoBtn').click();
  await settle();

  var made = ctx.App.getLastExport();
  assert.equal(made.kind, 'critic-md');
  assert.equal(made.filename, 'review.critic.md');
  assert.equal(made.data, EXPECTED);
  assert.equal(draft.blocks[1].variants[0], 'The plan is {quick || >fast} and {~~very~~} cheap^[Says who?].', 'the draft is unchanged');
  await appDom.closeApp(ctx.dom);
});

test('the palette lists the export, and a draft with nothing open exports at once', async function () {
  var ctx = open();
  openDraft(ctx, '# Review\n\nAll settled.\n');
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.label === 'Export CriticMarkup (.md)'; })[0];
  assert.ok(cmd, 'the palette lists it');
  ctx.App.runCommand(cmd);
  await settle();
  assert.ok(!shown(ctx, 'preflightModal'));
  assert.equal(ctx.App.getLastExport().data, '# Review\n\nAll settled.\n');
  await appDom.closeApp(ctx.dom);
});

test('the desktop app\'s File menu sends the export to the save dialog', async function () {
  var menu = null;
  var saved = [];
  var ctx = open(function (win) {
    win.electronAPI = {
      onMenuAction: function (cb) { menu = cb; },
      exportFile: function (payload) { saved.push(payload); return Promise.resolve({ canceled: false }); }
    };
  });
  openDraft(ctx, '# Review\n\nAll settled.\n');
  menu('export-critic-md');
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), [{ format: 'md', defaultName: 'review.critic.md', content: '# Review\n\nAll settled.\n' }]);
  await appDom.closeApp(ctx.dom);
});
