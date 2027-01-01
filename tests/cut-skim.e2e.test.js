'use strict';

// The cut of Skim view (stream #420, removal 24), in jsdom: a writer who had it on, or was in it,
// opens an ordinary view, offline and signed in; nothing offers or names it, and the stored switch
// and view are kept as they are until another view is chosen.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

var WRITER = { id: 1, email: 'writer@example.com', name: 'A Writer' };
var DRAFT = {
  id: 'doc-launch', title: 'Launch page', updatedAt: 2, overflow: [], meta: { clearWriting: true },
  blocks: [{ id: 'b0', type: 'p', variants: ['We are delighted to share it. Call us.'], activeVariant: 0 }]
};
var HAD = [
  ['was in Skim', { viewMode: 'skim', skimView: true }, 'write'],
  ['was in Skim with its switch since off', { viewMode: 'skim', skimView: false }, 'write'],
  ['had Skim on and was in Edits', { viewMode: 'edits', skimView: true }, 'edits']
];

function named(ctx) {
  var page = ctx.doc.body.cloneNode(true);
  Array.from(page.querySelectorAll('script, style')).forEach(function (n) { n.remove(); });
  var labels = Array.from(page.querySelectorAll('*'), function (n) {
    return ['title', 'aria-label', 'placeholder'].map(function (a) { return n.getAttribute(a) || ''; }).join(' ');
  });
  return page.textContent + ' ' + labels.join(' ');
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

[['offline', false], ['signed in', true]].forEach(function (pair) {
  HAD.forEach(function (had) {
    test(pair[0] + ', a writer who ' + had[0] + ' opens in ' + had[2], async function () {
      var server = pair[1] ? fakeServer(WRITER) : null;
      var errors = [];
      var ctx = appDom.open({
        url: server ? null : undefined, firstRun: true, drafts: { activeDocId: DRAFT.id, docs: [JSON.parse(JSON.stringify(DRAFT))] },
        settings: Object.assign({}, had[1]),
        beforeParse: function (win) {
          win.addEventListener('error', function (e) { errors.push(e.message); });
          if (server) win.fetch = server.fetch;
        }
      });
      try {
        await ctx.App.getState().recoveryReady;
        if (server) await ctx.App.getState().accountReady;
        await appDom.settle(ctx);
        assert.deepEqual(errors, []);
        assert.equal(ctx.App.getViewMode(), had[2]);
        assert.ok(ctx.doc.documentElement.classList.contains('wo-mode-' + had[2]));
        assert.ok(byId(ctx, 'editorContainer').querySelector('.wo-block'), 'the page is there');
        assert.equal(ctx.doc.querySelector('[data-mode="skim"], [id*="skim" i], [class*="skim" i]'), null);
        assert.equal((named(ctx).match(/\bskim\b/i) || [''])[0], '');
        ctx.win.WriteOnCommands.COMMANDS.forEach(function (c) { assert.doesNotMatch(c.label + ' ' + (c.words || ''), /\bskim\b/i, c.id); });

        // A change elsewhere writes the settings back: the view and Skim's switch stay as they were.
        byId(ctx, 'settingsBtn').click();
        var chrome = byId(ctx, 'settingMinimalChrome');
        chrome.checked = true;
        chrome.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
        assert.equal(stored(ctx).viewMode, had[1].viewMode);
        assert.equal(stored(ctx).skimView, had[1].skimView);
      } finally {
        await appDom.closeApp(ctx.dom);
      }
    });
  });
});

test('the shortcut’s cycle is Write, Edits, Review and Write again, and asking for Skim changes nothing', async function () {
  var ctx = appDom.open({ firstRun: true, drafts: { activeDocId: DRAFT.id, docs: [JSON.parse(JSON.stringify(DRAFT))] }, settings: { viewMode: 'skim', skimView: true } });
  try {
    assert.equal(ctx.App.setViewMode('skim'), 'write');
    var next = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.mode'; })[0];
    ['edits', 'review', 'write'].forEach(function (mode) {
      ctx.App.runCommand(next);
      assert.equal(ctx.App.getViewMode(), mode);
    });
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
