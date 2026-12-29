'use strict';

// Publishing a draft as a drafti.ng page, the page's side (issue #158, PP1; docs/adr/0023): when the
// tab shows, the address a draft takes, the @name's form, what is sent, the server's answers in
// words, and what the tab says of a draft's page. The dialog: publish-page.e2e.test.js; Chromium and
// the real server: publish-page.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Pages = require('../src/pages.js');
var Notes = require('../src/notes.js');
var Core = require('../src/core.js');
var Publish = require('../src/publishing.js');
var pageHtml = require('../server/lib/page-html.js');
var pageShell = require('../server/lib/page-shell.js'); // the pages' shell: the build copies this file into the page as WriteOnPageShell (ADR 0054)

// The app's stylesheet as the page carries it, typefaces first.
var APP_CSS = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'fonts.css'), 'utf8');

function fakeApi(answers) {
  var calls = [];
  function answer(method, route, body) {
    calls.push({ method: method, route: route, body: body });
    var a = answers[method + ' ' + route.split('?')[0]] || { status: 0, json: null };
    return Promise.resolve(a);
  }
  return {
    calls: calls,
    get: function (route) { return answer('GET', route); },
    post: function (route, body) { return answer('POST', route, body); },
    put: function (route, body) { return answer('PUT', route, body); },
    del: function (route, body) { return answer('DELETE', route, body); }
  };
}

test('the tab shows only on the hosted app with someone signed in', function () {
  assert.equal(Pages.available({ hosted: true, user: { id: 'u1' } }), true);
  assert.equal(Pages.available({ hosted: true, user: null }), false);
  assert.equal(Pages.available({ hosted: false, user: { id: 'u1' } }), false);
  assert.equal(Pages.available(null), false);
});

test('a draft\'s address comes from its title: lower case, hyphens, no accents, at most 80', function () {
  assert.equal(Pages.slugFor('On Walking, Far & Wide!'), 'on-walking-far-wide');
  assert.equal(Pages.slugFor('  Café crème — à la carte  '), 'cafe-creme-a-la-carte');
  assert.equal(Pages.slugFor('Ystrad Fflur: ŵ ŷ'), 'ystrad-fflur-w-y');
  assert.equal(Pages.slugFor(''), 'untitled');
  assert.equal(Pages.slugFor('!!!'), 'untitled');
  assert.equal(Pages.slugFor('日本語'), 'untitled');
  var long = Pages.slugFor('word '.repeat(40));
  assert.ok(long.length <= 80);
  assert.match(long, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

test('an @name is checked as the server checks it, before it is sent', function () {
  assert.equal(Pages.handleOf(' @Ada-Writes '), 'ada-writes');
  assert.equal(Pages.handleProblem('@ada'), '');
  assert.equal(Pages.handleProblem('ada-writes-2'), '');
  ['', 'a', '-ada', 'ada-', 'a b', 'ådå', 'x'.repeat(31)].forEach(function (bad) {
    assert.match(Pages.handleProblem(bad), /2 to 30/, bad);
  });
});

test('what is sent: the draft\'s id, its title, the address its title gives and the article, nothing else', function () {
  var doc = Core.parseWorkingMarkdown('# A title\n\nWords^[a side note].');
  doc.id = 'doc_abc';
  doc.title = 'A title';
  var body = Pages.body(doc, Notes.article(doc, Core, Publish.renderHtmlRuns));
  assert.deepEqual(Object.keys(body).sort(), ['draftId', 'hideFromSearch', 'html', 'images', 'slug', 'title']);
  assert.equal(body.hideFromSearch, false);
  assert.deepEqual(body.images, {});
  assert.equal(body.draftId, 'doc_abc');
  assert.equal(body.title, 'A title');
  assert.equal(body.slug, 'a-title');
  assert.match(body.html, /<span class="sidenote">a side note<\/span>/);
  assert.equal(Pages.body(doc, { html: '' }, 'S7').draftId, 'S7', 'the server\'s id once synced');
  var untitled = Core.parseWorkingMarkdown('Just words.');
  untitled.id = 'doc_x';
  assert.equal(Pages.body(untitled, Notes.article(untitled, Core, Publish.renderHtmlRuns)).title, 'Untitled');
});

test('the server keeps the article as the notes export renders it: the typography is the same', function () {
  var doc = Core.parseWorkingMarkdown([
    '# Margins & more', '', '[In the beginning]{.newthought} words^[A side note with *emphasis*.] and[A margin note.]{.marginnote}.', '',
    '::: {.fullwidth}', 'A wide paragraph^[Its note.].', ':::', '', '- a', '    - b', '', '3. c', '', '> q', '', '---', '',
    '```js', 'if (a < b) {}', '```', '', 'A [link](https://example.com/?a=1&b=2), **bold**, ~~gone~~ and `code`.'
  ].join('\n'));
  var html = Notes.article(doc, Core, Publish.renderHtmlRuns).html;
  assert.equal(pageHtml.sanitise(html), html.replace(/<hr \/>/g, '<hr/>'));
});

test('load: the @name and pages, or a failure in words', async function () {
  var api = fakeApi({ 'GET /api/pages': { status: 200, json: { handle: 'ada', index: true, typeface: 'ibm-plex-mono', pages: [{ draftId: 'd1' }] } } });
  assert.deepEqual(await Pages.load(api), { ok: true, handle: 'ada', name: '', index: true, typeface: 'ibm-plex-mono', pages: [{ draftId: 'd1' }], oldSlugs: [] });
  var older = fakeApi({ 'GET /api/pages': { status: 200, json: { handle: 'ada', pages: [] } } });
  assert.equal((await Pages.load(older)).index, false, 'an answer without the setting: off');
  assert.equal((await Pages.load(older)).typeface, 'serif', 'an answer without the typeface: the default');
  var none = await Pages.load(fakeApi({}));
  assert.equal(none.ok, false);
  assert.match(none.message, /reach drafti.ng/);
  var out = await Pages.load(fakeApi({ 'GET /api/pages': { status: 401, json: { error: 'not_signed_in' } } }));
  assert.equal(out.signedOut, true);
  assert.match(out.message, /signed out/);
});

test('claim: the @name as kept, or why not', async function () {
  var api = fakeApi({ 'PUT /api/pages/handle': { status: 200, json: { handle: 'ada' } } });
  assert.deepEqual(await Pages.claim(api, '@Ada'), { ok: true, handle: 'ada' });
  assert.deepEqual(api.calls[0].body, { handle: 'ada' });
  var taken = await Pages.claim(fakeApi({ 'PUT /api/pages/handle': { status: 409, json: { error: 'handle_taken' } } }), 'ada');
  assert.match(taken.message, /taken/);
  var reserved = await Pages.claim(fakeApi({ 'PUT /api/pages/handle': { status: 400, json: { error: 'reserved_handle' } } }), 'admin');
  assert.match(reserved.message, /kept for the site/);
  var full = await Pages.claim(fakeApi({ 'PUT /api/pages/handle': { status: 409, json: { error: 'old_names_kept' } } }), 'ada-five');
  assert.match(full.message, /three old @names .*go back to one of them/);
  var soon = await Pages.claim(fakeApi({ 'PUT /api/pages/handle': { status: 429, json: { error: 'too_many_names' } } }), 'ada-five');
  assert.match(soon.message, /three times in a week/);
  var badForm = fakeApi({});
  var bad = await Pages.claim(badForm, 'a');
  assert.match(bad.message, /2 to 30/);
  assert.equal(badForm.calls.length, 0, 'not sent');
});

test('publish and unpublish: the page, or why not', async function () {
  var page = { draftId: 'd1', path: '/@ada/t', state: 'published', publishedAt: 1, updatedAt: 1 };
  var api = fakeApi({ 'POST /api/pages': { status: 201, json: { page: page } }, 'DELETE /api/pages/page': { status: 200, json: { page: Object.assign({}, page, { state: 'gone' }) } } });
  assert.deepEqual(await Pages.publish(api, { draftId: 'd1', slug: 't' }), { ok: true, page: page, created: true });
  var gone = await Pages.unpublish(api, 'doc 1/2');
  assert.equal(gone.page.state, 'gone');
  assert.equal(api.calls[1].route, '/api/pages/page?draftId=doc%201%2F2');
  var again = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 200, json: { page: page } } }), { slug: 't' });
  assert.equal(again.created, false);
  var codes = { too_large: /too long/, too_many_requests: /minute/, no_handle: /@name/, bad_page: /couldn’t be published/, not_found: /isn’t published/, server_error: /couldn’t/ };
  for (var code in codes) {
    var res = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 400, json: { error: code } } }), { slug: 't' });
    assert.equal(res.ok, false);
    assert.match(res.message, codes[code], code);
  }
  var odd = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 200, json: {} } }), { slug: 't' });
  assert.equal(odd.ok, false);
});

