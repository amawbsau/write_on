'use strict';

// Publishing a draft as a Write_On page, the page's side (issue #158, PP1; docs/adr/0023): when the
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
  assert.deepEqual(Object.keys(body).sort(), ['draftId', 'html', 'slug', 'title']);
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
  var api = fakeApi({ 'GET /api/pages': { status: 200, json: { handle: 'ada', pages: [{ draftId: 'd1' }] } } });
  assert.deepEqual(await Pages.load(api), { ok: true, handle: 'ada', pages: [{ draftId: 'd1' }] });
  var none = await Pages.load(fakeApi({}));
  assert.equal(none.ok, false);
  assert.match(none.message, /reach Write_On/);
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
  var badForm = fakeApi({});
  var bad = await Pages.claim(badForm, 'a');
  assert.match(bad.message, /2 to 30/);
  assert.equal(badForm.calls.length, 0, 'not sent');
});

test('publish and unpublish: the page, or why not', async function () {
  var page = { draftId: 'd1', path: '/@ada/t', state: 'published', publishedAt: 1, updatedAt: 1 };
  var api = fakeApi({ 'POST /api/pages': { status: 201, json: { page: page } }, 'DELETE /api/pages/page': { status: 200, json: { page: Object.assign({}, page, { state: 'gone' }) } } });
  assert.deepEqual(await Pages.publish(api, { draftId: 'd1' }), { ok: true, page: page, created: true });
  var gone = await Pages.unpublish(api, 'doc 1/2');
  assert.equal(gone.page.state, 'gone');
  assert.equal(api.calls[1].route, '/api/pages/page?draftId=doc%201%2F2');
  var again = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 200, json: { page: page } } }), {});
  assert.equal(again.created, false);
  var codes = { too_large: /too long/, too_many_requests: /minute/, no_handle: /@name/, bad_page: /couldn’t be published/, not_found: /isn’t published/, server_error: /couldn’t/ };
  for (var code in codes) {
    var res = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 400, json: { error: code } } }), {});
    assert.equal(res.ok, false);
    assert.match(res.message, codes[code], code);
  }
  var odd = await Pages.publish(fakeApi({ 'POST /api/pages': { status: 200, json: {} } }), {});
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
