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
  return { db: db, later: function (ms) { t += ms; }, pages: pagesLib.createPages({ db: db, clock: function () { t += 1; return t; } }) };
}

test('an @name is trimmed, loses its @ and its capitals; anything but text is refused', function () {
  assert.equal(pagesLib.handleOf('  @Ada-Writes '), 'ada-writes');
  [null, undefined, 7, {}, ['ada']].forEach(function (v) {
    assert.throws(function () { pagesLib.handleOf(v); }, { status: 400, code: 'bad_handle' });
  });
  pagesLib.RESERVED.forEach(function (name) {
    assert.throws(function () { pagesLib.handleOf(name); }, { code: 'reserved_handle' }, name);
  });
  // The app's own name, as an @name can spell it, is nobody's to claim (stream #416).
  ['drafti', 'drafting', 'write-on', 'writeon'].forEach(function (name) {
    assert.throws(function () { pagesLib.handleOf(name); }, { code: 'reserved_handle' }, name);
  });
});

test('HO-13: a first publish takes the address asked for, at its full length, or is refused: never another', function () {
  var s = store();
  s.pages.claim('u1', 'ada');
  var slug = 'a'.repeat(80);
  assert.equal(s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: slug, html: '' }).page.slug, slug);
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd2', title: 'T', slug: slug, html: '' }); }, { status: 409, code: 'slug_taken' });
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd2', title: 'T', slug: 'a'.repeat(81), html: '' }); }, { status: 400, code: 'bad_slug' });
  assert.equal(s.pages.list('u1').length, 1);
  assert.equal(s.pages.publish('u1', { draftId: 'd1', title: 'T2', slug: 'ignored-once-published', html: '' }).page.slug, slug, 'published again, a page stays where it is');
  assert.deepEqual(s.pages.oldSlugs('u1'), []);
  s.pages.change('u1', 'd1', { slug: 'b', hideFromSearch: false });
  s.pages.change('u1', 'd1', { slug: 'c', hideFromSearch: false });
  assert.deepEqual(s.pages.oldSlugs('u1'), [slug, 'b'].sort());
  s.db.close();
});

test('HO-14: the writer a reader may be sent on to: only one whose index is on, by their @name or an old one', function () {
  var s = store();
  assert.equal(s.pages.listed('ada'), null);
  s.pages.claim('u1', 'ada');
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p>Hi</p>' });
  s.pages.unpublish('u1', 'd1');
  assert.equal(s.pages.listed('ada'), null, 'off: nothing is said of them');
  assert.deepEqual(s.pages.published('ada', 't'), { gone: true, writer: null });
  s.pages.setIndex('u1', true);
  s.pages.setName('u1', 'Ada L');
  s.pages.setTypeface('u1', 'ibm-plex-mono');
  var ada = { handle: 'ada', name: 'Ada L', typeface: 'ibm-plex-mono' };
  assert.deepEqual(s.pages.listed('ada'), ada);
  assert.deepEqual(s.pages.published('ada', 't'), { gone: true, writer: ada });
  s.pages.claim('u1', 'ada-l');
  assert.deepEqual(s.pages.listed('ada'), Object.assign({}, ada, { handle: 'ada-l' }), 'an old @name leads to them as they are now');
  assert.equal(s.pages.listed('nobody'), null);
  s.db.close();
});

test('the public read: a page, gone, or nothing; what it gives is only what the page shows', function () {
  var s = store();
  s.pages.claim('u1', 'ada');
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p onclick="x">Hi</p>' });
  var found = s.pages.published('ada', 't');
  assert.deepEqual(Object.keys(found).sort(), ['handle', 'hideFromSearch', 'html', 'image', 'index', 'name', 'opening', 'publishedAt', 'title', 'typeface', 'updatedAt']);
  assert.equal(found.html, '<p>Hi</p>', 'kept already rebuilt');
  assert.equal(s.pages.published('ada', 'nope'), null);
  s.pages.unpublish('u1', 'd1');
  assert.deepEqual(s.pages.published('ada', 't'), { gone: true, writer: null });
  assert.throws(function () { s.pages.unpublish('u1', null); }, { status: 404 });
  s.db.close();
});

// PP2 (docs/adr/0024): images, changing addresses and the @name, hiding from search engines.
var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
var GIF = 'data:image/gif;base64,' + Buffer.from('GIF89a-a-gif').toString('base64');

function withPeople() {
  var s = store();
  s.db.createUser({ id: 'u2', name: 'Bo', admin: false, now: 1 });
  s.pages.claim('u1', 'ada');
  return s;
}

function count(s, sql) {
  return s.db.prepare(sql).get().n;
}