test('a draft\'s page among the list', function () {
  var pages = [{ draftId: 'a' }, { draftId: 'b' }];
  assert.equal(Pages.pageOf(pages, 'b'), pages[1]);
  assert.equal(Pages.pageOf(pages, 'c'), null);
  assert.equal(Pages.pageOf(null, 'a'), null);
});

test('what the tab says of a draft\'s page: not yet, published at its address, or gone', function () {
  var none = Pages.view(null, 'https://w.example');
  assert.equal(none.state, 'none');
  assert.equal(none.publish, 'Publish');
  assert.equal(none.canUnpublish, false);
  assert.equal(none.address, '');
  assert.match(none.line, /public page/);
  var at = new Date(2026, 11, 15, 12).getTime();
  var live = Pages.view({ path: '/@ada/t', state: 'published', publishedAt: at, updatedAt: at }, 'https://w.example');
  assert.equal(live.address, 'https://w.example/@ada/t');
  assert.equal(live.publish, 'Publish again');
  assert.equal(live.canUnpublish, true);
  assert.match(live.line, /Published 15 December 2026/);
  assert.match(live.line, /only when you publish again/);
  var gone = Pages.view({ path: '/@ada/t', state: 'gone', publishedAt: at, updatedAt: at }, 'https://w.example');
  assert.equal(gone.canUnpublish, false);
  assert.equal(gone.publish, 'Publish again');
  assert.match(gone.line, /Unpublished/);
});

// PP2 (docs/adr/0024): images, changing addresses and the @name, hiding from search engines, the list.
var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function withImages() {
  var doc = Core.parseWorkingMarkdown('# Cats\n\nA cat ![Tom](wo-img://img_1) and ![Gone](wo-img://img_9) and ![Web](https://e.x/a.png).');
  doc.id = 'doc_c';
  doc.title = 'Cats';
  doc.meta = { images: { img_1: { id: 'img_1', dataUri: PNG }, img_2: { id: 'img_2', dataUri: PNG } } };
  return doc;
}

