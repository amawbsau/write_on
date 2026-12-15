'use strict';

// One idea, many channels (issue #147, slice TS4, option M2), in jsdom: the Lab's Channels
// section makes linked versions of a draft for LinkedIn, an email, a web page and a case study,
// each a draft of its own sharing a group in its own record (doc.meta.sibling). A check across
// the group asks where a figure, a claim or the call to action disagrees, and each version shows
// its channel's previews (CM8). Nothing shows while the draft has the checks off.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCS_KEY = 'writeon_docs_v1';
var ON = { clearWriting: true, brief: { oneThing: 'Retrofit pays for itself' } };

function draft(id, title, texts, meta) {
  var blocks = [['h1', title]].concat(texts.map(function (t) { return ['p', t]; })).map(function (t, i) {
    return { id: id + '-b' + i, type: t[0], variants: [t[1]], activeVariant: 0 };
  });
  return { id: id, title: title, updatedAt: 2, overflow: [], meta: meta, blocks: blocks };
}

function open(docs) {
  var storage = {};
  storage[DOCS_KEY] = JSON.stringify({ activeDocId: docs[0].id, docs: docs });
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  var ctx = { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function texts(nodes) {
  return Array.from(nodes, function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); });
}

function buttonNamed(ctx, scope, label) {
  return Array.from(byId(ctx, scope).querySelectorAll('button')).filter(function (b) { return b.textContent === label; })[0];
}

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 260); });
}

async function stored(ctx) {
  await settle();
  return JSON.parse(ctx.win.localStorage.getItem(DOCS_KEY)).docs;
}

function plain(v) {
  return JSON.parse(JSON.stringify(v)); // out of the page's realm
}

var WEB = ['Our clients see 75% lower bills in the first year.', 'Book a survey.'];