test('a page\'s images are kept with it, only those it shows, once each, and read back by their path', function () {
  var s = withPeople();
  var page = s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p><img src="wo-img://a" alt="A"><img src="wo-img://b"><img src="wo-img://c"></p>',
    images: { a: PNG, b: PNG, c: GIF, unused: GIF.replace('LWE', 'LWI') } }).page;
  assert.equal(page.path, '/@ada/t');
  var html = s.pages.published('ada', 't').html;
  var paths = html.match(/\/@\/images\/[0-9a-f]{64}\.(png|gif)/g);
  assert.equal(paths.length, 3);
  assert.equal(paths[0], paths[1], 'the same bytes, one address');
  assert.equal(count(s, 'SELECT COUNT(*) AS n FROM page_images'), 2, 'kept once each; the unshown one not at all');
  var png = s.pages.image(paths[0].slice(10, 74), 'png');
  assert.equal(png.type, 'image/png');
  assert.equal(png.data.toString('base64'), PNG.split(',')[1]);
  assert.equal(png.hideFromSearch, false);
  assert.equal(s.pages.image(paths[0].slice(10, 74), 'gif'), null, 'its own kind only');
  assert.equal(s.pages.image('0'.repeat(64), 'png'), null);
  s.db.close();
});

// Q6 (docs/adr/0077): a drawing's SVG is kept beside its PNG, so the page can turn it for a dark page.
var SVG_NS = 'http://www.w3.org/2000/svg';
function svgUri(inside) {
  return 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="' + SVG_NS + '" viewBox="0 0 4 4" width="8" height="8">' + inside + '</svg>').toString('base64');
}

test('Q6: a drawing is kept as its PNG and its SVG, and the page shows the SVG with the PNG inside it', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p><img src="wo-img://d" alt="Figure 1"><img src="wo-img://p"></p>',
    images: { d: PNG, p: GIF }, drawings: { d: { svg: svgUri('<rect width="2" height="2"/>') }, unused: { svg: svgUri('<rect/>') }, p2: { svg: svgUri('<g/>') } } });
  var page = s.pages.published('ada', 't');
  var m = /<picture class="wo-drawing"><source type="image\/svg\+xml" srcset="\/@\/images\/([0-9a-f]{64})\.svg"\/><img src="(\/@\/images\/[0-9a-f]{64}\.png)" alt="Figure 1"\/><\/picture><img src="\/@\/images\/[0-9a-f]{64}\.gif"\/>/.exec(page.html);
  assert.ok(m, page.html);
  assert.equal(page.image, m[2], 'a link preview still gets the PNG (HE-03)');
  assert.equal(count(s, 'SELECT COUNT(*) AS n FROM page_images'), 3, 'the PNG, the GIF and the one SVG shown');
  var kept = s.pages.image(m[1], 'svg');
  assert.equal(kept.type, 'image/svg+xml');
  assert.match(kept.data.toString('utf8'), /^<svg xmlns=.*<rect width="2" height="2"\/><\/svg>$/);
  assert.equal(s.pages.image(m[1], 'png'), null);
  assert.equal(Array.from(s.pages.exported('u1').pages)[0].images.filter(function (i) { return i.type === 'image/svg+xml' && /^data:image\/svg\+xml;base64,/.test(i.data); }).length, 1, 'it goes with the account\'s export');
  s.pages.unpublish('u1', 'd1');
  assert.equal(count(s, 'SELECT COUNT(*) AS n FROM page_images'), 0);
  s.db.close();
});

test('Q6: a drawing that holds a picture has a second SVG, for a dark page', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://d">', images: { d: PNG },
    drawings: { d: { svg: svgUri('<use href="#image-a"/>'), dark: svgUri('<use href="#image-a" filter="invert(100%) hue-rotate(180deg) saturate(1.25)"/>') } } });
  var html = s.pages.published('ada', 't').html;
  var files = html.match(/srcset="\/@\/images\/[0-9a-f]{64}\.svg"/g);
  assert.equal(files.length, 2);
  assert.notEqual(files[0], files[1]);
  assert.match(html, /wo-drawing-light.*wo-drawing-dark/);
  assert.equal(count(s, 'SELECT COUNT(*) AS n FROM page_images'), 3);
  s.db.close();
});

test('security: Q6: a hostile SVG is never kept: its page is published with the PNG alone, as before', function () {
  var s = withPeople();
  ['<script>alert(1)</script>', '<rect onload="alert(1)"/>', '<foreignObject><b xmlns="http://www.w3.org/1999/xhtml">x</b></foreignObject>',
    '<image href="https://example.com/a.png"/>', '<style>@font-face { font-family: X; src: url(https://example.com/x.woff2); }</style>',
    '<use href="https://example.com/a.svg#b"/>', '<text>&x;</text>', '<metadata><!-- payload-type:application/vnd.excalidraw+json --></metadata>'
  ].forEach(function (inside, i) {
    s.pages.publish('u1', { draftId: 'd' + i, title: 'T', slug: 't' + i, html: '<img src="wo-img://d" alt="F">', images: { d: PNG }, drawings: { d: { svg: svgUri(inside) } } });
    assert.match(s.pages.published('ada', 't' + i).html, /^<img src="\/@\/images\/[0-9a-f]{64}\.png" alt="F"\/>$/, inside);
  });
  assert.equal(count(s, "SELECT COUNT(*) AS n FROM page_images WHERE type <> 'image/png'"), 0);
  s.db.close();
});