test('a page\'s images go with it: the ones it shows, by their id in the draft, as they are kept', function () {
  var doc = withImages();
  var article = Notes.article(doc, Core, Publish.renderHtmlRuns, { keepImageRefs: true });
  assert.match(article.html, /<img src="wo-img:\/\/img_1" alt="Tom"/, 'the draft\'s own reference, for the server to swap');
  var body = Pages.body(doc, article, null, { hideFromSearch: true });
  assert.deepEqual(body.images, { img_1: PNG }, 'not the unshown one, nor one the draft has lost, nor a web image');
  assert.equal(body.hideFromSearch, true);
  assert.match(Notes.article(doc, Core, Publish.renderHtmlRuns).html, /<img src="data:image\/png/, 'the export still embeds them');
  var kept = pageHtml.sanitise(article.html, { 'wo-img://img_1': '/@/images/x.png' });
  assert.match(kept, /<img src="\/@\/images\/x.png" alt="Tom" loading="lazy"\/>/, 'the server keeps the renderer\'s image');
  assert.doesNotMatch(kept, /e\.x|img_9/, 'and nothing from elsewhere');
});

test('an address is checked as the server checks it, before it is sent', function () {
  assert.equal(Pages.slugProblem('on-walking-2'), '');
  ['', 'On walking', '-x', 'x-', 'a--b', 'x'.repeat(81), 'é', 'a_b'].forEach(function (bad) {
    assert.match(Pages.slugProblem(bad), /letters/, bad);
  });
});

test('change: a page\'s new address or search setting, or why not', async function () {
  var page = { draftId: 'd1', slug: 'new', path: '/@ada/new', state: 'published', hideFromSearch: true };
  var api = fakeApi({ 'PUT /api/pages/page': { status: 200, json: { page: page } } });
  assert.deepEqual(await Pages.change(api, 'd 1', { slug: ' New ', hideFromSearch: true }), { ok: true, page: page });
  assert.equal(api.calls[0].route, '/api/pages/page?draftId=d%201');
  assert.deepEqual(api.calls[0].body, { slug: 'new', hideFromSearch: true });
  var taken = await Pages.change(fakeApi({ 'PUT /api/pages/page': { status: 409, json: { error: 'slug_taken' } } }), 'd1', { slug: 'x', hideFromSearch: false });
  assert.match(taken.message, /Another of your pages/);
  var unsent = fakeApi({});
  assert.match((await Pages.change(unsent, 'd1', { slug: 'No good', hideFromSearch: false })).message, /letters/);
  assert.equal(unsent.calls.length, 0);
});

test('the server\'s answers on images and @names in words', async function () {
  var codes = { bad_image: /PNG, JPEG, GIF or WebP/, image_too_large: /5 MB/, images_too_large: /40 images/ };
  for (var code in codes) {
    var res = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 413, json: { error: code } } }), { slug: 't' });
    assert.match(res.message, codes[code], code);
  }
  var renamed = await Pages.claim(fakeApi({ 'PUT /api/pages/handle': { status: 200, json: { handle: 'ada-two' } } }), 'ada-two');
  assert.deepEqual(renamed, { ok: true, handle: 'ada-two' }, 'claiming again changes it');
});

test('the list of my pages: each one\'s title, address and state', function () {
  var pages = [
    { draftId: 'a', title: 'One', path: '/@ada/one', state: 'published', hideFromSearch: false },
    { draftId: 'b', title: 'Two', path: '/@ada/two', state: 'published', hideFromSearch: true },
    { draftId: 'c', title: '', path: '/@ada/three', state: 'gone', hideFromSearch: false }
  ];
  var rows = Pages.listView(pages, 'https://w.example');
  assert.deepEqual(rows.map(function (r) { return [r.draftId, r.title, r.address, r.state]; }), [
    ['a', 'One', 'https://w.example/@ada/one', 'Published'],
    ['b', 'Two', 'https://w.example/@ada/two', 'Published, hidden from search engines'],
    ['c', '(unpublished)', 'https://w.example/@ada/three', 'Unpublished: its address answers “gone”']
  ]);
  assert.deepEqual(Pages.listView(null, 'x'), []);
});

// HO-01: any page can be taken down from the list, whatever happened to its draft.
test('HO-01: each row offers what can be done to its page: Unpublish while live, Publish again where this device has its draft', function () {
  var pages = [
    { draftId: 'a', title: 'One', path: '/@ada/one', state: 'published', hideFromSearch: false },
    { draftId: 'b', title: 'Two', path: '/@ada/two', state: 'published', hideFromSearch: true },
    { draftId: 'c', title: '', path: '/@ada/three', state: 'gone', hideFromSearch: false },
    { draftId: 'd', title: '', path: '/@ada/four', state: 'gone', hideFromSearch: false }
  ];
  var here = function (id) { return id === 'a' || id === 'c'; };
  var actions = Pages.listView(pages, 'https://w.example', here).map(function (r) { return r.action; });
  assert.deepEqual(actions[0], { kind: 'unpublish', label: 'Unpublish', name: 'Unpublish: One', ask: '' });
  assert.equal(actions[1].kind, 'unpublish');
  assert.equal(actions[1].label, 'Unpublish…', 'a page whose draft isn’t here asks first: it can’t be published again from here');
  assert.equal(actions[1].name, 'Unpublish: Two');
  assert.match(actions[1].ask, /draft isn’t among the drafts on this device.*can’t be published again from here/);
  assert.deepEqual(actions[2], { kind: 'publish', label: 'Publish again', name: 'Publish again: https://w.example/@ada/three', ask: '' });
  assert.equal(actions[3], null, 'taken down and no draft here: nothing to press');
  assert.equal(Pages.listView(pages, 'https://w.example')[0].action.label, 'Unpublish…', 'with no drafts known, every live page asks first');
});

test('HO-01: what taking a page down says, by whether its draft is here', function () {
  assert.match(Pages.unpublishedLine(true), /Publishing again brings it back at the same address/);
  assert.match(Pages.unpublishedLine(false), /Its draft isn’t on this device, so it can’t be published again from here/);
});

// PP3 (docs/adr/0025): the index of my pages, off until I turn it on.
test('setIndex: turns the index on or off, or says why not', async function () {
  var api = fakeApi({ 'PUT /api/pages/index': { status: 200, json: { index: true } } });
  assert.deepEqual(await Pages.setIndex(api, 1), { ok: true, index: true });
  assert.deepEqual(api.calls, [{ method: 'PUT', route: '/api/pages/index', body: { on: true } }]);
  var early = await Pages.setIndex(fakeApi({ 'PUT /api/pages/index': { status: 409, json: { error: 'no_handle' } } }), true);
  assert.equal(early.ok, false);
  assert.match(early.message, /@name first/);
  assert.match((await Pages.setIndex(fakeApi({}), false)).message, /reach drafti.ng/);
});

test('what the tab says of the index: hidden before an @name; its address and feed when on', function () {
  assert.deepEqual(Pages.indexView(null, false, 'https://w.example'), { show: false, on: false, address: '', feed: '' });
  assert.deepEqual(Pages.indexView('ada', false, 'https://w.example'), { show: true, on: false, address: '', feed: '' });
  assert.deepEqual(Pages.indexView('ada', true, 'https://w.example'), { show: true, on: true, address: 'https://w.example/@ada', feed: 'https://w.example/@ada/feed.xml' });
});

// PP5 (the owner, 15 December 2026; docs/adr/0028): the typeface of a writer's pages is their setting.
var pageFonts = require('../server/lib/page-fonts.js');

