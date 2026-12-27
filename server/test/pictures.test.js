'use strict';

// Pictures kept once per draft (server/lib/pictures.js, docs/adr/0085): a version keeps its own
// words and names its pictures, which are sealed beside it; every version reads back as it was
// saved, byte for byte; a picture goes when the last version that shows it does; and what was
// stored before reads as before, can be packed, and can be put back as it was.
var test = require('node:test');
var assert = require('node:assert/strict');
var childProcess = require('node:child_process');
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var db = require('../lib/db.js');
var encryption = require('../lib/encryption.js');
var createDrafts = require('../lib/drafts.js').createDrafts;
var pictures = require('../lib/pictures.js');
var program = require('../pictures.js');
var rekey = require('../rekey.js');
var newKey = require('./helpers/server.js').newKey;

function picture(bytes) {
  return 'data:image/png;base64,' + crypto.randomBytes(bytes || 3000).toString('base64');
}

function image(id, uri) {
  return { id: id, filename: id + '.png', dataUri: uri, cardWidth: 'regular', alt: '' };
}

function setup(file, key) {
  var store = db.openDatabase(file || ':memory:');
  if (!store.user('ada')) ['ada', 'bo'].forEach(function (id) { store.createUser({ id: id, name: id, admin: false, now: 1 }); });
  return { db: store, drafts: createDrafts({ db: store, keys: encryption.parseKeys(key || newKey('k1')) }) };
}

function count(store, table) {
  return store.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
}