test('with the checks off, the Channels section is hidden; a strategy is offered none', async function () {
  var ctx = open([draft('doc-a', 'Retrofit that pays', WEB, {})]);
  try {
    assert.equal(shown(ctx, 'labChannels'), false);
    byId(ctx, 'labClearWritingToggle').click();
    assert.equal(shown(ctx, 'labChannels'), true, 'turning the checks on shows it');
    ctx.App.getDoc().meta.pieceKind = 'strategy';
    ctx.App.toggleLabDrawer(false);
    ctx.App.toggleLabDrawer(true);
    assert.equal(shown(ctx, 'labChannels'), false, 'a strategy has no channels');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a linked version is made for a channel: a copy with its brief, folder and tags, opened at once', async function () {
  var meta = Object.assign({ folder: 'Clients', tags: ['retrofit'] }, ON);
  var ctx = open([draft('doc-a', 'Retrofit that pays', WEB, meta)]);
  try {
    assert.equal(byId(ctx, 'channelsThisSelect').value, '');
    assert.deepEqual(texts(byId(ctx, 'channelsMake').querySelectorAll('button')),
      ['+ LinkedIn post', '+ Email', '+ Web page', '+ Case study']);
    assert.match(byId(ctx, 'channelsNote').textContent, /Make a linked version/);
    assert.equal(shown(ctx, 'channelsLeaveBtn'), false, 'nothing to unlink yet');
    buttonNamed(ctx, 'channelsMake', '+ LinkedIn post').click();
    var made = ctx.App.getDoc();
    assert.notEqual(made.id, 'doc-a', 'the new version is open');
    assert.equal(made.title, 'Retrofit that pays · LinkedIn post');
    assert.equal(made.blocks[0].variants[0], 'Retrofit that pays · LinkedIn post');
    assert.equal(made.blocks[1].variants[0], WEB[0]);
    assert.equal(byId(ctx, 'channelsThisSelect').value, 'linkedin');
    assert.deepEqual(texts(byId(ctx, 'channelsSiblings').querySelectorAll('li > span')), ['The original: Retrofit that pays']);
    assert.deepEqual(texts(byId(ctx, 'channelsMake').querySelectorAll('button')), ['+ Email', '+ Web page', '+ Case study']);
    assert.equal(ctx.doc.querySelector('#channelsPreview [data-channel="linkedin"]') !== null, true, 'its LinkedIn fold shows');
    var docs = await stored(ctx);
    var original = docs.filter(function (d) { return d.id === 'doc-a'; })[0];
    var copy = docs.filter(function (d) { return d.id === made.id; })[0];
    assert.deepEqual(original.meta.sibling, { group: 'g-doc-a', channel: '' });
    assert.deepEqual(copy.meta.sibling, { group: 'g-doc-a', channel: 'linkedin' });
    assert.equal(copy.meta.brief.oneThing, 'Retrofit pays for itself');
    assert.equal(copy.meta.clearWriting, true);
    assert.equal(copy.meta.folder, 'Clients');
    assert.deepEqual(copy.meta.tags, ['retrofit']);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the check across the group asks where a figure disagrees, and shows it in its own version', async function () {
  var linked = function (channel) { return Object.assign({ sibling: { group: 'g-1', channel: channel } }, ON); };
  var ctx = open([
    draft('doc-a', 'Retrofit that pays', WEB, linked('web')),
    draft('doc-b', 'Retrofit · LinkedIn post', ['Bills 80% lower. Really.', 'Book a survey.'], linked('linkedin')),
    draft('doc-c', 'Gone', ['Bills 50% lower.'], Object.assign({ deletedAt: 5 }, linked('email')))
  ]);
  try {
    assert.equal(byId(ctx, 'channelsThisSelect').value, 'web');
    assert.equal(shown(ctx, 'channelsLeaveBtn'), true);
    assert.deepEqual(texts(byId(ctx, 'channelsSiblings').querySelectorAll('li > span')), ['LinkedIn post: Retrofit · LinkedIn post'],
      'a deleted version is left out');
    assert.equal(byId(ctx, 'labChannelsCount').textContent, '1');
    var q = ctx.doc.querySelector('#channelsQuestions li[data-kind="figure"]');
    assert.match(q.textContent, /“75% lower” in the web page; “80% lower” in the LinkedIn post\. Which is right\?/);
    assert.ok(ctx.doc.querySelector('#channelsPreview [data-channel="search"]'), 'a web page shows its search result');
    buttonNamed(ctx, 'channelsQuestions', 'LinkedIn post').click();
    assert.equal(ctx.App.getDoc().id, 'doc-b', 'the LinkedIn version opens');
    assert.equal(byId(ctx, 'channelsThisSelect').value, 'linkedin');
    buttonNamed(ctx, 'channelsQuestions', 'LinkedIn post').click();
    assert.equal(ctx.App.getDoc().id, 'doc-b', 'and stays');
    buttonNamed(ctx, 'channelsSiblings', 'Open').click();
    assert.equal(ctx.App.getDoc().id, 'doc-a');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('versions that agree ask nothing; the channel can be changed, and the draft unlinked', async function () {
  var linked = function (channel) { return Object.assign({ sibling: { group: 'g-1', channel: channel } }, ON); };
  var ctx = open([
    draft('doc-a', 'Retrofit that pays', WEB, linked('')),
    draft('doc-b', 'Retrofit · Email', ['75% lower bills.', 'Book a survey today.'], linked('email'))
  ]);
  try {
    assert.equal(byId(ctx, 'labChannelsCount').classList.contains('wo-hidden'), true);
    assert.match(byId(ctx, 'channelsNote').textContent, /nowhere, so far/);
    assert.equal(byId(ctx, 'channelsPreview').classList.contains('wo-hidden'), true, 'the original has no channel to preview');
    var pick = byId(ctx, 'channelsThisSelect');
    pick.value = 'casestudy';
    pick.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.ok(ctx.doc.querySelector('#channelsPreview [data-channel="ghost"]'), 'a case study shows its excerpt');
    var docs = await stored(ctx);
    assert.deepEqual(docs[0].meta.sibling, { group: 'g-1', channel: 'casestudy' });
    byId(ctx, 'sourceToggleBtn').click();
    byId(ctx, 'sourceToggleBtn').click();
    assert.deepEqual(plain(ctx.App.getDoc().meta.sibling), { group: 'g-1', channel: 'casestudy' }, 'the source view keeps the link');
    byId(ctx, 'channelsLeaveBtn').click();
    assert.equal('sibling' in ctx.App.getDoc().meta, false);
    assert.equal(byId(ctx, 'channelsThisSelect').value, '');
    assert.equal(ctx.doc.querySelectorAll('#channelsSiblings li').length, 0);
    docs = await stored(ctx);
    assert.equal('sibling' in docs[0].meta, false, 'unlinked, nothing is kept');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