test('the typefaces offered are the server\'s, in its order, the reader\'s own serif first; each named and previewed in its face', function () {
  assert.deepEqual(Pages.TYPEFACES.map(function (f) { return f.id; }), pageFonts.ids());
  assert.equal(Pages.TYPEFACES[0].label, 'Reader’s own serif');
  Pages.TYPEFACES.forEach(function (f) {
    assert.ok(f.label && f.note && f.family, f.id);
    assert.doesNotMatch(f.family, /url\(|;|[{}]/, 'a font-family value only');
  });
  assert.match(Pages.TYPEFACES[1].family, /^'Alegreya Sans'/);
  assert.match(Pages.TYPEFACES[2].family, /^'IBM Plex Mono'/);
  assert.equal(Pages.typefaceOf('alegreya-sans'), 'alegreya-sans');
  ['caveat', '', null, undefined, 'toString'].forEach(function (v) { assert.equal(Pages.typefaceOf(v), 'serif', String(v)); });
});

test('setTypeface: the face now chosen, or why not; nothing sent for a face not offered', async function () {
  var api = fakeApi({ 'PUT /api/pages/typeface': { status: 200, json: { typeface: 'alegreya-sans' } } });
  assert.deepEqual(await Pages.setTypeface(api, 'alegreya-sans'), { ok: true, typeface: 'alegreya-sans' });
  assert.deepEqual(api.calls, [{ method: 'PUT', route: '/api/pages/typeface', body: { typeface: 'alegreya-sans' } }]);
  var unknown = fakeApi({});
  var out = await Pages.setTypeface(unknown, 'caveat');
  assert.equal(out.ok, false);
  assert.match(out.message, /isn’t one of the typefaces/);
  assert.deepEqual(unknown.calls, []);
  var refused = await Pages.setTypeface(fakeApi({ 'PUT /api/pages/typeface': { status: 400, json: { error: 'bad_typeface' } } }), 'serif');
  assert.match(refused.message, /isn’t one of the typefaces/);
  var early = await Pages.setTypeface(fakeApi({ 'PUT /api/pages/typeface': { status: 409, json: { error: 'no_handle' } } }), 'serif');
  assert.match(early.message, /@name first/);
  assert.match((await Pages.setTypeface(fakeApi({}), 'serif')).message, /reach drafti.ng/);
});

// Writers' subdomains (issue #175, SD1): when the server gives a page's address and the writer's site, they are shown.
test('the server\'s addresses are shown when it gives them: a page\'s, the list\'s, the index\'s and its feed', function () {
  var at = Date.UTC(2026, 11, 15);
  var page = { draftId: 'd', title: 'T', path: '/@ada/t', address: 'https://ada.w.example/t', state: 'published', publishedAt: at, updatedAt: at };
  assert.equal(Pages.view(page, 'https://w.example').address, 'https://ada.w.example/t');
  assert.equal(Pages.view(Object.assign({}, page, { state: 'gone' }), 'https://w.example').address, 'https://ada.w.example/t');
  assert.equal(Pages.listView([page], 'https://w.example')[0].address, 'https://ada.w.example/t');
  assert.deepEqual(Pages.indexView('ada', true, 'https://w.example', 'https://ada.w.example'),
    { show: true, on: true, address: 'https://ada.w.example', feed: 'https://ada.w.example/feed.xml' });
  assert.deepEqual(Pages.indexView('ada', false, 'https://w.example', 'https://ada.w.example'), { show: true, on: false, address: '', feed: '' });
  return Pages.load(fakeApi({ 'GET /api/pages': { status: 200, json: { handle: 'ada', index: true, typeface: 'serif', pages: [], site: 'https://ada.w.example' } } })).then(function (loaded) {
    assert.equal(loaded.site, 'https://ada.w.example');
    return Pages.claim(fakeApi({ 'PUT /api/pages/handle': { status: 200, json: { handle: 'ada', site: 'https://ada.w.example' } } }), 'ada');
  }).then(function (claimed) {
    assert.deepEqual(claimed, { ok: true, handle: 'ada', site: 'https://ada.w.example' });
  });
});

// Stream #259, slice H3 (docs/adr/0054): HE-01, HE-02 and HE-04, the page's side.
function walking(text) {
  var doc = Core.parseWorkingMarkdown('# On walking\n\n' + (text || 'Steps and more.'));
  doc.id = 'doc_w';
  doc.title = 'On walking';
  return doc;
}

function articleOf(doc) {
  return Notes.article(doc, Core, Publish.renderHtmlRuns, { keepImageRefs: true });
}

test('HE-01: a publish leaves a mark of what was sent in the draft\'s meta: never the words, and kept through Source', function () {
  var doc = walking();
  delete doc.meta;
  assert.equal(Pages.sent(doc, articleOf(doc)), doc);
  assert.match(doc.meta.pageMark, /^[0-9a-f]{2,16}$/);
  assert.deepEqual(Pages.metaFields(doc.meta), { pageMark: doc.meta.pageMark });
  assert.deepEqual(Pages.metaFields({ pageMark: 7 }), {});
  assert.deepEqual(Pages.metaFields(undefined), {});
  assert.equal(Pages.sent(null, { html: '' }), null);
});

test('HE-01: a draft is behind its page when what it would send differs from what was sent: its words or its title', function () {
  var doc = walking();
  Pages.sent(doc, articleOf(doc));
  assert.equal(Pages.behind(doc, articleOf(doc)), false, 'as published');
  var edited = walking('Steps, and more besides.');
  edited.meta.pageMark = doc.meta.pageMark;
  assert.equal(Pages.behind(edited, articleOf(edited)), true);
  doc.title = 'On walking far';
  assert.equal(Pages.behind(doc, articleOf(doc)), true, 'the title is sent too');
  var unmarked = walking();
  assert.equal(Pages.behind(unmarked, articleOf(unmarked)), false, 'published before the mark was kept, or from a device without it: nothing is claimed');
  assert.equal(Pages.behind(null, { html: '' }), false);
});

test('HE-01: the tab says when a published page is behind its draft, and only then', function () {
  var page = { draftId: 'd1', slug: 'on-walking', path: '/@ada/on-walking', state: 'published', updatedAt: new Date(2026, 11, 23, 12).getTime() };
  assert.equal(Pages.view(page, 'https://w.example', true).line, 'Published 23 December 2026. The draft has changed since: Publish again to update the page.');
  assert.equal(Pages.view(page, 'https://w.example', true).behind, true);
  assert.equal(Pages.view(page, 'https://w.example', false).line, 'Published 23 December 2026. It changes only when you publish again.');
  assert.equal(Pages.view(page, 'https://w.example').behind, false);
  var gone = Object.assign({}, page, { state: 'gone' });
  assert.match(Pages.view(gone, 'https://w.example', true).line, /^Unpublished/);
  assert.equal(Pages.view(gone, 'https://w.example', true).behind, false);
  assert.match(Pages.view(null, 'https://w.example', true).line, /^Not published/);
});

test('HE-02: load gives the name on my pages; setName keeps it, or says why not; too long a name is not sent', async function () {
  var loaded = await Pages.load(fakeApi({ 'GET /api/pages': { status: 200, json: { handle: 'hazel', name: 'Hazel Marsh', index: false, typeface: 'serif', pages: [] } } }));
  assert.equal(loaded.name, 'Hazel Marsh');
  var older = await Pages.load(fakeApi({ 'GET /api/pages': { status: 200, json: { handle: 'hazel', index: false, typeface: 'serif', pages: [] } } }));
  assert.equal(older.name, '', 'a server from before names');
  var api = fakeApi({ 'PUT /api/pages/name': { status: 200, json: { name: 'Hazel Marsh' } } });
  assert.deepEqual(await Pages.setName(api, '  Hazel   Marsh '), { ok: true, name: 'Hazel Marsh' });
  assert.deepEqual(api.calls[0].body, { name: 'Hazel Marsh' }, 'tidied as the server keeps it');
  var unsent = fakeApi({});
  var long = await Pages.setName(unsent, 'x'.repeat(61));
  assert.equal(long.ok, false);
  assert.match(long.message, /60/);
  assert.equal(unsent.calls.length, 0);
  var none = await Pages.setName(fakeApi({ 'PUT /api/pages/name': { status: 409, json: { error: 'no_handle' } } }), 'Hazel');
  assert.match(none.message, /@name first/);
  var bad = await Pages.setName(fakeApi({ 'PUT /api/pages/name': { status: 400, json: { error: 'bad_name' } } }), 'Ha\u0000zel');
  assert.match(bad.message, /one line/);
  assert.equal(Pages.nameSetLine('Hazel Marsh', 'hazel'), 'Your pages now carry the name Hazel Marsh.');
  assert.equal(Pages.nameSetLine('', 'hazel'), 'Your pages now carry your @name, @hazel.');
});

// Stream #259, slice Q5 (OQ-14 B; docs/adr/0054 as amended): the preview is made from the shell the build carries; nothing is asked.
var KEPT = { handle: 'hazel', name: 'Hazel Marsh', index: true, typeface: 'serif', pages: [], oldSlugs: [] };

test('OQ-14: the preview is the server\'s own page around the draft\'s article, made here: no client, no request', function () {
  var at = Date.UTC(2026, 11, 23);
  var doc = withImages();
  var article = Notes.article(doc, Core, Publish.renderHtmlRuns);
  assert.equal(Pages.frame, undefined, 'nothing here asks the server for a frame');
  var made = Pages.previewDoc(pageShell, KEPT, { page: null, origin: 'https://w.example', now: at, css: APP_CSS }, article);
  var frame = pageHtml.frame({ handle: 'hazel', name: 'Hazel Marsh', index: true, typeface: 'serif', publishedAt: at, updatedAt: at });
  assert.equal(made.html, frame.before + article.html + frame.after, 'byte for byte what the server would put around it');
  assert.equal(made.faceShown, true);
  assert.match(made.html, /<img src="data:image\/png;base64,/, 'images from the draft, not from the server');
  assert.match(made.html, /<a href="\/@hazel">Hazel Marsh<\/a> · 23 December 2026/);
  assert.ok(made.html.indexOf(pageHtml.STYLE) !== -1, 'in the pages\' own stylesheet');
});

test('OQ-14: the preview is headed as the page is: its first date, the writer\'s subdomain, the date alone before an @name', function () {
  var first = Date.UTC(2026, 10, 2);
  var now = Date.UTC(2026, 11, 25);
  var o = { page: { draftId: 'd1', publishedAt: first }, origin: 'https://w.example', now: now, css: '' };
  var again = Pages.previewDoc(pageShell, KEPT, o, { html: '' }).html;
  assert.match(again, /Hazel Marsh<\/a> · 2 November 2026, updated 25 December 2026/);
  var site = Pages.previewDoc(pageShell, Object.assign({ site: 'https://hazel.pages.example' }, KEPT), o, { html: '' }).html;
  assert.match(site, /<a href="\/">Hazel Marsh<\/a>/, 'home is the root of their own site');
  var under = Pages.previewDoc(pageShell, Object.assign({ site: 'https://w.example/@hazel' }, KEPT), o, { html: '' }).html;
  assert.match(under, /<a href="\/@hazel">Hazel Marsh<\/a>/, 'an @name that can\'t be a subdomain stays under /@name');
  var fresh = Pages.previewDoc(pageShell, { handle: null, name: '', index: false, typeface: 'serif', pages: [], oldSlugs: [] }, Object.assign({}, o, { page: null }), { html: '' }).html;
  assert.match(fresh, /<header class="wo-page-head"><span>25 December 2026<\/span>/);
});

test('OQ-14: a chosen typeface is shown from the app\'s own files, so the frame asks the server for none', function () {
  var o = { page: null, origin: 'https://w.example', now: 1, css: APP_CSS };
  pageShell.ids().forEach(function (face) {
    var made = Pages.previewDoc(pageShell, Object.assign({}, KEPT, { typeface: face }), o, { html: '<p>x</p>' });
    assert.equal(made.faceShown, true, face);
    assert.doesNotMatch(made.html, /\/@\/fonts\//, face + ': no file is asked of the server');
    assert.doesNotMatch(made.html, /url\((?!data:font\/woff2;base64,)/, face + ': every file is in the document');
    var rules = pageShell.css(face).split('@font-face').length - 1;
    assert.equal(made.html.split('@font-face').length - 1, rules, face + ': each of the face\'s rules, none added');
  });
  var plex = Pages.previewDoc(pageShell, Object.assign({}, KEPT, { typeface: 'ibm-plex-mono' }), o, { html: '' }).html;
  var served = pageShell.embedded(APP_CSS)['ibm-plex-mono-400.woff2'];
  assert.ok(served.length > 1000 && plex.indexOf('url(data:font/woff2;base64,' + served + ') format("woff2")') !== -1, 'the very bytes the server serves');
  var held = pageShell.embedded(APP_CSS);
  var asServed = Object.keys(held).reduce(function (html, name) { return html.replace('data:font/woff2;base64,' + held[name], '/@/fonts/' + name); }, plex);
  var frame = pageHtml.frame({ handle: 'hazel', name: 'Hazel Marsh', index: true, typeface: 'ibm-plex-mono', publishedAt: 1, updatedAt: 1 });
  assert.equal(asServed, frame.before + frame.after, 'and nothing else differs from the server\'s page');
});

test('OQ-14: a face the app doesn\'t hold is left out, never fetched, and the preview says it can\'t show it', function () {
  var kept = Object.assign({}, KEPT, { typeface: 'alegreya-sans', name: '@font-face{src:url(/@/fonts/alegreya-sans-400.woff2)}' });
  var made = Pages.previewDoc(pageShell, kept, { page: null, origin: 'https://w.example', now: 1, css: 'body{}' }, { html: '<p>x</p>' });
  assert.equal(made.faceShown, false);
  assert.doesNotMatch(/<style>[\s\S]*<\/style>/.exec(made.html)[0], /@font-face|\/@\/fonts\//, 'no rule that would ask for a file');
  assert.match(made.html, /body\{font-family:"Alegreya Sans","Gill Sans"/, 'the text falls to the next face in the page\'s own list');
  assert.match(made.html, /<a href="\/@hazel">@font-face\{src:url\(\/@\/fonts\/alegreya-sans-400\.woff2\)\}<\/a>/, 'only the stylesheet is touched: a name that looks like a rule is left as it is');
});

// OQ-13 B (docs/adr/0061 as amended): a first publish at one of the writer's own old addresses, after asking.
test('OQ-13: an address that was another page\'s of yours is asked about; saying yes is one field in what is sent', function () {
  var kept = { handle: 'hazel', pages: [{ draftId: 'd1', slug: 'damp-walls' }], oldSlugs: ['on-damp', 'old-one'] };
  var doc = { id: 'd2', title: 'On damp' };
  var o = { origin: 'https://w.example' };
  var suggested = Pages.newAddress(kept, doc, o);
  assert.deepEqual([suggested.slug, suggested.old], ['on-damp-2', ''], 'the address offered is never an old one: taking one is the writer\'s choice');
  var asked = Pages.newAddress(kept, doc, Object.assign({ chosen: ' On-Damp ' }, o));
  assert.equal(asked.old, 'This address used to point at another page of yours. Use it here? Readers who follow the old link will then get this page; the other page keeps the address it has now.');
  assert.equal(asked.problem, '');
  assert.equal(Pages.newAddress(kept, doc, Object.assign({ chosen: 'new-one' }, o)).old, '');
  assert.equal(Pages.newAddress({ handle: 'hazel', pages: [] }, doc, Object.assign({ chosen: 'on-damp' }, o)).old, '', 'a server that lists none');
  var article = { html: '<p>x</p>' };
  assert.equal(Pages.body(doc, article, 'S1', { slug: 'on-damp', takeOld: true }).takeOldSlug, true);
  assert.equal('takeOldSlug' in Pages.body(doc, article, 'S1', { slug: 'on-damp', takeOld: false }), false, 'sent only when the writer has said so');
  assert.equal('takeOldSlug' in Pages.body(doc, article, 'S1'), false);
});

// Found in H3 (stream #259) behind a journey that failed under load: a page published before its draft's first sync.
test('a draft\'s page is found under the id it was published with: the server\'s once synced, else this device\'s if its page is kept there', function () {
  var local = [{ draftId: 'doc_local', slug: 'a' }];
  assert.equal(Pages.idFor(local, 'srv_1', 'doc_local'), 'doc_local', 'published before the first sync: the page keeps the id it has');
  assert.equal(Pages.idFor([{ draftId: 'srv_1' }, { draftId: 'doc_local' }], 'srv_1', 'doc_local'), 'srv_1', 'the server\'s id wins where both have a page');
  assert.equal(Pages.idFor([], 'srv_1', 'doc_local'), 'srv_1', 'no page yet: published under the server\'s id, the same on every device');
  assert.equal(Pages.idFor(undefined, 'doc_local', 'doc_local'), 'doc_local', 'not yet synced');
});

// Stream #259, slice H5 (docs/adr/0061): where Publish opens, and the address shown before the first publish.

test('HO-12: Publish opens on the drafti.ng page tab for a draft that has a page, or a writer with an @name and no blog', function () {
  var page = { draftId: 'd', slug: 's', state: 'gone' };
  assert.equal(Pages.startsOnPage({ available: true, page: page, marked: false, handle: 'hazel', blog: true }), true, 'this draft has a page, taken down or not');
  assert.equal(Pages.startsOnPage({ available: true, page: null, marked: true, handle: null, blog: true }), true, 'before the list has come: the draft keeps a mark of its publish');
  assert.equal(Pages.startsOnPage({ available: true, page: null, marked: false, handle: 'hazel', blog: false }), true, 'an @name and no blog');
  assert.equal(Pages.startsOnPage({ available: true, page: null, marked: false, handle: 'hazel', blog: true }), false, 'a blog is connected: as before');
  assert.equal(Pages.startsOnPage({ available: true, page: null, marked: false, handle: null, blog: false }), false, 'no @name yet: as before');
  assert.equal(Pages.startsOnPage({ available: false, page: page, marked: true, handle: 'hazel', blog: false }), false, 'never where the tab doesn\'t show');
});

test('HO-12: the button says where Publish can send a draft', function () {
  assert.equal(Pages.publishTitle(true), 'Publish to your blog, LinkedIn or a drafti.ng page');
  assert.equal(Pages.publishTitle(false), 'Publish to your blog or LinkedIn');
  assert.equal(Pages.publishTitle(true, 'Publish to your blog or LinkedIn (Ctrl+Shift+B)'), 'Publish to your blog, LinkedIn or a drafti.ng page (Ctrl+Shift+B)', 'its shortcut stays at the end');
  assert.equal(Pages.publishTitle(false, 'Publish to your blog, LinkedIn or a drafti.ng page (⇧⌘B)'), 'Publish to your blog or LinkedIn (⇧⌘B)', 'signed out again');
});

test('HO-13: load gives the writer\'s old addresses, [] from a server that sends none', async function () {
  var json = { handle: 'ada', index: false, pages: [], oldSlugs: ['was-here', 7] };
  assert.deepEqual((await Pages.load(fakeApi({ 'GET /api/pages': { status: 200, json: json } }))).oldSlugs, ['was-here']);
  delete json.oldSlugs;
  assert.deepEqual((await Pages.load(fakeApi({ 'GET /api/pages': { status: 200, json: json } }))).oldSlugs, []);
});

test('HO-13: the address suggested for a new page is the title\'s, or the first numbered one no page has or had', function () {
  var pages = [{ draftId: 'a', slug: 'on-walking' }, { draftId: 'b', slug: 'on-walking-3' }];
  assert.equal(Pages.freeSlug('on-running', pages, []), 'on-running');
  assert.equal(Pages.freeSlug('on-walking', pages, []), 'on-walking-2');
  assert.equal(Pages.freeSlug('on-walking', pages, ['on-walking-2']), 'on-walking-4', 'an old address still leads to its page');
  assert.equal(Pages.freeSlug('a'.repeat(80), [{ slug: 'a'.repeat(80) }], []), 'a'.repeat(74) + '-2', 'within the length');
  assert.equal(Pages.freeSlug('x', null, null), 'x');
});

test('HO-13: before the first publish the tab says where the page will be, its last part the writer\'s to change', function () {
  var kept = { handle: 'hazel', pages: [{ draftId: 'other', slug: 'damp-walls' }], oldSlugs: [] };
  var doc = { id: 'd1', title: 'What a damp wall is telling you' };
  var shown = Pages.newAddress(kept, doc, { origin: 'https://w.example', typed: '', chosen: null });
  assert.deepEqual(shown, { prefix: 'https://w.example/@hazel/', slug: 'what-a-damp-wall-is-telling-you', problem: '', old: '',
    note: 'The last part is yours to change before you publish. Afterwards it can still be changed: the old address then sends readers to the new one.' });
  assert.equal(Pages.newAddress(kept, { id: 'd2', title: 'Damp walls' }, { origin: 'https://w.example' }).slug, 'damp-walls-2', 'one no page of theirs has');

  var site = Pages.newAddress(Object.assign({ site: 'https://hazel.pages.example' }, kept), doc, { origin: 'https://w.example' });
  assert.equal(site.prefix, 'https://hazel.pages.example/', 'on their subdomain, where the server gives one');

  var fresh = { handle: null, pages: [], oldSlugs: [] };
  assert.equal(Pages.newAddress(fresh, doc, { origin: 'https://w.example', typed: ' @Hazel ' }).prefix, 'https://w.example/@hazel/', 'the @name as it is being typed');
  assert.equal(Pages.newAddress(fresh, doc, { origin: 'https://w.example', typed: '' }).prefix, 'https://w.example/@yourname/');

  var untitled = Pages.newAddress(kept, { id: 'd3', title: '  ' }, { origin: 'https://w.example' });
  assert.equal(untitled.slug, 'untitled');
  assert.match(untitled.note, /^This draft has no title yet, so its page would be headed “Untitled”\. Give the draft a title, or choose the address here\./);

  var chosen = Pages.newAddress(kept, doc, { origin: 'https://w.example', chosen: 'Damp Walls!' });
  assert.equal(chosen.slug, 'Damp Walls!', 'what the writer typed stays as typed');
  assert.match(chosen.problem, /^An address is up to 80 letters/);
  assert.equal(Pages.newAddress(kept, doc, { origin: 'https://w.example', chosen: 'damp' }).problem, '');
});

test('HO-13: a publish sends the address the writer chose, as the server keeps one; the title\'s when none was', function () {
  var article = { html: '<p>x</p>' };
  assert.equal(Pages.body({ id: 'd', title: 'On walking' }, article, 'S1', { slug: '  My-Walk ' }).slug, 'my-walk');
  assert.equal(Pages.body({ id: 'd', title: 'On walking' }, article, 'S1', {}).slug, 'on-walking');
  assert.equal(Pages.body({ id: 'd', title: 'On walking' }, article, 'S1').slug, 'on-walking');
});

test('HO-13: an address that can\'t be one is not sent; what the server refuses is said of the address', async function () {
  var api = fakeApi({});
  var bad = await Pages.publish(api, { draftId: 'd', slug: 'not a slug' });
  assert.deepEqual(bad, { ok: false, signedOut: false, about: 'address', message: 'An address is up to 80 letters (a to z) and digits, with single hyphens between words.' });
  assert.equal(api.calls.length, 0);
  var taken = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 409, json: { error: 'slug_taken' } } }), { slug: 'ok' });
  assert.equal(taken.about, 'address');
  assert.equal(taken.message, 'One of your pages has that address, or had it before. Try another.');
  var refused = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 400, json: { error: 'bad_slug' } } }), { slug: 'ok' });
  assert.equal(refused.about, 'address');
  assert.match(refused.message, /^An address is up to 80/);
  var other = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 413, json: { error: 'too_large' } } }), { slug: 'ok' });
  assert.equal(other.about, undefined, 'anything else is said where the tab says its results');
  var change = await Pages.change(fakeApi({ 'PUT /api/pages/page': { status: 409, json: { error: 'slug_taken' } } }), 'd', { slug: 'ok', hideFromSearch: false });
  assert.equal(change.message, 'Another of your pages has that address. Try another.', 'a change may take an old address, so only a page in the way is named');
});