/** Meta of every shape a draft can hold, and some it never should: each must come back exactly. */
function everyKind() {
  var a = picture();
  var svg = 'data:image/svg+xml;utf8,<svg xmlns=\'x\'>' + '\u00e9\u4e16\ud83d\ude00'.repeat(600) + '</svg>';
  var oddKeys = JSON.parse('{"__proto__":{"dataUri":"' + a + '"},"2":1,"1":2}');
  return {
    'no pictures': {},
    'one picture': { images: { 'img-1': image('img-1', a) } },
    'the same picture twice, and another': { images: { a: image('a', a), b: image('b', a), c: image('c', picture()) } },
    'a drawing, its SVG not plain ASCII': { images: { d: image('d', svg) } },
    'pictures side by side, as a value and as a key': { list: [a, a], keyed: Object.fromEntries([[a, 1]]) },
    'a small picture': { images: { s: image('s', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=') } },
    'a picture with escapes in it': { images: { e: image('e', 'data:,' + 'x\\"\n'.repeat(500)) } },
    'words that look like the stored form': { images: { p: image('p', a) }, note: 'P[[1,"x"]]\n"data:' + 'y'.repeat(2000) + '"' },
    'a lone surrogate and odd keys': Object.assign({ lone: 'data:' + 'z'.repeat(1500) + '\ud800', odd: oddKeys }, { empty: 'data:' })
  };
}

test('cut and join: any text comes back exactly, with only its large pictures taken out', function () {
  Object.entries(everyKind()).forEach(function (kind) {
    var text = JSON.stringify({ title: 'T', text: '"data:' + 'q'.repeat(1200) + '" said', meta: kind[1] });
    var cut = pictures.cut(text);
    assert.equal(pictures.join(cut.rest, cut.found.map(function (f) { return [f.at, f.text]; })), text, kind[0]);
    assert.ok(cut.rest.length < 9000, kind[0] + ': its pictures are out of it');
  });
  assert.deepEqual(pictures.cut('{"a":"data:unfinished'), { rest: '{"a":"data:unfinished', found: [] });
});

test('every kind of draft reads back as it was saved, each version of it', function () {
  var s = setup();
  Object.entries(everyKind()).forEach(function (kind) {
    var made = s.drafts.save('ada', { title: kind[0], text: 'One.', meta: kind[1] }).draft;
    var next = s.drafts.save('ada', { id: made.id, base: made.head, title: kind[0], text: 'One. Two.', meta: kind[1] }).draft;
    [s.drafts.read('ada', made.id), s.drafts.version('ada', made.id, made.head), s.drafts.version('ada', made.id, next.head)].forEach(function (v) {
      assert.equal(JSON.stringify(v.meta), JSON.stringify(kind[1]), kind[0]);
      assert.equal(v.title, kind[0]);
    });
  });
  assert.deepEqual(s.drafts.list('ada').map(function (d) { return d.title; }).sort(), Object.keys(everyKind()).sort());
});

test('a picture is stored once per draft however many versions show it, and goes with the last of them', function () {
  var s = setup();
  var one = picture(200000);
  var two = picture(200000);
  var first = s.drafts.save('ada', { text: 'v1', meta: { images: { a: image('a', one) } } }).draft;
  var before = s.drafts.used('ada');
  var at = first.head;
  for (var i = 2; i <= 20; i += 1) at = s.drafts.save('ada', { id: first.id, base: at, text: 'v' + i, meta: { images: { a: image('a', one) } } }).draft.head;
  assert.equal(count(s.db, 'pictures'), 1);
  assert.ok(s.drafts.used('ada') - before < 19 * 1000, 'nineteen more versions add their words alone');
  var swapped = s.drafts.save('ada', { id: first.id, base: at, text: 'swapped', meta: { images: { b: image('b', two) } } }).draft;
  assert.equal(count(s.db, 'pictures'), 2, 'the older versions still show the first');
  s.drafts.removeVersion('ada', first.id, first.head);
  assert.equal(count(s.db, 'pictures'), 2);
  s.drafts.clearHistory('ada', first.id);
  assert.equal(count(s.db, 'pictures'), 1, 'only the current version\'s is left');
  assert.equal(s.drafts.read('ada', first.id).meta.images.b.dataUri, two);
  s.drafts.save('ada', { id: first.id, base: swapped.head, text: 'none' });
  s.drafts.setRetention('ada', 1);
  s.db.prepare('UPDATE versions SET created_at = 1').run();
  s.drafts.setRetention('ada', 1);
  assert.equal(count(s.db, 'pictures'), 0, 'pruned history takes its pictures with it');
});

test('deleting a draft or its writer deletes the pictures, and no one else\'s', function () {
  var s = setup();
  var shared = picture();
  var meta = { images: { a: image('a', shared) } };
  var ada = s.drafts.save('ada', { text: 'a', meta: meta }).draft;
  s.drafts.save('ada', { text: 'another draft', meta: meta });
  var bo = s.drafts.save('bo', { text: 'b', meta: meta }).draft;
  assert.equal(count(s.db, 'pictures'), 3, 'one in each draft');
  s.drafts.remove('ada', ada.id);
  assert.equal(count(s.db, 'pictures'), 2);
  s.db.prepare('DELETE FROM users WHERE id = ?').run('ada');
  assert.equal(count(s.db, 'pictures'), 1);
  assert.equal(count(s.db, 'version_pictures'), 1);
  assert.equal(s.drafts.read('bo', bo.id).meta.images.a.dataUri, shared);
});

test('security: a picture is sealed, bound to its writer and draft, and its stored name says nothing of it', function () {
  var s = setup();
  var shared = picture();
  var meta = { images: { a: image('a', shared) } };
  var ada = s.drafts.save('ada', { text: 'a', meta: meta }).draft;
  var bo = s.drafts.save('bo', { text: 'b', meta: meta }).draft;
  var rows = s.db.prepare('SELECT * FROM pictures ORDER BY user_id').all();
  assert.equal(Buffer.from(rows[0].body).indexOf(shared.slice(0, 40)), -1);
  assert.notEqual(rows[0].name, rows[1].name, 'the same picture can\'t be matched between drafts');
  assert.ok(rows.every(function (r) { return r.name !== crypto.createHash('sha256').update(shared).digest('hex'); }));
  s.db.prepare('UPDATE pictures SET body = ? WHERE id = ?').run(rows[0].body, rows[1].id);
  assert.throws(function () { s.drafts.read('bo', bo.id); }, /could not be opened/, 'a picture moved to another writer\'s draft won\'t open');
  assert.equal(s.drafts.read('ada', ada.id).meta.images.a.dataUri, shared);
  s.db.prepare('UPDATE pictures SET user_id = ? WHERE user_id = ?').run('bo', 'ada');
  assert.throws(function () { s.drafts.read('ada', ada.id); }, /picture .* is missing/, 'a picture is looked for only among its writer\'s');
});

test('after a key rotation pictures are found again, resealed, and read with the new key alone', function () {
  var file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-pictures-')), 'write_on.sqlite');
  var oldKey = newKey('k1');
  var both = newKey('k2') + ',' + oldKey;
  var meta = { images: { a: image('a', picture()) } };
  var s = setup(file, oldKey);
  var d = s.drafts.save('ada', { text: 'v1', meta: meta }).draft;
  s.db.close();
  s = setup(file, both);
  var next = s.drafts.save('ada', { id: d.id, base: d.head, text: 'v2', meta: meta }).draft;
  assert.equal(count(s.db, 'pictures'), 1, 'found under the older key');
  s.db.close();
  var said = [];
  var done = rekey.run({ WRITE_ON_DATA_DIR: path.dirname(file), WRITE_ON_DRAFT_KEYS: both }, function (t) { said.push(t); });
  assert.equal(done.pictures, 1);
  assert.match(said.join(''), /Resealed 1 picture under key "k2"; none is left under an older key\./);
  s = setup(file, both.split(',')[0]);
  assert.deepEqual(s.drafts.version('ada', d.id, d.head).meta, meta);
  assert.deepEqual(s.drafts.read('ada', d.id).meta, meta);
  assert.equal(s.drafts.read('ada', d.id).head, next.head);
  s.db.close();
});

// The migrations before the pictures' own, wherever others put it in the list.
var BEFORE = db.MIGRATIONS.slice(0, db.MIGRATIONS.findIndex(function (m) { return /^CREATE TABLE pictures /.test(m[0]); }));

/** A database as the server before pictures.js made it: every version whole. */
function oldDatabase(key) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-pictures-'));
  var file = path.join(dir, 'write_on.sqlite');
  var store = db.openDatabase(file, BEFORE);
  store.createUser({ id: 'ada', name: 'ada', admin: false, now: 1 });
  store.createUser({ id: 'bo', name: 'bo', admin: false, now: 1 });
  var sealer = encryption.createSealer(encryption.parseKeys(key));
  var kinds = everyKind();
  Object.keys(kinds).forEach(function (title, i) {
    store.prepare('INSERT INTO drafts VALUES (?, ?, ?, 1, 1)').run('d' + i, 'ada', 'd' + i + 'v2');
    [1, 2].forEach(function (n) {
      var id = 'd' + i + 'v' + n;
      var sealed = sealer.seal(JSON.stringify({ title: title, text: 'v' + n, meta: kinds[title] }), 'ada/d' + i + '/' + id);
      store.prepare('INSERT INTO versions VALUES (?, ?, ?, ?, NULL, ?, 2, ?, ?, ?)').run(id, 'd' + i, 'ada', n, n, sealed.scheme, sealed.keyId, sealed.body);
    });
  });
  store.close();
  return { dir: dir, file: file, kinds: kinds, sealer: sealer };
}

/** Every version's stored words, opened, by id: what the server before this one would read. */
function whole(old) {
  var raw = new DatabaseSync(old.file);
  var out = {};
  raw.prepare('SELECT * FROM versions').all().forEach(function (v) {
    out[v.id] = old.sealer.open({ scheme: v.scheme, keyId: v.key_id, body: v.body }, v.user_id + '/' + v.draft_id + '/' + v.id);
  });
  raw.close();
  return out;
}

function schema(file) {
  var raw = new DatabaseSync(file);
  var said = { version: raw.prepare('PRAGMA user_version').get().user_version, made: raw.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all().map(function (r) { return Object.assign({}, r); }) };
  raw.close();
  return said;
}

test('a database from the server before reads as it was, is packed, and can be put back exactly', function () {
  var key = newKey('k1');
  var old = oldDatabase(key);
  var env = { WRITE_ON_DATA_DIR: old.dir, WRITE_ON_DRAFT_KEYS: key };
  var before = whole(old);
  var schemaBefore = schema(old.file);
  assert.equal(schemaBefore.version, BEFORE.length);
  function reads(note) {
    var s = setup(old.file, key);
    Object.keys(old.kinds).forEach(function (title, i) {
      ['v1', 'v2'].forEach(function (n) {
        assert.equal(JSON.stringify(s.drafts.version('ada', 'd' + i, 'd' + i + n).meta), JSON.stringify(old.kinds[title]), note + ': ' + title);
      });
    });
    var held = { used: s.drafts.used('ada'), pictures: count(s.db, 'pictures') };
    s.db.close();
    return held;
  }
  var start = reads('as it was');
  assert.equal(start.pictures, 0, 'upgrading rewrites nothing');
  var said = [];
  var say = function (t) { said.push(t); };
  assert.equal(program.run(env, ['--pack'], say).changed, 12);
  assert.match(said.join(''), /^12 versions now share their pictures/);
  var packed = reads('packed');
  assert.ok(packed.pictures > 0 && packed.used < start.used * 0.75);
  assert.equal(program.run(env, ['--pack'], say).changed, 0, 'again changes nothing');
  assert.equal(program.run(env, ['--undo'], say).changed, 12);
  assert.deepEqual(whole(old), before, 'every version as it was, byte for byte');
  // The @names no one may have again (ADR 0088) stay: that server doesn't read them, and coming forward keeps them.
  var after = schema(old.file);
  after.made = after.made.filter(function (made) { return !/reserve/.test(made.name); });
  assert.deepEqual(after, schemaBefore, 'and the rest of the database as the server before made it');
  assert.equal(program.run(env, ['--undo'], say).changed, 0, 'undone twice does nothing');
  reads('upgraded again');
});

test('undo refuses, changing nothing, after a migration it doesn\'t know can be run twice', function () {
  var key = newKey('k1');
  var old = oldDatabase(key);
  var env = { WRITE_ON_DATA_DIR: old.dir, WRITE_ON_DRAFT_KEYS: key };
  program.run(env, ['--pack'], function () {});
  var raw = new DatabaseSync(old.file);
  raw.exec('PRAGMA user_version = ' + (db.MIGRATIONS.length + 1));
  raw.close();
  var before = [whole(old), schema(old.file)];
  assert.throws(function () { program.run(env, ['--undo'], function () {}); }, /its schema is \d+ and the undo is for \d+\): nothing was changed/);
  assert.deepEqual([whole(old), schema(old.file)], before);
});

test('undo refuses when the disk has no room for the pictures again, and changes nothing', function () {
  var key = newKey('k1');
  var old = oldDatabase(key);
  var env = { WRITE_ON_DATA_DIR: old.dir, WRITE_ON_DRAFT_KEYS: key };
  program.run(env, ['--pack'], function () {});
  var before = whole(old);
  assert.throws(function () { program.run(env, ['--undo'], function () {}, function () { return 1000; }); }, /needs about \d+ MB free, and there is 0 MB: nothing was changed/);
  assert.deepEqual(whole(old), before);
});

test('run as a program it says how to use it, and exits 1', function () {
  var run = childProcess.spawnSync(process.execPath, [path.resolve(__dirname, '..', 'pictures.js')], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^Usage: node pictures\.js --pack, or --undo/m);
});