test('K3: a publish says how many of the drawings it shows went as the plain PNG, their SVG not kept', function () {
  var s = withPeople();
  var bad = { svg: svgUri('<script>1</script>') };
  function plain(html, drawings) {
    return s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: html, images: { a: PNG, b: GIF }, drawings: drawings }).plainDrawings;
  }
  var both = '<img src="wo-img://a"><img src="wo-img://b">';
  assert.equal(plain(both, { a: { svg: svgUri('<g/>') }, b: { svg: svgUri('<g/>') } }), 0);
  assert.equal(plain(both, { a: bad, b: { svg: svgUri('<g/>') } }), 1);
  assert.equal(plain(both, { a: bad, b: bad }), 2);
  assert.equal(plain('<img src="wo-img://a">', { a: bad, b: bad, c: bad }), 1, 'only one the page shows counts');
  assert.equal(plain(both), 0, 'an image that is no drawing is no loss');
  s.db.close();
});

test('security: Q6: drawings count in a page\'s 15 MiB, a drawing without its PNG is not shown, and the field is checked', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://d">', drawings: { d: { svg: svgUri('<g/>') } } });
  assert.equal(s.pages.published('ada', 't').html, '', 'no PNG, no image at all');
  assert.equal(count(s, 'SELECT COUNT(*) AS n FROM page_images'), 0);
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd2', title: 'T', slug: 't2', html: '', drawings: 'x' }); }, { status: 400, code: 'bad_image' });
  var big = Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), Buffer.alloc(5 * 1024 * 1024 - 200, 1)]).toString('base64');
  var images = { a: 'data:image/png;base64,' + big, b: 'data:image/png;base64,' + big.slice(0, -4) + 'AAAA', c: 'data:image/png;base64,' + big.slice(0, -4) + 'BBBB' };
  var text = '<text>' + 'x'.repeat(1024 * 1024) + '</text>';
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd3', title: 'T', slug: 't3', html: '', images: images, drawings: { a: { svg: svgUri(text) } } }); },
    { status: 413, code: 'images_too_large' });
  s.db.close();
});

test('publishing again replaces the images; unpublishing deletes them at once', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://a">', images: { a: PNG } });
  var first = /images\/([0-9a-f]{64})/.exec(s.pages.published('ada', 't').html)[1];
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://a">', images: { a: GIF } });
  assert.equal(s.pages.image(first, 'png'), null, 'the old image went with the old version');
  var second = /images\/([0-9a-f]{64})/.exec(s.pages.published('ada', 't').html)[1];
  assert.ok(s.pages.image(second, 'gif'));
  s.pages.unpublish('u1', 'd1');
  assert.equal(s.pages.image(second, 'gif'), null);
  assert.equal(count(s, 'SELECT COUNT(*) AS n FROM page_images'), 0);
  s.db.close();
});

test('an image two people publish is served while either page is up', function () {
  var s = withPeople();
  s.pages.claim('u2', 'bo');
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://a">', images: { a: PNG } });
  s.pages.publish('u2', { draftId: 'd9', title: 'T', slug: 't', html: '<img src="wo-img://z">', images: { z: PNG } });
  var hash = /images\/([0-9a-f]{64})/.exec(s.pages.published('ada', 't').html)[1];
  s.pages.unpublish('u1', 'd1');
  assert.ok(s.pages.image(hash, 'png'));
  s.pages.unpublish('u2', 'd9');
  assert.equal(s.pages.image(hash, 'png'), null);
  s.db.close();
});

test('a page is indexable by default; hidden, it and its images say so', function () {
  var s = withPeople();
  var page = s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://a">', images: { a: PNG } }).page;
  assert.equal(page.hideFromSearch, false);
  assert.equal(s.pages.published('ada', 't').hideFromSearch, false);
  var hash = /images\/([0-9a-f]{64})/.exec(s.pages.published('ada', 't').html)[1];
  assert.equal(s.pages.change('u1', 'd1', { slug: 't', hideFromSearch: true }).hideFromSearch, true);
  assert.equal(s.pages.published('ada', 't').hideFromSearch, true);
  assert.equal(s.pages.image(hash, 'png').hideFromSearch, true);
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://a">', images: { a: PNG } });
  assert.equal(s.pages.published('ada', 't').hideFromSearch, true, 'publishing again keeps it unless told');
  assert.equal(s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '', hideFromSearch: false }).page.hideFromSearch, false);
  assert.equal(s.pages.publish('u1', { draftId: 'd2', title: 'U', slug: 'u', html: '', hideFromSearch: true }).page.hideFromSearch, true);
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd2', title: 'U', slug: 'u', html: '', hideFromSearch: 'yes' }); }, { code: 'bad_page' });
  s.db.close();
});

