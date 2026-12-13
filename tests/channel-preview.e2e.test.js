'use strict';

// Channel previews (issue #42, slice CM8), in jsdom: Publish Studio shows, from the draft and the
// brief, where the text is cut off on the LinkedIn feed's "see more" fold, in an email inbox row,
// in a search result and in the Ghost excerpt, with counts. Only while the draft has the clear
// writing and marketing checks on (the owner's "Opt in, per draft"). The previews follow the
// title, excerpt and post fields as they are edited, and the brief's one thing is shown beside
// them. Nothing is fetched, and nothing of the draft or Publish Studio changes.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var LONG_TITLE = 'How we kept a Victorian terrace warm all winter on a fraction of the old heating bills';
var OPENING = 'The terrace was cold, damp and expensive to heat. After a Passivhaus retrofit the family ' +
  'kept it at 20 degrees all winter, and the heating bills fell to a fraction of what they had been.';

function draft(meta) {
  var texts = [['h1', LONG_TITLE], ['p', OPENING], ['p', 'Here is how we did it, step by step.']];
  return {
    id: 'doc-a', title: LONG_TITLE, updatedAt: 2, overflow: [], meta: meta,
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta)] }) };
  var fetched = [];
  var dom = appDom.openApp({
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.fetch = function (url) { fetched.push(String(url)); return Promise.reject(new Error('offline')); };
    }
  });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp, fetched: fetched };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function setField(ctx, id, value) {
  var field = byId(ctx, id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function part(ctx, channel, id) {
  var node = byId(ctx, 'publishPreviewsList')
    .querySelector('[data-channel="' + channel + '"] [data-part="' + id + '"]');
  return {
    node: node,
    text: node.querySelector('.wo-preview-text').textContent,
    count: node.querySelector('.wo-preview-count').textContent,
    cut: node.getAttribute('data-cut') === 'true'
  };
}

var ON = { clearWriting: true, brief: { oneThing: 'A Passivhaus retrofit keeps an old house warm for less.' } };

test('with the checks off, Publish Studio shows no channel previews', async function () {
  var ctx = open({});
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.equal(shown(ctx, 'publishModal'), true);
    assert.equal(shown(ctx, 'publishPreviews'), false);
    assert.equal(byId(ctx, 'publishPreviewsList').children.length, 0);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with the checks on, Publish Studio shows each channel’s cut-off with counts, and the one thing', async function () {
  var ctx = open(ON);
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.equal(shown(ctx, 'publishPreviews'), true);
    assert.equal(byId(ctx, 'publishPreviewsHeading').textContent, 'Channel previews');
    var channels = Array.prototype.map.call(byId(ctx, 'publishPreviewsList').querySelectorAll('[data-channel] h4'),
      function (h) { return h.textContent; });
    assert.deepEqual(channels, ['LinkedIn feed', 'Email inbox', 'Search result', 'Ghost excerpt']);
    assert.equal(byId(ctx, 'publishPreviewsOneThing').textContent,
      'Your one thing: A Passivhaus retrofit keeps an old house warm for less.');
    var subject = part(ctx, 'email', 'subject');
    assert.equal(subject.cut, true);
    assert.equal(subject.count, '86 characters: cut after about 60');
    assert.match(subject.text, /^How we kept a Victorian terrace warm all winter on a…$/);
    var description = part(ctx, 'search', 'description');
    assert.match(description.text, /^The terrace was cold, damp and expensive to heat\./);
    assert.match(description.count, /cut after about 155$/);
    assert.match(part(ctx, 'ghost', 'excerpt').count, /^No excerpt: Ghost uses the opening, /);
    var fold = part(ctx, 'linkedin', 'fold');
    assert.equal(fold.cut, true, 'the post runs past three lines');
    assert.match(fold.count, /above “see more”$/);
    assert.deepEqual(ctx.fetched, [], 'nothing is fetched');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the previews follow the title, excerpt and post as they are edited', async function () {
  var ctx = open(ON);
  try {
    byId(ctx, 'publishModalBtn').click();
    setField(ctx, 'ghostTitleInput', 'A warm terrace for less');
    assert.equal(part(ctx, 'search', 'title').text, 'A warm terrace for less');
    assert.equal(part(ctx, 'search', 'title').count, '23 of about 60 characters: shown whole');
    setField(ctx, 'ghostExcerptInput', 'x '.repeat(170));
    assert.equal(part(ctx, 'ghost', 'excerpt').count,
      '339 characters: Ghost takes up to 300, so it won’t save this excerpt');
    assert.equal(part(ctx, 'ghost', 'excerpt').node.getAttribute('data-over'), 'true');
    setField(ctx, 'liCommentaryTextarea', 'A short post.');
    assert.equal(part(ctx, 'linkedin', 'fold').count, '13 characters, all above “see more”');
    assert.equal(ctx.App.getDoc().title, LONG_TITLE, 'the draft is unchanged');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('turning the checks on in the brief from Publish Studio shows the previews; off hides them', async function () {
  var ctx = open({});
  try {
    byId(ctx, 'publishModalBtn').click();
    byId(ctx, 'publishBriefBtn').click();
    var box = byId(ctx, 'briefChecksToggle');
    box.checked = true;
    box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.equal(shown(ctx, 'publishPreviews'), true);
    assert.equal(shown(ctx, 'publishPreviewsOneThing'), false, 'no one thing in the brief yet');
    setField(ctx, 'briefOneThing', 'Warm for less.');
    assert.equal(byId(ctx, 'publishPreviewsOneThing').textContent, 'Your one thing: Warm for less.');
    box.checked = false;
    box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.equal(shown(ctx, 'publishPreviews'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
