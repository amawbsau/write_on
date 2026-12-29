'use strict';

// Publish Studio on a phone and an iPad (DR5, issue #21), in jsdom: Send comes first. The
// destination tabs and the post's details lead; the foot with Send stays in view, and what is still
// open in the draft is one line above Send, "4 things still open · Review", which opens the list in
// place (Show me and Publish anyway as before; the check never blocks). The words in sentence case.
// The CORS help (DR5b, the owner's yes of 14 December) shows only on file://, behind a link.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var shown = appDom.shown;
var byId = appDom.byId;

var OPEN = [
  ['h1', 'A short piece'],
  ['p', 'The plan is {quick || >fast} and cheap.'],
  ['h2', ''],
  ['p', 'We could of gone. The date is TK.']
];

function open(texts) {
  var doc = {
    id: 'doc-a', title: 'A short piece', updatedAt: 2, overflow: [], meta: {},
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
  return appDom.open({ drafts: [doc] });
}

function before(a, b) {
  return Boolean(a.compareDocumentPosition(b) & 4);
}

function labelOf(ctx, id) {
  return ctx.doc.querySelector('label[for="' + id + '"]').textContent;
}

test('what is open is one line above Send; Review opens the list in place and puts it away again', async function () {
  var ctx = open(OPEN);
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

test('the line sits just above the active tab\'s Send, and follows the tab', async function () {
  var ctx = open(OPEN);
  try {
    byId(ctx, 'publishModalBtn').click();
    var line = byId(ctx, 'publishPreflight');
    assert.ok(byId(ctx, 'pubPanelFile').contains(line), 'on the first tab, under its copies and files (FW-13)');
    assert.equal(shown(ctx, 'publishPreflight'), true);
    byId(ctx, 'pubTabBlog').click();
    var ghostFoot = byId(ctx, 'pubPanelBlog').querySelector('.wo-modal-foot');
    assert.ok(byId(ctx, 'pubPanelBlog').contains(line));
    assert.equal(line.parentElement, ghostFoot.parentElement, 'in the foot that stays in view');
    assert.ok(before(line, ghostFoot));
    assert.ok(ghostFoot.contains(byId(ctx, 'sendBlogBtn')));

    byId(ctx, 'pubTabLinkedin').click();
    var liFoot = byId(ctx, 'pubPanelLinkedin').querySelector('.wo-modal-foot');
    assert.equal(line.parentElement, liFoot.parentElement);
    assert.ok(before(line, liFoot));
    assert.equal(shown(ctx, 'publishPreflight'), true);

    byId(ctx, 'pubTabBlog').click();
    assert.ok(byId(ctx, 'pubPanelBlog').contains(line));
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the tabs and the post\'s details come first; the connection and the CORS help follow', async function () {
  var ctx = open(OPEN);
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.ok(before(byId(ctx, 'pubTabBlog'), byId(ctx, 'blogTitleInput')));
    assert.ok(before(byId(ctx, 'blogFeatureImageSelect'), byId(ctx, 'blogSiteUrlInput')), 'details before the connection');
    assert.ok(before(byId(ctx, 'blogApiKeyInput'), byId(ctx, 'blogCorsDetails')));
    assert.ok(before(byId(ctx, 'publishPreviews'), byId(ctx, 'publishPreflight')), 'the line is no longer at the top');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('Publish Studio\'s words are in sentence case and its draft option comes first, short', async function () {
  var ctx = open(OPEN);
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.equal(byId(ctx, 'publishHeading').nextElementSibling.textContent,
      'Take the finished text out: copy it, save a file, or send it to your blog or LinkedIn.');
    assert.equal(labelOf(ctx, 'blogTitleInput'), 'Post title');
    assert.equal(labelOf(ctx, 'blogStatusSelect'), 'Publish as');
    assert.equal(labelOf(ctx, 'blogTagsInput'), 'Tags');
    assert.equal(labelOf(ctx, 'blogSlugInput'), 'Web address');
    assert.equal(labelOf(ctx, 'blogExcerptInput'), 'Excerpt');
    assert.equal(labelOf(ctx, 'blogApiKeyInput'), 'Admin API key');
    assert.equal(labelOf(ctx, 'blogFeatureImageSelect'), 'Feature image');
    assert.equal(byId(ctx, 'testBlogBtn').textContent, 'Test connection');
    assert.equal(byId(ctx, 'pubTabLinkedin').textContent, 'LinkedIn post');
    var options = Array.prototype.map.call(ctx.doc.querySelectorAll('#blogStatusSelect option'), function (o) {
      return [o.value, o.textContent];
    });
    assert.deepEqual(options, [['draft', 'Draft on your blog'], ['published', 'Publish now']]);
    assert.equal(byId(ctx, 'blogStatusSelect').value, 'draft');
    var model = byId(ctx, 'settingModel').placeholder;
    assert.equal(model, 'Or type a model’s exact id');
    assert.doesNotMatch(model, /claude|gpt|gemini|\d/i, 'names no model id');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

function openAt(url, stub) {
  return appDom.open({ url: url, beforeParse: stub });
}

var CORS_LINK = 'Ghost refuses this page? How to allow it';

test('opened as a file, the CORS help waits behind a link; the proxy URL sits with the connection (DR5b)', async function () {
  var ctx = openAt('file:///C:/Users/someone/Downloads/write_on.html');
  try {
    ctx.App.openPublishModal('blog');
    byId(ctx, 'pubTabBlog').click();
    var help = byId(ctx, 'blogCorsDetails');
    assert.equal(shown(ctx, 'blogCorsDetails'), true);
    assert.equal(help.open, false, 'folded until asked');
    assert.equal(help.querySelector('summary').textContent, CORS_LINK);
    assert.ok(byId(ctx, 'pubPanelBlog').contains(help));
    assert.match(byId(ctx, 'blogCorsSnippetCode').textContent, /header Origin null/);
    assert.equal(shown(ctx, 'blogProxyUrlRow'), true);
    assert.equal(help.contains(byId(ctx, 'blogProxyUrlInput')), false, 'the proxy URL is a setting, not help');
    assert.equal(labelOf(ctx, 'blogProxyUrlInput'), 'Proxy address');
    assert.equal(byId(ctx, 'blogAdvanced').contains(byId(ctx, 'blogProxyUrlInput')), true, 'under Advanced (ED-15)');
    assert.equal(byId(ctx, 'blogAdvanced').open, false, 'folded while no proxy is in use');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('served over http(s), the CORS help is hidden and the proxy URL still reachable (DR5b)', async function () {
  var ctx = openAt('http://localhost:8765/write_on.html');
  try {
    ctx.App.openPublishModal('blog');
    byId(ctx, 'pubTabBlog').click();
    assert.equal(shown(ctx, 'blogCorsDetails'), false);
    assert.equal(shown(ctx, 'blogProxyUrlRow'), true);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('in the desktop app and the iPad Scriptable build, where the proxy URL does nothing, neither shows (DR5b)', async function () {
  var stubs = [
    function (win) { win.electronAPI = { httpRequest: function () { return Promise.resolve({ ok: true, status: 200, text: '' }); } }; },
    function (win) { win.scriptableAPI = { httpRequest: function () { return Promise.resolve({ ok: true, status: 200, text: '' }); } }; }
  ];
  for (var i = 0; i < stubs.length; i++) {
    var ctx = openAt('file:///Applications/drafti.ng/write_on.html', stubs[i]);
    try {
      ctx.App.openPublishModal('blog');
      assert.equal(shown(ctx, 'blogCorsDetails'), false);
      assert.equal(shown(ctx, 'blogProxyUrlRow'), false);
      assert.equal(shown(ctx, 'blogAdvanced'), false, 'nor an Advanced with nothing in it');
    } finally {
      await appDom.closeApp(ctx.dom);
    }
  }
});

test('on the hosted app (connect-src \'self\'), neither the CORS help nor the proxy URL shows (DR5b)', async function () {
  function hostedFetch(route) {
    var routes = {
      '/api/health': { status: 'ok', version: '1' },
      '/api/session': { user: null }
    };
    var json = routes[route];
    return Promise.resolve({ status: json ? 200 : 404, text: function () { return Promise.resolve(JSON.stringify(json || { error: 'not_found' })); } });
  }
  var ctx = openAt('https://write.example/', function (win) { win.fetch = hostedFetch; });
  try {
    await new Promise(function (res) { setTimeout(res, 50); });
    ctx.App.openPublishModal('blog');
    assert.equal(shown(ctx, 'blogCorsDetails'), false);
    assert.equal(shown(ctx, 'blogProxyUrlRow'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