test('changing a page\'s address: the old one sends readers to the new, which no other page can take', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 'first', html: '<p>one</p>' });
  s.pages.publish('u1', { draftId: 'd2', title: 'U', slug: 'other', html: '<p>two</p>' });
  var moved = s.pages.change('u1', 'd1', { slug: 'second', hideFromSearch: false });
  assert.equal(moved.path, '/@ada/second');
  assert.equal(s.pages.published('ada', 'second').html, '<p>one</p>');
  assert.deepEqual(s.pages.published('ada', 'first'), { moved: '/@ada/second' });
  s.pages.change('u1', 'd1', { slug: 'third', hideFromSearch: false });
  assert.deepEqual(s.pages.published('ada', 'first'), { moved: '/@ada/third' }, 'every old address, in one step');
  assert.deepEqual(s.pages.published('ada', 'second'), { moved: '/@ada/third' });
  assert.throws(function () { s.pages.change('u1', 'd1', { slug: 'other', hideFromSearch: false }); }, { status: 409, code: 'slug_taken' });
  assert.throws(function () { s.pages.change('u1', 'd1', { slug: 'Bad slug', hideFromSearch: false }); }, { status: 400, code: 'bad_slug' });
  assert.throws(function () { s.pages.change('u1', 'nope', { slug: 'x', hideFromSearch: false }); }, { status: 404 });
  assert.throws(function () { s.pages.change('u1', 'd1', { slug: 'x' }); }, { code: 'bad_page' });
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd3', title: 'F', slug: 'first', html: '' }); }, { status: 409, code: 'slug_taken' }, 'a new page doesn\'t take an old address');
  assert.equal(s.pages.change('u1', 'd2', { slug: 'first', hideFromSearch: false }).slug, 'first', 'the writer may give it to another page');
  assert.equal(s.pages.published('ada', 'first').html, '<p>two</p>');
  assert.equal(s.pages.change('u1', 'd1', { slug: 'second', hideFromSearch: false }).slug, 'second', 'or take it back');
  assert.deepEqual(s.pages.published('ada', 'third'), { moved: '/@ada/second' });
  s.pages.unpublish('u1', 'd1');
  assert.deepEqual(s.pages.published('ada', 'third'), { moved: '/@ada/second' }, 'an old address of a gone page leads to its 410');
  assert.deepEqual(s.pages.published('ada', 'second'), { gone: true, writer: null });
  s.db.close();
});

test('changing the @name: every old address sends readers on, and no one else can take the old name', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p>one</p>' });
  assert.equal(s.pages.claim('u1', 'Ada'), 'ada', 'the same name is no change');
  assert.equal(s.pages.claim('u1', 'ada-writes'), 'ada-writes');
  assert.equal(s.pages.handle('u1'), 'ada-writes');
  assert.equal(s.pages.list('u1')[0].path, '/@ada-writes/t');
  assert.deepEqual(s.pages.published('ada', 't'), { moved: '/@ada-writes/t' });
  s.pages.change('u1', 'd1', { slug: 'u', hideFromSearch: false });
  assert.deepEqual(s.pages.published('ada', 't'), { moved: '/@ada-writes/u' }, 'an old name and an old address together');
  assert.equal(s.pages.published('ada', 'nothing'), null);
  assert.throws(function () { s.pages.claim('u2', 'ada'); }, { status: 409, code: 'handle_taken' });
  assert.throws(function () { s.pages.claim('u2', 'ada-writes'); }, { status: 409, code: 'handle_taken' });
  s.pages.claim('u2', 'bo');
  assert.throws(function () { s.pages.claim('u2', 'ada'); }, { status: 409, code: 'handle_taken' }, 'nor by changing to it');
  assert.equal(s.pages.claim('u1', 'ada'), 'ada', 'the writer may take their old name back');
  assert.equal(s.pages.published('ada', 'u').html, '<p>one</p>');
  assert.deepEqual(s.pages.published('ada-writes', 'u'), { moved: '/@ada/u' });
  s.db.close();
});

// ADR 0088: a name that leads readers to a writer is never another's.
function oldNames(s, userId) {
  return s.pages.exported(userId).oldHandles;
}

test('security: a writer with pages keeps three old @names: a fourth change is refused, and one of their own is always theirs', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p>one</p>' });
  ['ada-2', 'ada-3', 'ada-4'].forEach(function (name) { s.pages.claim('u1', name); });
  assert.throws(function () { s.pages.claim('u1', 'ada-5'); }, { status: 409, code: 'old_names_kept' });
  assert.throws(function () { s.pages.claim('u2', 'ada'); }, { status: 409, code: 'handle_taken' }, 'none was let go');
  s.later(365 * 86400000);
  assert.throws(function () { s.pages.claim('u1', 'ada-5'); }, { code: 'old_names_kept' }, 'however long they wait');
  assert.equal(s.pages.handle('u1'), 'ada-4', 'nothing changed');
  ['ada', 'ada-3', 'ada-2', 'ada-4', 'ada'].forEach(function (name) { assert.equal(s.pages.claim('u1', name), name); });
  assert.deepEqual(oldNames(s, 'u1').sort(), ['ada-2', 'ada-3', 'ada-4'], 'going back makes no new name');
  assert.deepEqual(s.pages.namesInUse(), ['ada', 'ada-2', 'ada-3', 'ada-4']);
  s.pages.unpublish('u1', 'd1');
  assert.throws(function () { s.pages.claim('u1', 'ada-5'); }, { code: 'old_names_kept' }, 'a page taken down still answers at its old addresses');
  s.db.close();
});

