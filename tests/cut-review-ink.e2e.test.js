'use strict';

// The cut of Review's notes by hand and Today's ink (stream #420, removal 23), in jsdom: a writer
// who had both on opens an ordinary Review, offline and signed in; nothing offers or names either,
// and the stored choice and pen are kept as they are.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

var WRITER = { id: 1, email: 'writer@example.com', name: 'A Writer' };
var DRAFT = {
  id: 'doc-launch', title: 'Launch page', updatedAt: 2, overflow: [], meta: { clearWriting: true },
  blocks: [{ id: 'b0', type: 'p', variants: ['We have built the best heating system, and many families love it.'], activeVariant: 0 }]
};
var HAD = { viewMode: 'review', reviewNotes: 'hand', reviewPen: 'blue' };
var GONE = /by hand:|notes by hand|review[’']s notes|today[’']s ink|the ink\b/i;

function named(ctx) {
  var page = ctx.doc.body.cloneNode(true);
  Array.from(page.querySelectorAll('script, style')).forEach(function (n) { n.remove(); });
  var labels = Array.from(page.querySelectorAll('*'), function (n) {
    return ['title', 'aria-label', 'placeholder'].map(function (a) { return n.getAttribute(a) || ''; }).join(' ');
  });
  return page.textContent + ' ' + labels.join(' ');
}

[['offline', false], ['signed in', true]].forEach(function (pair) {
  test(pair[0] + ', a writer who had notes by hand on opens a normal Review, with the choice and pen kept', async function () {
    var server = pair[1] ? fakeServer(WRITER) : null;
    var errors = [];
    var ctx = appDom.open({
      url: server ? null : undefined, drafts: { activeDocId: DRAFT.id, docs: [JSON.parse(JSON.stringify(DRAFT))] }, settings: HAD,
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
      assert.equal(ctx.App.getViewMode(), 'review');
      assert.equal(ctx.doc.querySelector('[id*="handInk" i], [class*="wo-hand"], [id*="todaysInk" i], [class*="todays-ink"], [id*="settingReview" i], html[data-todays-ink]'), null);
      ctx.App.toggleLabDrawer(true);
      assert.ok(byId(ctx, 'labDrawer').querySelector('.wo-finding-card'), 'the findings are cards in the Lab');
      assert.equal((named(ctx).match(GONE) || [''])[0], '');
      ctx.win.WriteOnCommands.COMMANDS.forEach(function (c) { assert.doesNotMatch(c.label, GONE, c.id); });
      byId(ctx, 'settingsBtn').click();
      var chrome = byId(ctx, 'settingMinimalChrome');
      chrome.checked = true;
      chrome.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
      var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
      assert.equal(stored.reviewNotes, 'hand');
      assert.equal(stored.reviewPen, 'blue');
    } finally {
      await appDom.closeApp(ctx.dom);
    }
  });
});
