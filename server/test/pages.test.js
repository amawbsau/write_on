'use strict';

// The pages store's edges (issue #158, PP1; docs/adr/0023); pages-routes.test.js covers it over HTTP.
var test = require('node:test');
var assert = require('node:assert/strict');
var openDatabase = require('../lib/db.js').openDatabase;
var pagesLib = require('../lib/pages.js');

function store() {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'u1', name: 'Ada', admin: false, now: 1 });
  var t = 1000;
  return { db: db, pages: pagesLib.createPages({ db: db, clock: function () { t += 1; return t; } }) };
}

test('an @name is trimmed, loses its @ and its capitals; anything but text is refused', function () {
  assert.equal(pagesLib.handleOf('  @Ada-Writes '), 'ada-writes');
  [null, undefined, 7, {}, ['ada']].forEach(function (v) {
    assert.throws(function () { pagesLib.handleOf(v); }, { status: 400, code: 'bad_handle' });
  });
  pagesLib.RESERVED.forEach(function (name) {
    assert.throws(function () { pagesLib.handleOf(name); }, { code: 'reserved_handle' }, name);
  });
});

test('a long address that is taken stays within its length with its number', function () {
  var s = store();
  s.pages.claim('u1', 'ada');
  var slug = 'a'.repeat(80);
  var first = s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: slug, html: '' }).page;
  var second = s.pages.publish('u1', { draftId: 'd2', title: 'T', slug: slug, html: '' }).page;
  assert.equal(first.slug, slug);
  assert.equal(second.slug, 'a'.repeat(74) + '-2');
  s.db.close();
});

test('the public read: a page, gone, or nothing; what it gives is only what the page shows', function () {
  var s = store();
  s.pages.claim('u1', 'ada');
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p onclick="x">Hi</p>' });
  var found = s.pages.published('ada', 't');
  assert.deepEqual(Object.keys(found).sort(), ['handle', 'html', 'publishedAt', 'title', 'updatedAt']);
  assert.equal(found.html, '<p>Hi</p>', 'kept already rebuilt');
  assert.equal(s.pages.published('ada', 'nope'), null);
  s.pages.unpublish('u1', 'd1');
  assert.deepEqual(s.pages.published('ada', 't'), { gone: true });
  assert.throws(function () { s.pages.unpublish('u1', null); }, { status: 404 });
  s.db.close();
});