// Stream #259, slice Q6 (docs/adr/0077): a drawing goes as its PNG and, beside it, as the SVG the page shows.
var SVG_A = 'data:image/svg+xml;base64,PHN2Zy8+';
var SVG_B = 'data:image/svg+xml;base64,PHN2ZyAvPg==';

test('Q6: a publish sends each shown drawing\'s SVG beside its PNG, and nothing new for a draft without one', function () {
  var doc = withImages();
  var article = Notes.article(doc, Core, Publish.renderHtmlRuns, { keepImageRefs: true });
  var id = Object.keys(Pages.body(doc, article).images)[0];
  var pictures = { unshown: { svg: SVG_B } };
  pictures[id] = { svg: SVG_A, dark: SVG_B };
  var body = Pages.body(doc, article, 'S1', { drawings: pictures });
  var want = {};
  want[id] = { svg: SVG_A, dark: SVG_B };
  assert.deepEqual(body.drawings, want, 'only those the article shows');
  assert.equal('drawings' in Pages.body(doc, article, 'S1', { drawings: {} }), false);
  assert.equal('drawings' in Pages.body(doc, article, 'S1', { drawings: { unshown: { svg: SVG_A } } }), false);
  assert.equal('drawings' in Pages.body(doc, article, 'S1'), false);
});