test('security: a writer with nothing to read may change more, three times in a week, the oldest name let go', function () {
  var s = withPeople();
  ['ada-2', 'ada-3', 'ada-4'].forEach(function (name) { s.pages.claim('u1', name); });
  assert.throws(function () { s.pages.claim('u1', 'ada-5'); }, { status: 429, code: 'too_many_names' });
  assert.equal(s.pages.claim('u1', 'ada-3'), 'ada-3', 'their own is no new name');
  assert.equal(s.pages.claim('u1', 'ada-4'), 'ada-4');
  // As a server started again: the count is what the database holds.
  var restarted = pagesLib.createPages({ db: s.db, clock: function () { return 2000; } });
  assert.throws(function () { restarted.claim('u1', 'ada-5'); }, { code: 'too_many_names' });
  s.later(7 * 86400000);
  assert.equal(s.pages.claim('u1', 'ada-5'), 'ada-5');
  assert.deepEqual(oldNames(s, 'u1'), ['ada-2', 'ada-3', 'ada-4']);
  assert.equal(s.pages.claim('u2', 'ada'), 'ada', 'let go: it led nowhere');
  s.pages.setIndex('u1', true);
  assert.throws(function () { s.pages.claim('u1', 'ada-6'); }, { code: 'old_names_kept' }, 'with the index on, they lead to it');
  s.db.close();
});

test('a writer who had more than three old @names keeps every one', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p>one</p>' });
  for (var i = 1; i <= 5; i += 1) s.db.prepare('INSERT INTO handle_redirects (handle, user_id, created_at) VALUES (?, ?, ?)').run('old-' + i, 'u1', i);
  assert.throws(function () { s.pages.claim('u1', 'ada-2'); }, { code: 'old_names_kept' });
  assert.deepEqual(oldNames(s, 'u1'), ['old-1', 'old-2', 'old-3', 'old-4', 'old-5']);
  assert.deepEqual(s.pages.published('old-1', 't'), { moved: '/@ada/t' });
  assert.equal(s.pages.claim('u1', 'old-1'), 'old-1', 'and may go back to any');
  assert.equal(oldNames(s, 'u1').length, 5);
  s.db.close();
});

test('security: a deleted writer\'s @names, the current one and the old, are no one\'s again', function () {
  var s = withPeople();
  s.pages.claim('u1', 'ada-two');
  s.pages.claim('u2', 'bo');
  s.db.prepare('DELETE FROM users WHERE id = ?').run('u1');
  ['ada', 'ada-two'].forEach(function (name) {
    assert.throws(function () { s.pages.claim('u2', name); }, { status: 409, code: 'handle_taken' }, name);
  });
  s.db.createUser({ id: 'u3', name: 'Ada', admin: false, now: 1 });
  assert.throws(function () { s.pages.claim('u3', 'ada'); }, { status: 409, code: 'handle_taken' }, 'nor on a first claim');
  assert.deepEqual(s.db.prepare('SELECT * FROM reserved_handles').all().map(function (r) { return Object.assign({}, r); }),
    [{ handle: 'ada' }, { handle: 'ada-two' }], 'the names alone, in the alphabet\'s order');
  assert.deepEqual(s.pages.namesInUse(), [], 'and have no host');
  s.db.close();
});

test('images, redirects and old names go with the account', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<img src="wo-img://a">', images: { a: PNG } });
  s.pages.change('u1', 'd1', { slug: 'u', hideFromSearch: false });
  s.pages.claim('u1', 'ada-two');
  s.db.prepare('DELETE FROM users WHERE id = ?').run('u1');
  ['page_images', 'slug_redirects', 'handle_redirects', 'pages', 'handles'].forEach(function (table) {
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM ' + table), 0, table);
  });
  s.db.close();
});

// PP3 (docs/adr/0025): the index, off until the writer turns it on.
test('the index is off until the writer turns it on; it needs an @name and a yes or no', function () {
  var s = store();
  assert.throws(function () { s.pages.setIndex('u1', true); }, { status: 409, code: 'no_handle' });
  s.pages.claim('u1', 'ada');
  assert.equal(s.pages.indexOn('u1'), false);
  [undefined, 1, 'true', null].forEach(function (v) {
    assert.throws(function () { s.pages.setIndex('u1', v); }, { status: 400, code: 'bad_index' }, String(v));
  });
  assert.equal(s.pages.setIndex('u1', true), true);
  assert.equal(s.pages.indexOn('u1'), true);
  assert.equal(s.pages.setIndex('u1', false), false);
  assert.equal(s.pages.indexOn('u1'), false);
  s.db.close();
});

