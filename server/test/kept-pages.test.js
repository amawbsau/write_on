'use strict';

// What is left of published pages (docs/CUT.md): the rows a writer made before the cut stay, Export everything
// holds them, and deleting the account deletes them.
var test = require('node:test');
var assert = require('node:assert/strict');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var h = require('./helpers/server.js');
var kept = require('./helpers/kept-pages.js');
var db = require('../lib/db.js');
var createKeptPages = require('../lib/kept-pages.js').createKeptPages;

function memory() {
  var store = db.openDatabase(':memory:');
  ['u1', 'u2'].forEach(function (id) {
    store.prepare('INSERT INTO users (id, name, admin, created_at) VALUES (?, ?, 0, 1)').run(id, id);
  });
  return store;
}

test('a writer who never published exports no @name and no pages', function () {
  var out = createKeptPages({ db: memory() }).exported('u1');
  assert.deepEqual(Object.assign({}, out, { pages: Array.from(out.pages) }), { handle: null, name: '', oldHandles: [], index: false, typeface: 'serif', pages: [] });
});

test('the export holds the @name, old @names, settings and pages: a published one with its HTML and images, a gone one with neither', function () {
  var store = memory();
  kept.seed(store, 'u1', 'bo');
  kept.seed(store, 'u2', 'ada');
  var out = createKeptPages({ db: store }).exported('u1');
  var pages = Array.from(out.pages);
  assert.deepEqual([out.handle, out.name, out.oldHandles, out.index, out.typeface], ['bo', 'Bo Byline', ['bo-was'], true, 'alegreya-sans']);
  assert.deepEqual(pages, [
    { draftId: 'd-1', slug: 'cats', path: '/@bo/cats', title: 'Cats', state: 'published', hideFromSearch: false, publishedAt: 10, updatedAt: 20, handle: 'bo',
      oldSlugs: ['kittens'], html: '<p>A cat <img src="/@/images/' + kept.HASH + '.png" alt="A cat"></p>',
      images: [{ path: '/@/images/' + kept.HASH + '.png', type: 'image/png', data: 'data:image/png;base64,' + kept.PNG.toString('base64') }] },
    { draftId: 'd-2', slug: 'dogs', path: '/@bo/dogs', title: '', state: 'gone', hideFromSearch: true, publishedAt: 5, updatedAt: 15, handle: 'bo',
      oldSlugs: [], html: null, images: [] }
  ]);
});

test('each kind of image is exported under its own extension, a drawing\'s SVG among them', function () {
  var store = memory();
  kept.seed(store, 'u1', 'bo');
  var add = store.prepare('INSERT INTO page_images (user_id, draft_id, hash, type, data) VALUES (?, ?, ?, ?, ?)');
  [['b', 'image/jpeg'], ['c', 'image/gif'], ['d', 'image/webp'], ['e', 'image/svg+xml']].forEach(function (i) { add.run('u1', 'd-1', i[0], i[1], Buffer.from('x')); });
  var paths = Array.from(createKeptPages({ db: store }).exported('u1').pages)[0].images.map(function (i) { return i.path.split('.').pop(); });
  assert.deepEqual(paths.sort(), ['gif', 'jpg', 'png', 'svg', 'webp']);
});

test('over HTTP, Export everything holds the writer\'s pages alone, and deleting the account deletes their rows', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var store = db.openDatabase(s.dbFile);
    var id = function (name) { return store.prepare('SELECT id FROM users WHERE name = ?').get(name).id; };
    kept.seed(store, id('Writer'), 'bo');
    kept.seed(store, id('Owner'), 'ada');
    store.close();
    var out = (await h.call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo })).json.pages;
    assert.equal(out.handle, 'bo');
    assert.deepEqual(out.pages.map(function (p) { return p.path; }), ['/@bo/cats', '/@bo/dogs']);
    assert.equal(out.pages[0].images[0].data, 'data:image/png;base64,' + kept.PNG.toString('base64'));
    assert.equal((await h.call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: people.bo })).status, 200);
    var after = db.openDatabase(s.dbFile);
    var rows = kept.rows(after);
    after.close();
    ['handles', 'pages', 'page_images', 'slug_redirects', 'handle_redirects'].forEach(function (table) {
      assert.equal(rows[table].length, table === 'pages' ? 2 : 1, table + ' holds only the other writer\'s rows');
    });
    assert.deepEqual(rows.reserved_handles.map(function (r) { return r.handle; }), ['bo', 'bo-was']);
  } finally { await s.running.close(); }
});

test('a database holding pages from before the typeface and name columns upgrades with every row kept', function () {
  var file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-kept-')), 'write_on.sqlite');
  var old = new DatabaseSync(file);
  // As far as published pages with images, old addresses and old @names (ADR 0024): nothing after.
  db.MIGRATIONS.slice(0, 9).forEach(function (statements) { statements.forEach(function (sql) { old.exec(sql); }); });
  old.exec('PRAGMA user_version = 9');
  old.exec("INSERT INTO users (id, name, admin, created_at) VALUES ('u1', 'Bo', 0, 1)");
  old.exec("INSERT INTO handles (user_id, handle, created_at) VALUES ('u1', 'bo', 1)");
  old.exec("INSERT INTO pages (user_id, handle, slug, draft_id, title, html, hide_from_search, published_at, updated_at, state) VALUES ('u1', 'bo', 'cats', 'd-1', 'Cats', '<p>A cat</p>', 0, 10, 20, 'published')");
  old.exec("INSERT INTO page_images (user_id, draft_id, hash, type, data) VALUES ('u1', 'd-1', 'a', 'image/png', x'89')");
  old.exec("INSERT INTO slug_redirects (user_id, slug, draft_id, created_at) VALUES ('u1', 'kittens', 'd-1', 3)");
  old.exec("INSERT INTO handle_redirects (handle, user_id, created_at) VALUES ('bo-was', 'u1', 2)");
  old.close();
  var store = db.openDatabase(file);
  var rows = kept.rows(store);
  var out = createKeptPages({ db: store }).exported('u1');
  var page = Array.from(out.pages)[0];
  store.close();
  assert.deepEqual(kept.TABLES.map(function (t) { return rows[t].length; }), [1, 1, 1, 1, 1, 0]);
  assert.deepEqual([page.html, page.oldSlugs, page.images.length, out.typeface, out.index], ['<p>A cat</p>', ['kittens'], 1, 'serif', false]);
});
