'use strict';

// Publish Studio's LinkedIn tab (src/publish-ui.js, ADR 0037), in jsdom: signing in by each road, the
// words each failure says, saved mentions, the post's count, what Post and Copy send and say, and the
// guards for what is missing. LinkedIn itself is stood in for at publishing.js; the tokens are stand-ins.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function draft(images) {
  return {
    id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: images ? { images: images } : {},
    blocks: [{ id: 'b0', type: 'p', variants: ['A boat is a plan.'], activeVariant: 0 }]
  };
}

function open(settings, images) {
  var ctx = appDom.open({ drafts: [draft(images)], settings: settings });
  ctx.opened = [];
  ctx.win.open = function (url) { ctx.opened.push(url); };
  return ctx;
}

async function using(ctx, run) {
  try {
    ctx.App.openPublishModal('linkedin');
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

/** A listener's own promises, done. */
function tick() {
  return new Promise(function (resolve) { setTimeout(resolve, 20); });
}

async function press(ctx, id) {
  byId(ctx, id).click();
  await tick();
}

function type(ctx, id, value) {
  byId(ctx, id).value = value;
}

function status(ctx) {
  return byId(ctx, 'liConnStatus').textContent;
}

function toasts(ctx) {
  return byId(ctx, 'toastContainer').textContent;
}

/** LinkedIn stood in for: each call kept, each answer the test's own. */
function linkedin(ctx, answers) {
  var calls = [];
  Object.keys(answers).forEach(function (name) {
    ctx.win.WriteOnPublish[name] = async function (params) {
      calls.push([name, JSON.parse(JSON.stringify(Object.assign({}, params, { doc: undefined })))]);
      var answer = answers[name];
      if (answer instanceof Error) throw answer;
      return answer;
    };
  });
  return calls;
}

/** Sign in through a browser as a writer does: Authorize, then LinkedIn's address with `code`, in this sign-in's state (or `state`). */
async function comeBack(ctx, code, state) {
  type(ctx, 'liClientIdInput', 'client-1');
  await press(ctx, 'liOAuthConnectBtn');
  var started = new URL(ctx.opened[ctx.opened.length - 1]).searchParams.get('state');
  type(ctx, 'liAuthCodeInput', ' http://127.0.0.1:43821/linkedin/callback?code=' + code + '&state=' + (state || started) + ' ');
  await press(ctx, 'liExchangeCodeBtn');
  return started;
}

/** The desktop app's bridge stood in for: LinkedIn's return, in the sign-in's own state unless `over` says another. */
function desktopReturn(ctx, over) {
  ctx.win.electronAPI = {
    startLinkedinOAuth: async function (payload) {
      return Object.assign({ code: 'code-9', state: new URL(payload.authUrl).searchParams.get('state'), redirectUri: 'http://127.0.0.1/cb' }, over);
    }
  };
}

var PROFILE = { name: 'Hazel', authorUrn: 'urn:li:person:hazel' };

test('the address LinkedIn sent the browser to is exchanged for a token, kept with whose it is; without one it says so', async function () {
  await using(open(), async function (ctx) {
    var calls = linkedin(ctx, { exchangeLinkedinAuthCode: { accessToken: 'token-for-a-test' }, fetchLinkedinMemberProfile: PROFILE });
    await press(ctx, 'liExchangeCodeBtn');
    assert.equal(status(ctx), 'Paste the address LinkedIn sent your browser to first.');
    assert.equal(calls.length, 0);

    await comeBack(ctx, 'code-1');
    assert.equal(status(ctx), 'Connected as Hazel');
    assert.equal(calls[0][1].code, 'code-1');
    assert.equal(byId(ctx, 'liAccessTokenInput').value, 'token-for-a-test');
    assert.equal(byId(ctx, 'liAuthorUrnInput').value, PROFILE.authorUrn);
    assert.doesNotMatch(ctx.win.localStorage.getItem(appDom.KEYS.settings), /token-for-a-test/, 'the token is for this session only');
  });
});

test('an address from another sign-in, a code on its own, or one used already is refused in words', async function () {
  await using(open(), async function (ctx) {
    var calls = linkedin(ctx, { exchangeLinkedinAuthCode: { accessToken: 'token-for-a-test' }, fetchLinkedinMemberProfile: PROFILE });
    var first = await comeBack(ctx, 'code-1', 'another-state');
    assert.match(first, /^[0-9a-f]{64}$/);
    assert.match(status(ctx), /isn’t from the sign-in you started here/);
    type(ctx, 'liAuthCodeInput', 'code-1');
    await press(ctx, 'liExchangeCodeBtn');
    assert.match(status(ctx), /Paste the whole address/);
    assert.equal(calls.length, 0, 'nothing was exchanged');

    assert.notEqual(await comeBack(ctx, 'code-1'), first, 'each sign-in has a state of its own');
    assert.equal(status(ctx), 'Connected as Hazel');
    await press(ctx, 'liExchangeCodeBtn');
    assert.match(status(ctx), /isn’t from the sign-in you started here/, 'a sign-in is used once');
    assert.doesNotMatch(JSON.stringify(Object.assign({}, ctx.win.localStorage)), new RegExp(first), 'and never stored');
  });
});

test('a failed exchange or check says what LinkedIn said, or its own words when nothing was said', async function () {
  await using(open(), async function (ctx) {
    linkedin(ctx, { exchangeLinkedinAuthCode: new Error('bad code'), fetchLinkedinMemberProfile: new Error('') });
    await comeBack(ctx, 'code-1');
    assert.equal(status(ctx), 'bad code');
    await press(ctx, 'liVerifyTokenBtn');
    assert.equal(status(ctx), 'Verification failed');

    linkedin(ctx, { exchangeLinkedinAuthCode: new Error('') });
    await press(ctx, 'liExchangeCodeBtn');
    assert.equal(status(ctx), 'Exchange failed');
  });
});

test('a pasted token is checked: whose it is is shown and kept', async function () {
  await using(open(), async function (ctx) {
    var calls = linkedin(ctx, { fetchLinkedinMemberProfile: PROFILE });
    type(ctx, 'liAccessTokenInput', 'token-for-a-test');
    await press(ctx, 'liVerifyTokenBtn');
    assert.equal(status(ctx), 'Verified: Hazel (urn:li:person:hazel)');
    assert.equal(calls[0][1].accessToken, 'token-for-a-test');
    assert.equal(byId(ctx, 'liAuthorUrnInput').value, PROFILE.authorUrn);
  });
});

test('in a browser, Connect opens LinkedIn’s page and waits for the code; a setup that is missing is said', async function () {
  await using(open(), async function (ctx) {
    type(ctx, 'liClientIdInput', 'client-1');
    await press(ctx, 'liOAuthConnectBtn');
    assert.match(ctx.opened[0], /linkedin\.com.*client-1/);
    assert.match(status(ctx), /paste the whole address/);
    assert.equal(ctx.doc.activeElement, byId(ctx, 'liAuthCodeInput'));

    ctx.win.WriteOnPublish.buildLinkedinOAuthUrl = function () { throw new Error('Enter your Client ID first.'); };
    await press(ctx, 'liOAuthConnectBtn');
    assert.equal(status(ctx), 'Enter your Client ID first.');
    ctx.win.WriteOnPublish.buildLinkedinOAuthUrl = function () { throw null; };
    await press(ctx, 'liOAuthConnectBtn');
    assert.equal(status(ctx), 'OAuth setup needed');
  });
});

test('in the desktop app, Connect takes the code from the browser and exchanges it; with no secret it waits', async function () {
  await using(open(), async function (ctx) {
    desktopReturn(ctx);
    var calls = linkedin(ctx, { exchangeLinkedinAuthCode: { accessToken: 'token-for-a-test' }, fetchLinkedinMemberProfile: PROFILE });
    type(ctx, 'liClientIdInput', 'client-1');
    await press(ctx, 'liOAuthConnectBtn');
    assert.match(status(ctx), /enter the client secret/);
    assert.equal(byId(ctx, 'liAuthCodeInput').value, 'code-9');

    desktopReturn(ctx, { code: undefined });
    await press(ctx, 'liOAuthConnectBtn');
    assert.equal(byId(ctx, 'liAuthCodeInput').value, '');

    type(ctx, 'liClientSecretInput', 'secret-for-a-test');
    desktopReturn(ctx, { state: 'another-state' });
    await press(ctx, 'liOAuthConnectBtn');
    assert.match(status(ctx), /isn’t from the sign-in you started here/);
    assert.equal(calls.length, 0);

    desktopReturn(ctx);
    await press(ctx, 'liOAuthConnectBtn');
    assert.equal(status(ctx), 'Connected as Hazel');
    assert.equal(calls[0][1].redirectUri, 'http://127.0.0.1/cb');
    assert.match(toasts(ctx), /Connected LinkedIn: Hazel/);
  });
});

test('in the desktop app, a code taken before the client secret was typed is exchanged as it stands', async function () {
  await using(open(), async function (ctx) {
    desktopReturn(ctx);
    var calls = linkedin(ctx, { exchangeLinkedinAuthCode: { accessToken: 'token-for-a-test' }, fetchLinkedinMemberProfile: PROFILE });
    type(ctx, 'liClientIdInput', 'client-1');
    await press(ctx, 'liOAuthConnectBtn');
    type(ctx, 'liClientSecretInput', 'secret-for-a-test');
    await press(ctx, 'liExchangeCodeBtn');
    assert.equal(calls[0][1].code, 'code-9');
    assert.equal(status(ctx), 'Connected as Hazel');
  });
});

test('a mention is saved, put into the post, and removed; a name or URN that is wrong is refused', async function () {
  await using(open(), async function (ctx) {
    var area = byId(ctx, 'liCommentaryTextarea');
    var chips = byId(ctx, 'liMentionChips');
    assert.match(chips.textContent, /No saved mention contacts/);
    type(ctx, 'liContactNameInput', 'Alice');
    type(ctx, 'liContactUrnInput', 'alice');
    await press(ctx, 'liAddContactBtn');
    assert.match(toasts(ctx), /Enter exact name/);
    type(ctx, 'liContactNameInput', '');
    type(ctx, 'liContactUrnInput', 'urn:li:person:alice_1');
    await press(ctx, 'liAddContactBtn');
    assert.equal(chips.querySelectorAll('button').length, 0);

    area.value = 'Thanks';
    area.setSelectionRange(6, 6);
    type(ctx, 'liContactNameInput', 'Alice');
    await press(ctx, 'liAddContactBtn');
    assert.equal(area.value, 'Thanks @[Alice](urn:li:person:alice_1)');
    assert.equal(byId(ctx, 'liContactNameInput').value, '');

    area.value = 'Thanks ';
    area.setSelectionRange(7, 7);
    chips.querySelector('button').click();
    assert.equal(area.value, 'Thanks @[Alice](urn:li:person:alice_1)', 'no second space');

    chips.querySelector('button span').click();
    assert.match(chips.textContent, /No saved mention contacts/);
  });
});

test('a mention goes at the end where the post says nothing of a selection, and keeps quiet with no contacts list', async function () {
  await using(open(), async function (ctx) {
    var area = byId(ctx, 'liCommentaryTextarea');
    ctx.App.getState().settings.linkedinContacts = 'not a list';
    ctx.App.openPublishModal('linkedin');
    assert.match(byId(ctx, 'liMentionChips').textContent, /No saved mention contacts/);
    ctx.App.getState().settings.linkedinContacts = [{ id: 'li1', name: 'Bo', urn: 'urn:li:person:bo' }];
    ctx.App.openPublishModal('linkedin');
    area.value = '';
    Object.defineProperty(area, 'selectionStart', { value: null, configurable: true });
    Object.defineProperty(area, 'selectionEnd', { value: null, configurable: true });
    area.setSelectionRange = undefined;
    byId(ctx, 'liMentionChips').querySelector('button').click();
    assert.equal(area.value, '@[Bo](urn:li:person:bo)');
  });
});

test('the count goes red past 3,000, and Refresh from draft makes the post again', async function () {
  await using(open(), async function (ctx) {
    var area = byId(ctx, 'liCommentaryTextarea');
    var made = area.value;
    area.value = new Array(3002).join('a');
    area.dispatchEvent(new ctx.win.Event('input'));
    assert.match(byId(ctx, 'liCharCount').textContent, /3,001 \/ 3,000 chars/);
    assert.notEqual(byId(ctx, 'liCharCount').style.color, '');
    await press(ctx, 'liRefreshFromDraftBtn');
    assert.equal(area.value, made);
    assert.equal(byId(ctx, 'liCharCount').style.color, '');
  });
});

test('the image picker lists the draft’s images by what they are called', async function () {
  var images = {
    a: { dataUri: PNG, alt: 'A boat' },
    b: { dataUri: PNG, filename: 'plan.png' },
    c: { dataUri: PNG },
    d: { alt: 'no data' },
    e: null
  };
  await using(open(undefined, images), async function (ctx) {
    var labels = Array.from(byId(ctx, 'liImageSelect').options).map(function (o) { return o.textContent; });
    assert.deepEqual(labels, ['None (text only)', 'A boat', 'plan.png', 'c']);
    assert.equal(byId(ctx, 'blogFeatureImageSelect').options[0].textContent, 'None');
  });
});

test('Post sends the tab’s words and says where it went; a failure is said under Send', async function () {
  await using(open(), async function (ctx) {
    var calls = linkedin(ctx, { publishToLinkedin: { postUrl: 'https://www.linkedin.com/feed/update/1/', authorUrn: PROFILE.authorUrn } });
    type(ctx, 'liAccessTokenInput', 'token-for-a-test');
    type(ctx, 'liCommentaryTextarea', 'A plan.');
    await press(ctx, 'liPublishDirectBtn');
    assert.equal(calls[0][1].commentary, 'A plan.');
    assert.equal(calls[0][1].visibility, 'PUBLIC');
    assert.equal(byId(ctx, 'liPublishResult').querySelector('a').href, 'https://www.linkedin.com/feed/update/1/');
    assert.equal(shown(ctx, 'liPublishResult'), true);
    assert.equal(byId(ctx, 'liAuthorUrnInput').value, PROFILE.authorUrn, 'whose it is is kept');
    assert.equal(byId(ctx, 'liPublishDirectBtn').disabled, false);

    linkedin(ctx, { publishToLinkedin: new Error('token expired') });
    await press(ctx, 'liPublishDirectBtn');
    assert.equal(byId(ctx, 'liPublishResult').textContent, 'token expired');
    linkedin(ctx, { publishToLinkedin: new Error('') });
    await press(ctx, 'liPublishDirectBtn');
    assert.equal(byId(ctx, 'liPublishResult').textContent, 'LinkedIn publish failed');
    assert.equal(byId(ctx, 'liPublishDirectBtn').textContent, 'Post directly to LinkedIn');
  });
});

test('what a caller gives, even an empty value, is what is sent', async function () {
  await using(open(), async function (ctx) {
    var calls = linkedin(ctx, { publishToLinkedin: {} });
    await ctx.App.publishCurrentDraftToLinkedin({ accessToken: 't', authorUrn: '', visibility: 'CONNECTIONS', commentary: '', imageRef: '', proxyUrl: '' });
    assert.deepEqual(
      [calls[0][1].authorUrn, calls[0][1].visibility, calls[0][1].commentary, calls[0][1].imageRef, calls[0][1].proxyUrl],
      ['', 'CONNECTIONS', '', '', '']
    );
    ctx.App.getState().docs.length = 0;
    await assert.rejects(ctx.App.publishCurrentDraftToLinkedin(), /No active draft/);
  });
});

test('Copy and open puts the post on the clipboard without mention markup', async function () {
  await using(open(), async function (ctx) {
    type(ctx, 'liCommentaryTextarea', 'Thanks @[Alice](urn:li:person:alice_1)');
    var clip = await ctx.App.copyAndOpenLinkedinComposer();
    assert.equal(clip, 'Thanks @Alice');
    assert.equal(ctx.opened[0], 'https://www.linkedin.com/feed/?shareActive=true');
    byId(ctx, 'liCommentaryTextarea').remove();
    assert.equal(await ctx.App.copyAndOpenLinkedinComposer(), ctx.win.WriteOnPublish.stripLinkedinMentionsForClipboard(ctx.win.WriteOnPublish.formatDraftForLinkedin(ctx.App.getDoc()).text));
  });
});

// The page's own markup always has these; the part still looks before it writes.
test('Publish opens without the LinkedIn tab’s fields', async function () {
  await using(open(), async function (ctx) {
    ['liAccessTokenInput', 'liClientIdInput', 'liVisibilitySelect', 'liConnStatus', 'liCharCount', 'liMentionChips', 'linkedinGuideDetails',
      'liPublishResult', 'liImageSelect', 'blogStatusSelect'].forEach(function (id) {
      byId(ctx, id).remove();
    });
    assert.doesNotThrow(function () { ctx.App.openPublishModal('linkedin'); });
    var calls = linkedin(ctx, { publishToLinkedin: {} });
    await ctx.App.publishCurrentDraftToLinkedin({});
    assert.equal(calls[0][1].visibility, 'PUBLIC');
  });
});

test('a post that is live on Ghost is linked twice: in the editor and as readers see it', async function () {
  await using(open(), async function (ctx) {
    ctx.win.WriteOnPublish.publishToBlog = async function () {
      return { id: 'g1', status: 'published', url: 'https://blog.example/p/', editorUrl: 'https://blog.example/ghost/#/editor/post/g1', updatedAt: 'now' };
    };
    await press(ctx, 'sendBlogBtn');
    var links = Array.from(byId(ctx, 'blogPublishResult').querySelectorAll('a'), function (a) { return [a.textContent, a.getAttribute('href')]; });
    assert.deepEqual(links, [['Open in Ghost Editor', 'https://blog.example/ghost/#/editor/post/g1'], ['View Live Post', 'https://blog.example/p/']]);
  });
});

// The Ghost tab and the Studio's opening. Ghost is stood in for at publishing.js, as LinkedIn is above.
var GHOST_ANSWER = { id: 'g1', status: 'draft', url: '', editorUrl: 'https://blog.example/ghost/#/editor/post/g1', updatedAt: 'then' };

function ghost(ctx, answers) {
  var calls = [];
  Object.keys(answers).forEach(function (name) {
    ctx.win.WriteOnPublish[name] = async function (params) {
      calls.push(JSON.parse(JSON.stringify(Object.assign({}, params, { doc: undefined }))));
      var answer = answers[name];
      if (answer && answer.thrown !== undefined) throw answer.thrown;
      return answer;
    };
  });
  return calls;
}

test('what a caller gives Ghost, even an empty value, is what is sent; a sent post is updated only when asked', async function () {
  await using(open(), async function (ctx) {
    var calls = ghost(ctx, { publishToBlog: GHOST_ANSWER });
    await ctx.App.publishCurrentDraftToBlog({ siteUrl: 'https://blog.example', adminApiKey: 'k', proxyUrl: '', tagsCsv: '', slug: 'mine', excerpt: '', featureImageRef: '' });
    assert.deepEqual([calls[0].proxyUrl, calls[0].tagsCsv, calls[0].slug, calls[0].featureImageRef, calls[0].existingPostId], ['', '', 'mine', '', '']);
    assert.equal(ctx.App.getDoc().meta.ghostPost.slug, 'mine');
    await ctx.App.publishCurrentDraftToBlog({ updateExisting: true });
    assert.deepEqual([calls[1].existingPostId, calls[1].updatedAt], ['g1', 'then']);
    ctx.App.openPublishModal('blog');
    assert.equal(byId(ctx, 'blogUpdateExistingCheck').checked, true);
    await ctx.App.publishCurrentDraftToBlog();
    assert.equal(calls[2].existingPostId, 'g1');
    await ctx.App.publishCurrentDraftToBlog({ updateExisting: false });
    assert.equal(calls[3].existingPostId, '');
  });
});

test('Test connection names the site, or its address, or says what went wrong', async function () {
  await using(open(), async function (ctx) {
    type(ctx, 'blogSiteUrlInput', 'https://blog.example');
    type(ctx, 'blogApiKeyInput', 'a'.repeat(24) + ':' + 'b'.repeat(64)); // a stand-in
    var status = async function (answer) {
      ghost(ctx, { testBlogConnection: answer });
      await press(ctx, 'testBlogBtn');
      return byId(ctx, 'blogConnStatus').textContent;
    };
    assert.equal(await status({ siteTitle: 'Harbour', url: 'https://blog.example' }), 'Connected to Harbour');
    assert.equal(await status({ url: 'https://blog.example' }), 'Connected to https://blog.example');
    assert.equal(await status({ thrown: new Error('401 from Ghost') }), '401 from Ghost');
    assert.equal(await status({ thrown: null }), 'Ghost test failed');
  });
});

test('the Ghost tab works without the fields it looks for first, and with no draft Publish does not open', async function () {
  await using(open(), async function (ctx) {
    ['blogTitleInput', 'blogSiteUrlInput', 'blogUpdateExistingCheck', 'blogCorsSnippetCode', 'sendBlogBtn'].forEach(function (id) {
      byId(ctx, id).remove();
    });
    var calls = ghost(ctx, { publishToBlog: GHOST_ANSWER });
    await ctx.App.publishCurrentDraftToBlog({});
    assert.equal(calls[0].title, 'Boats');
    var copied = [];
    ctx.win.navigator.clipboard = { writeText: async function (text) { copied.push(text); } };
    await press(ctx, 'copyBlogHtmlBtn');
    await press(ctx, 'copyBlogCorsBtn');
    assert.doesNotThrow(function () { ctx.App.getState().docs.length = 0; ctx.App.openPublishModal('blog'); });
    await assert.rejects(ctx.App.publishCurrentDraftToBlog(), /No active draft/);
  });
});

test('Undo while a post is on its way to Ghost: the draft still knows its post (stream #188, sync-keeps)', async function () {
  await using(open(), async function (ctx) {
    var answer;
    ctx.win.WriteOnPublish.publishToBlog = function () { return new Promise(function (resolve) { answer = resolve; }); };
    byId(ctx, 'sourceToggleBtn').click(); // an edit in Source: one Undo step
    byId(ctx, 'sourceTextarea').value += '\nChanged.\n';
    byId(ctx, 'sourceToggleBtn').click();
    var sending = ctx.App.publishCurrentDraftToBlog({ siteUrl: 'https://blog.example', adminApiKey: 'k' });
    await new Promise(function (resolve) { setTimeout(resolve, 20); });
    assert.equal(ctx.App.performUndo(), true);
    answer(GHOST_ANSWER);
    await sending;
    assert.equal(ctx.App.getDoc().meta.ghostPost.id, 'g1');
    // Its draft gone for good meanwhile: nothing to keep it on, and nothing fails.
    sending = ctx.App.publishCurrentDraftToBlog({});
    await new Promise(function (resolve) { setTimeout(resolve, 20); });
    ctx.App.getState().docs.length = 0;
    answer(GHOST_ANSWER);
    assert.equal((await sending).id, 'g1');
  });
});