test('the public index read: nothing while off; when on, only published pages, newest first, with their opening lines', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'First', slug: 'first', html: '<h1>First</h1><p>It <em>began</em>.</p>' });
  s.pages.publish('u1', { draftId: 'd2', title: 'Second', slug: 'second', html: '<p>Then.</p>', hideFromSearch: true });
  s.pages.publish('u1', { draftId: 'd3', title: 'Gone', slug: 'gone', html: '<p>Gone.</p>' });
  s.pages.unpublish('u1', 'd3');
  s.pages.publish('u1', { draftId: 'd1', title: 'First, again', slug: 'first', html: '<p>Again.</p>' });
  assert.equal(s.pages.index('ada'), null, 'off');
  assert.equal(s.pages.index('nobody'), null);
  s.pages.setIndex('u1', true);
  var index = s.pages.index('ada');
  assert.deepEqual(Object.keys(index).sort(), ['handle', 'name', 'pages', 'typeface']);
  assert.equal(index.handle, 'ada');
  assert.deepEqual(index.pages.map(function (p) { return [p.slug, p.title, p.opening, p.hideFromSearch]; }),
    [['second', 'Second', 'Then.', true], ['first', 'First, again', 'Again.', false]], 'newest first by first publish, the gone one left out');
  assert.deepEqual(Object.keys(index.pages[0]).sort(), ['hideFromSearch', 'opening', 'publishedAt', 'slug', 'title', 'updatedAt']);
  s.db.close();
});

test('an old @name leads to the index while it is on; a page says whether its writer\'s index is on', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p>x</p>' });
  s.pages.claim('u1', 'ada-new');
  assert.equal(s.pages.index('ada'), null, 'off: no redirect either');
  assert.equal(s.pages.published('ada-new', 't').index, false);
  s.pages.setIndex('u1', true);
  assert.deepEqual(s.pages.index('ada'), { moved: '/@ada-new' });
  assert.equal(s.pages.index('ada-new').handle, 'ada-new');
  assert.equal(s.pages.published('ada-new', 't').index, true);
  s.db.close();
});

// PP4 (owner decision of 15 December 2026): the account export holds the writer's pages.
test('exported before an @name: no name, no pages', function () {
  var s = store();
  var out = s.pages.exported('u1');
  assert.deepEqual(Object.assign({}, out, { pages: Array.from(out.pages) }), { handle: null, name: '', oldHandles: [], index: false, typeface: 'serif', pages: [] });
  s.db.close();
});

test('exported: the @name and old ones, the index, and each page with its old addresses, HTML and images; a gone page has none', function () {
  var s = store();
  s.pages.claim('u1', 'ada');
  s.pages.claim('u1', 'ada-writes');
  s.pages.setIndex('u1', true);
  var uri = PNG;
  s.pages.publish('u1', { draftId: 'd1', title: 'Cats', slug: 'cats', html: '<p>A cat <img src="wo-img://i1" alt="A cat"></p>', images: { i1: uri }, hideFromSearch: true });
  s.pages.change('u1', 'd1', { slug: 'on-cats', hideFromSearch: true });
  s.pages.publish('u1', { draftId: 'd2', title: 'Dogs', slug: 'dogs', html: '<p>Woof</p>' });
  s.pages.unpublish('u1', 'd2');
  var out = s.pages.exported('u1');
  assert.equal(out.handle, 'ada-writes');
  assert.deepEqual(out.oldHandles, ['ada']);
  assert.equal(out.index, true);
  assert.equal(out.typeface, 'serif');
  var pages = Array.from(out.pages);
  var cats = pages.filter(function (p) { return p.draftId === 'd1'; })[0];
  var dogs = pages.filter(function (p) { return p.draftId === 'd2'; })[0];
  assert.deepEqual(Object.keys(cats).sort(), ['draftId', 'handle', 'hideFromSearch', 'html', 'images', 'oldSlugs', 'path', 'publishedAt', 'slug', 'state', 'title', 'updatedAt']);
  assert.equal(cats.path, '/@ada-writes/on-cats');
  assert.deepEqual(cats.oldSlugs, ['cats']);
  assert.equal(cats.state, 'published');
  assert.equal(cats.hideFromSearch, true);
  assert.equal(cats.images.length, 1);
  assert.match(cats.images[0].path, /^\/@\/images\/[0-9a-f]{64}\.png$/);
  assert.equal(cats.images[0].type, 'image/png');
  assert.equal(cats.images[0].data, uri);
  assert.ok(cats.html.indexOf('src="' + cats.images[0].path + '"') !== -1);
  assert.equal(dogs.state, 'gone');
  assert.equal(dogs.html, null);
  assert.deepEqual(dogs.images, []);
  assert.equal(typeof dogs.publishedAt, 'number');
  s.db.close();
});

// PP5 (the owner, 15 December 2026): the typeface of a writer's pages is their setting, kept with their account.
test('the typeface is the reader\'s own serif until the writer chooses another; it needs an @name and a known face', function () {
  var s = store();
  assert.equal(s.pages.typeface('u1'), 'serif');
  assert.throws(function () { s.pages.setTypeface('u1', 'alegreya-sans'); }, { status: 409, code: 'no_handle' });
  s.pages.claim('u1', 'ada');
  assert.equal(s.pages.typeface('u1'), 'serif');
  ['caveat', 'Serif', '', null, undefined, 3, ['serif'], '__proto__', 'toString', '../x'].forEach(function (v) {
    assert.throws(function () { s.pages.setTypeface('u1', v); }, { status: 400, code: 'bad_typeface' }, String(v));
  });
  assert.equal(s.pages.setTypeface('u1', 'alegreya-sans'), 'alegreya-sans');
  assert.equal(s.pages.typeface('u1'), 'alegreya-sans');
  assert.equal(s.pages.exported('u1').typeface, 'alegreya-sans');
  s.db.close();
});