test('Q6: the preview shows a drawing as its page will: the shell\'s own picture, the SVG and the PNG from the draft', function () {
  var doc = withImages();
  var article = Notes.article(doc, Core, Publish.renderHtmlRuns);
  var id = Object.keys(doc.meta.images)[0];
  var png = doc.meta.images[id].dataUri;
  var tag = /<img src="[^"]*"[^>]*>/.exec(article.html)[0];
  var o = { page: null, origin: 'https://w.example', now: 1, css: 'body{}', images: doc.meta.images, pictures: {} };
  o.pictures[id] = { svg: SVG_A };
  o.pictures.gone = { svg: SVG_B };
  var made = Pages.previewDoc(pageShell, KEPT, o, article).html;
  assert.ok(made.includes(pageShell.drawing(tag, SVG_A)), 'what the server would write, at the draft\'s own data');
  assert.ok(tag.includes(png));
  o.pictures[id] = { svg: SVG_A, dark: SVG_B };
  assert.ok(Pages.previewDoc(pageShell, KEPT, o, article).html.includes(pageShell.drawing(tag, SVG_A, SVG_B)));
  assert.ok(made.includes('.wo-drawing img{filter:var(--draw)}'), 'and the page\'s own rule turns it for a dark page');
  delete o.pictures;
  assert.equal(Pages.previewDoc(pageShell, KEPT, o, article).html.indexOf('<picture'), -1);
});

