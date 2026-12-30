'use strict';

// Publish on a phone and an iPad (DR5, issue #21), in jsdom: the foot with Publish stays in view,
// and what is still open in the draft is one line above it, "4 things still open · Review", which
// opens the list in place (Show me and Publish anyway as before; the check never blocks).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var shown = appDom.shown;
var byId = appDom.byId;

var OPEN = [
  ['h1', 'A short piece'],
  ['p', 'The plan is {quick || >fast} and cheap.'],
  ['h2', ''],
  ['p', 'We could of gone. The date is TK.']
];

async function open(texts) {
  var doc = {
    id: 'doc-a', title: 'A short piece', updatedAt: 2, overflow: [], meta: {},
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  var ctx = appDom.open({ drafts: [doc], beforeParse: function (win) { win.fetch = server.fetch; } });
  await ctx.App.getState().accountReady;
  return ctx;
}

test('what is open is one line above Send; Review opens the list in place and puts it away again', async function () {
  var ctx = await open(OPEN);
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.equal(shown(ctx, 'publishPreflight'), true);
    assert.equal(byId(ctx, 'publishPreflightSummary').textContent, '4 things still open');
    var review = byId(ctx, 'publishPreflightReviewBtn');
    assert.equal(review.textContent, 'Review');
    assert.equal(review.getAttribute('aria-expanded'), 'false');
    assert.equal(review.getAttribute('aria-controls'), 'publishPreflightMore');
    assert.equal(shown(ctx, 'publishPreflightMore'), false, 'the list starts folded');
    assert.ok(byId(ctx, 'publishPreflightMore').contains(byId(ctx, 'publishPreflightList')));
    assert.ok(byId(ctx, 'publishPreflightMore').contains(byId(ctx, 'publishPreflightGoBtn')));

    review.click();
    assert.equal(shown(ctx, 'publishPreflightMore'), true);
    assert.equal(review.getAttribute('aria-expanded'), 'true');
    assert.equal(byId(ctx, 'publishPreflightList').querySelectorAll('.wo-preflight-text').length, 4);
    review.click();
    assert.equal(shown(ctx, 'publishPreflightMore'), false);
    assert.equal(review.getAttribute('aria-expanded'), 'false');

    review.click();
    byId(ctx, 'closePublishModalBtn').click();
    byId(ctx, 'publishModalBtn').click();
    assert.equal(shown(ctx, 'publishPreflightMore'), false, 'folded again on the next opening');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the line sits just above Publish\'s buttons, in the foot that stays in view', async function () {
  var ctx = await open(OPEN);
  try {
    byId(ctx, 'publishModalBtn').click();
    var line = byId(ctx, 'publishPreflight');
    var foot = byId(ctx, 'pubPanelPage').querySelector('.wo-publish-dock .wo-modal-foot');
    assert.equal(line.parentElement, foot.parentElement);
    assert.ok(line.compareDocumentPosition(foot) & 4);
    assert.ok(foot.contains(byId(ctx, 'pagePublishBtn')));
    assert.equal(byId(ctx, 'publishHeading').nextElementSibling.textContent, 'Make this draft a page on drafti.ng. Copies and files are under File.');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the AI model box says what to type without naming a model id', async function () {
  var ctx = appDom.open({});
  try {
    var model = byId(ctx, 'settingModel').placeholder;
    assert.equal(model, 'Or type a model’s exact id');
    assert.doesNotMatch(model, /claude|gpt|gemini|\d/i);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