test('the typeface applies to every page and the index at once, with no publishing again', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p>x</p>' });
  s.pages.setIndex('u1', true);
  assert.equal(s.pages.published('ada', 't').typeface, 'serif');
  assert.equal(s.pages.index('ada').typeface, 'serif');
  s.pages.setTypeface('u1', 'ibm-plex-mono');
  assert.equal(s.pages.published('ada', 't').typeface, 'ibm-plex-mono');
  assert.equal(s.pages.index('ada').typeface, 'ibm-plex-mono');
  s.db.close();
});

// Writers' subdomains (issue #175, SD1; docs/adr/0029).
function people(s) {
  s.db.createUser({ id: 'u2', name: 'Bo', admin: false, now: 1 });
  s.db.createUser({ id: 'u3', name: 'Cy', admin: false, now: 1 });
}

test('an @name must be a host name too: the site\'s host names are reserved, and no xn--', function () {
  require('../lib/pages-host.js').RESERVED_HOSTS.forEach(function (name) {
    if (/^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$/.test(name)) assert.throws(function () { pagesLib.handleOf(name); }, { code: 'reserved_handle' }, name);
  });
  ['xn--bcher-kva', 'ab--cd'].forEach(function (name) {
    assert.throws(function () { pagesLib.handleOf(name); }, { code: 'bad_handle' }, name);
  });
  assert.equal(pagesLib.handleOf('a--b'), 'a--b', 'two hyphens elsewhere are a host name');
});

test('the names in use: a writer with a page (published or gone) or the index on, with their old names', function () {
  var s = store();
  people(s);
  s.pages.claim('u1', 'ada');
  s.pages.claim('u2', 'bo');
  s.pages.claim('u3', 'cy');
  assert.deepEqual(s.pages.namesInUse(), [], 'an @name alone gets no subdomain');
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '' });
  s.pages.claim('u1', 'ada-new');
  s.pages.setIndex('u2', true);
  s.pages.publish('u3', { draftId: 'd1', title: 'T', slug: 't', html: '' });
  s.pages.unpublish('u3', 'd1');
  assert.deepEqual(s.pages.namesInUse(), ['ada', 'ada-new', 'bo', 'cy']);
  s.db.close();
});

test('a writer\'s site by a name in use: their @name now, from it or an old one; null otherwise', function () {
  var s = store();
  people(s);
  s.pages.claim('u1', 'ada');
  s.pages.claim('u2', 'bo');
  assert.equal(s.pages.site('ada'), null);
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '' });
  s.pages.claim('u1', 'ada-new');
  assert.deepEqual(s.pages.site('ada-new'), { handle: 'ada-new' });
  assert.deepEqual(s.pages.site('ada'), { handle: 'ada-new' });
  assert.equal(s.pages.site('bo'), null);
  assert.equal(s.pages.site('nobody'), null);
  s.db.close();
});

test('an image by its writer: only one their published pages show', function () {
  var s = store();
  people(s);
  s.pages.claim('u1', 'ada');
  s.pages.claim('u2', 'bo');
  var html = s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p><img src="wo-img://i1" alt="a"></p>', images: { i1: PNG } }).page;
  var hash = /\/@\/images\/([0-9a-f]{64})\.png/.exec(s.pages.exported('u1').pages.next().value.html)[1];
  assert.ok(html);
  assert.ok(s.pages.image(hash, 'png'), 'anyone\'s, on the main host');
  assert.ok(s.pages.image(hash, 'png', 'ada'));
  assert.equal(s.pages.image(hash, 'png', 'bo'), null);
  s.db.close();
});

// Stream #259, slice H3 (docs/adr/0054).
test('HE-02: the name on a writer\'s pages is empty until they give one; it needs an @name, and is kept tidy', function () {
  var s = store();
  assert.equal(s.pages.name('u1'), '');
  assert.throws(function () { s.pages.setName('u1', 'Hazel'); }, { status: 409, code: 'no_handle' });
  s.pages.claim('u1', 'hazel');
  assert.equal(s.pages.name('u1'), '');
  [null, undefined, 7, ['Hazel'], {}, 'x'.repeat(61), 'Ha\u0000zel', 'Ha\u202Ezel', 'Hazel\nMarsh\u0007'].forEach(function (v) {
    assert.throws(function () { s.pages.setName('u1', v); }, { status: 400, code: 'bad_name' }, String(v));
  });
  assert.equal(s.pages.setName('u1', '  Hazel   Marsh '), 'Hazel Marsh', 'trimmed, its spaces closed up');
  assert.equal(s.pages.name('u1'), 'Hazel Marsh');
  assert.equal(s.pages.setName('u1', 'x'.repeat(60)), 'x'.repeat(60));
  assert.equal(s.pages.setName('u1', '   '), '', 'emptied: the @name shows again');
  assert.equal(s.pages.name('u1'), '');
  s.db.close();
});