// Stream #259, slice K3: the Publish tab's small extras (fq-42) and a drawing sent as the plain PNG (docs/adr/0077).

test('K3 (fq-42): with writers\' subdomains on, the address before an @name is claimed is the subdomain, not one that redirects', async function () {
  var siteFor = { before: 'https://', after: '.pages.example' };
  var loaded = await Pages.load(fakeApi({ 'GET /api/pages': { status: 200, json: { handle: null, index: false, typeface: 'serif', pages: [], site: null, siteFor: siteFor } } }));
  assert.deepEqual(loaded.siteFor, siteFor);
  var o = { origin: 'https://w.example', typed: ' @Hazel ' };
  assert.equal(Pages.newAddress(loaded, { title: 'Damp' }, o).prefix, 'https://hazel.pages.example/');
  assert.equal(Pages.newAddress(loaded, { title: 'Damp' }, { origin: 'https://w.example', typed: '' }).prefix, 'https://yourname.pages.example/');
  var claimed = Object.assign({}, loaded, { handle: 'hazel', site: 'https://hazel.pages.example' });
  assert.equal(Pages.newAddress(claimed, { title: 'Damp' }, o).prefix, 'https://hazel.pages.example/', 'and it is the one the claim gives');
  var odd = await Pages.load(fakeApi({ 'GET /api/pages': { status: 200, json: { handle: null, pages: [], siteFor: { before: 7 } } } }));
  assert.equal('siteFor' in odd, false, 'anything else is left out');
});