test('HE-02: the name goes on every page and the index at once, and in the export', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<p>x</p>' });
  s.pages.setIndex('u1', true);
  assert.equal(s.pages.published('ada', 't').name, '');
  assert.equal(s.pages.index('ada').name, '');
  s.pages.setName('u1', 'Ada Lovelace');
  assert.equal(s.pages.published('ada', 't').name, 'Ada Lovelace');
  assert.equal(s.pages.index('ada').name, 'Ada Lovelace');
  assert.equal(s.pages.exported('u1').name, 'Ada Lovelace');
  assert.equal(s.pages.name('u2'), '', 'another writer\'s is their own');
  s.db.close();
});

test('HE-03: the public read gives the page\'s opening line and its first image\'s path, null without one', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 't', html: '<h1>T</h1><p>First <em>line</em>.</p><p><img src="wo-img://a"><img src="wo-img://b"></p>', images: { a: GIF, b: PNG } });
  var found = s.pages.published('ada', 't');
  assert.equal(found.opening, 'First line.');
  assert.match(found.image, /^\/@\/images\/[0-9a-f]{64}\.gif$/);
  assert.ok(found.html.indexOf('<img src="' + found.image + '"') !== -1, 'the first the page shows');
  s.pages.publish('u1', { draftId: 'd2', title: 'Plain', slug: 'plain', html: '<h1>Plain</h1>' });
  var plain = s.pages.published('ada', 'plain');
  assert.equal(plain.opening, '');
  assert.equal(plain.image, null);
  s.db.close();
});

// Stream #259, slice Q5 (OQ-13 B; docs/adr/0061 as amended): a first publish may take one of the writer's own old addresses, knowingly.
test('OQ-13: a first publish takes one of the writer\'s own old addresses only when it says so; the old link then leads to the new page', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 'first', html: '<p>one</p>' });
  s.pages.change('u1', 'd1', { slug: 'second', hideFromSearch: false });
  s.pages.change('u1', 'd1', { slug: 'third', hideFromSearch: false });
  var fresh = { draftId: 'd2', title: 'New', slug: 'first', html: '<p>new</p>' };
  [undefined, false].forEach(function (flag) {
    assert.throws(function () { s.pages.publish('u1', Object.assign({ takeOldSlug: flag }, fresh)); }, { status: 409, code: 'slug_taken' }, 'not without saying so: ' + flag);
  });
  ['yes', 1, null].forEach(function (flag) {
    assert.throws(function () { s.pages.publish('u1', Object.assign({ takeOldSlug: flag }, fresh)); }, { status: 400, code: 'bad_page' }, 'true or false, nothing else: ' + flag);
  });
  assert.deepEqual(s.pages.published('ada', 'first'), { moved: '/@ada/third' }, 'a refusal changes nothing');
  var made = s.pages.publish('u1', Object.assign({ takeOldSlug: true }, fresh));
  assert.equal(made.created, true);
  assert.equal(made.page.path, '/@ada/first');
  assert.equal(s.pages.published('ada', 'first').html, '<p>new</p>', 'a reader following the old link gets the new page');
  assert.equal(s.pages.published('ada', 'third').html, '<p>one</p>', 'the page it used to lead to keeps its address');
  assert.deepEqual(s.pages.published('ada', 'second'), { moved: '/@ada/third' }, 'and its other old addresses');
  assert.deepEqual(s.pages.oldSlugs('u1'), ['second']);
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd3', title: 'X', slug: 'third', html: '', takeOldSlug: true }); }, { status: 409, code: 'slug_taken' },
    'security: saying so never takes an address a page has now');
  assert.throws(function () { s.pages.publish('u1', { draftId: 'd3', title: 'X', slug: 'first', html: '', takeOldSlug: true }); }, { status: 409, code: 'slug_taken' });
  assert.equal(s.pages.publish('u1', { draftId: 'd3', title: 'X', slug: 'free', html: '', takeOldSlug: true }).page.slug, 'free', 'an address never used needs no saying, and takes none amiss');
  assert.equal(s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 'second', html: '<p>one</p>', takeOldSlug: true }).page.slug, 'third', 'a page published again stays where it is');
  s.db.close();
});

test('OQ-13: security: one writer\'s old addresses are no one else\'s: saying so takes only your own', function () {
  var s = withPeople();
  s.pages.publish('u1', { draftId: 'd1', title: 'T', slug: 'first', html: '<p>ada</p>' });
  s.pages.change('u1', 'd1', { slug: 'second', hideFromSearch: false });
  s.pages.claim('u2', 'bo');
  s.pages.publish('u2', { draftId: 'e1', title: 'T', slug: 'first', html: '<p>theirs</p>', takeOldSlug: true });
  assert.deepEqual(s.pages.published('ada', 'first'), { moved: '/@ada/second' }, 'the other writer\'s old address still leads on');
  assert.deepEqual(s.pages.oldSlugs('u1'), ['first']);
  s.db.close();
});