test('K3 (fq-42): the preview\'s address: where the page is, else where it will be, else nothing while that can\'t be one', function () {
  var page = { state: 'published', path: '/@hazel/damp' };
  assert.equal(Pages.previewAddress(page, 'https://w.example', null), 'Published at https://w.example/@hazel/damp');
  assert.equal(Pages.previewAddress(Object.assign({}, page, { state: 'gone', address: 'https://hazel.pages.example/damp' }), 'https://w.example', null), 'Will be published at https://hazel.pages.example/damp');
  var shown = { prefix: 'https://w.example/@hazel/', slug: ' Damp-Walls ', problem: '' };
  assert.equal(Pages.previewAddress(null, 'https://w.example', shown), 'Will be published at https://w.example/@hazel/damp-walls');
  assert.equal(Pages.previewAddress(null, 'https://w.example', Object.assign({}, shown, { problem: 'no' })), '');
});

test('K3: after a publish the tab says what happened, and how many drawings went as the plain picture', async function () {
  var api = fakeApi({ 'POST /api/pages': { status: 201, json: { page: { slug: 'a' }, plainDrawings: 2 } } });
  assert.equal((await Pages.publish(api, { slug: 'a' })).plainDrawings, 2);
  assert.equal((await Pages.publish(fakeApi({ 'POST /api/pages': { status: 200, json: { page: {} } } }), { slug: 'a' })).plainDrawings, undefined, 'a server that says nothing of it');
  assert.equal(Pages.publishedLine(true), 'Published. Anyone with the address can read it.');
  assert.equal(Pages.publishedLine(false, 0), 'Published again, at the same address.');
  assert.equal(Pages.publishedLine(true, 1), 'Published. Anyone with the address can read it. One drawing went as a plain picture, so it won’t follow a reader’s dark mode.');
  assert.equal(Pages.publishedLine(false, 2), 'Published again, at the same address. 2 drawings went as plain pictures, so they won’t follow a reader’s dark mode.');
});
