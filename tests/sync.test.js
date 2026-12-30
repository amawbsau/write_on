'use strict';

// Syncing drafts and their meta with the hosted app (docs/adr/0006, W4b), as the page does it:
// what is sent (the working Markdown and the meta, less this device's Time-Lapse and session
// counts), the book that maps the page's draft ids to the server's, a pass against the drafts API
// (new drafts sent, edits saved on their base, other devices' edits fetched, deletions sent), and
// applying what came back so that a conflict keeps both versions and nothing is lost. Pure: the
// API client is passed in, so Node runs it all against a stand-in server.
var test = require('node:test');
var assert = require('node:assert/strict');
var Sync = require('../src/sync.js');

/** A stand-in for the server's drafts API (server/lib/drafts-routes.js), in memory. */
function fakeServer() {
  var drafts = {};
  var next = 1;
  var calls = [];
  var down = false;
  var signedOut = false;
  var refuse = {};
  function answer(status, json) { return Promise.resolve({ status: status, json: json }); }
  function idOf(route) { return decodeURIComponent(/[?&]id=([^&]*)/.exec(route)[1]); }
  function gate(key) {
    calls.push(key);
    if (down) return { status: 0, json: null };
    if (signedOut) return { status: 401, json: { error: 'not_signed_in' } };
    if (refuse[key]) return refuse[key];
    return null;
  }
  function save(body) {
    var draft = drafts[body.id];
    if (body.id && !draft) return answer(404, { error: 'not_found' });
    if (draft && body.base !== draft.head) return answer(409, { error: 'conflict', draft: { id: draft.id, head: draft.head } });
    var id = body.id || 'S' + next;
    var head = 'v' + next;
    next += 1;
    drafts[id] = { id: id, head: head, title: body.title, text: body.text, meta: body.meta, updatedAt: next * 1000 };
    return answer(body.id ? 200 : 201, { draft: { id: id, head: head } });
  }
  var api = {
    get: function (route) {
      var stop = gate('GET ' + route.split('?')[0]);
      if (stop) return Promise.resolve(stop);
      if (route === '/api/drafts') {
        return answer(200, { drafts: Object.keys(drafts).reverse().map(function (id) { return { id: id, head: drafts[id].head, title: drafts[id].title }; }) });
      }
      var d = drafts[idOf(route)];
      return d ? answer(200, { draft: JSON.parse(JSON.stringify(d)) }) : answer(404, { error: 'not_found' });
    },
    post: function (route, body) {
      var stop = gate('POST ' + route);
      if (stop) return Promise.resolve(stop);
      return save(body);
    },
    del: function (route) {
      var stop = gate('DELETE ' + route.split('?')[0]);
      if (stop) return Promise.resolve(stop);
      var id = idOf(route);
      if (!drafts[id]) return answer(404, { error: 'not_found' });
      delete drafts[id];
      return answer(200, { deleted: true });
    }
  };
  return {
    api: api,
    drafts: drafts,
    calls: calls,
    edit: function (id, text) { save({ id: id, base: drafts[id].head, title: drafts[id].title, text: text, meta: drafts[id].meta }); },
    setDown: function (v) { down = v; },
    setSignedOut: function (v) { signedOut = v; },
    refuse: function (key, result) { refuse[key] = result; }
  };
}

/** A page's draft as far as syncing cares: an id, a title, its text and its meta. */
function doc(id, text, meta) {
  return { id: id, title: text.split('\n')[0], text: text, meta: meta || {} };
}

function local(docs, welcome) {
  return docs.map(function (d) {
    var b = Sync.body(d, d.text);
    return { id: d.id, body: b, sum: Sync.sum(b), skip: d.text === welcome };
  });
}

var made = 0;
var helpers = {
  sumOf: function (d) { return Sync.sum(Sync.body(d, d.text)); },
  make: function (draft, old) {
    made += 1;
    return { id: old ? old.id : 'pulled' + made, title: draft.title, text: draft.text, meta: Object.assign({}, draft.meta, old ? { historySnapshots: old.meta.historySnapshots } : {}) };
  }
};

test('what is sent: the title, the working text and the meta, less this device\'s Time-Lapse and session counts', function () {
  var d = doc('d1', 'Hello', { brief: { audience: 'x' }, images: { i1: { dataUri: 'data:' } }, historySnapshots: [1], sessionStats: { drafted: 2 } });
  var b = Sync.body(d, 'Hello\n');
  assert.deepEqual(b, { title: 'Hello', text: 'Hello\n', meta: { brief: { audience: 'x' }, images: { i1: { dataUri: 'data:' } } } });
  assert.equal(d.meta.historySnapshots.length, 1, 'the draft itself is left alone');
  var kept = doc('d2', 'Kept in a file', { fileMark: 'abc123' });
  assert.deepEqual(Sync.body(kept, 'x').meta, {}, 'which words this device\'s file holds stays on this device (ADR 0043)');
  assert.deepEqual(Sync.body(doc('d3', 'Published', { pageMark: 'def456' }), 'x').meta, { pageMark: 'def456' }, 'what its page was published from goes with the draft, so every device can say when the page is behind (ADR 0054)');
  assert.equal(Sync.body({ id: 'x' }, '').title, '', 'an untitled draft sends an empty title (WH17: nothing is stored as the title)');
  assert.equal(Sync.body({ id: 'x', title: 'a'.repeat(1200), meta: null }, '').title.length, 1000, 'within the server\'s limit');
});

test('a draft\'s experiment cards, kept from before the cut, and its other readers travel with its meta, untouched (ADR 0020)', function () {
  var meta = { experiments: [{ id: 'x1', belief: 'B', later: 1 }], readers: [{ role: 'pays', who: 'Finance', cares: '' }] };
  assert.deepEqual(Sync.body(doc('d1', 'Plan', meta), 'Plan\n').meta, meta);
});

test('a draft\'s link to the channel copies made before the cut travels with its meta, untouched (ADR 0022)', function () {
  var meta = { sibling: { group: 'g-doc-a', channel: 'linkedin' } };
  assert.deepEqual(Sync.body(doc('d1', 'Post', meta), 'Post\n').meta, meta);
});

test('a draft\'s sum changes with its text, title or meta, and not with what stays on this device', function () {
  var a = Sync.sum(Sync.body(doc('d', 'One', { brief: 1 }), 'One'));
  assert.equal(a, Sync.sum(Sync.body(doc('d', 'One', { brief: 1, historySnapshots: [9] }), 'One')));
  assert.notEqual(a, Sync.sum(Sync.body(doc('d', 'One', { brief: 2 }), 'One')));
  assert.notEqual(a, Sync.sum(Sync.body(doc('d', 'One', { brief: 1 }), 'One!')));
  assert.match(a, /^[0-9a-z]+\.[0-9a-z]+\.[0-9a-z]+$/);
});

test('the books: one per person, read safely from storage, and a deleted draft is remembered for the server', function () {
  assert.deepEqual(Sync.readBooks(null), {});
  assert.deepEqual(Sync.readBooks('not json'), {});
  assert.deepEqual(Sync.readBooks('[1]'), {});
  var books = Sync.readBooks(JSON.stringify({ u1: { map: { d1: { id: 'S1', head: 'v1', sum: 's' } }, gone: [] }, u2: 'junk' }));
  assert.equal(Sync.book(books, 'u1').map.d1.id, 'S1');
  assert.deepEqual(Sync.book(books, 'u2'), { map: {}, gone: [] }, 'a damaged book starts again');
  assert.equal(Sync.book(books, 'u3'), books.u3, 'a new person gets a book of their own');
  assert.equal(Sync.forget(books, 'nope', 'u1'), false, 'nothing to forget: nothing changes');
  books.u3.map.d1 = { id: 'S9', head: 'v1', sum: 's' };
  assert.equal(Sync.forget(books, 'd1', 'u1'), true);
  assert.deepEqual(books.u1, { map: {}, gone: ['S1'] });
  assert.deepEqual([books.u3.map.d1.id, books.u3.gone], ['S9', []], 'another account’s copy stays (ADR 0086)');
  assert.equal(Sync.mapped(books.u1, 'S1'), true, 'a draft on its way out is still known');
});

test('the first pass sends every draft but an untouched Welcome, and a second pass sends nothing', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var docs = [doc('d1', 'First'), doc('w', 'WELCOME'), doc('d2', 'Second', { brief: { goal: 'g' } })];
  var run = await Sync.pass(s.api, book, local(docs, 'WELCOME'));
  assert.equal(run.status, 'ok');
  assert.equal(run.saved, 2);
  assert.deepEqual(run.changes, []);
  assert.deepEqual(Object.keys(book.map).sort(), ['d1', 'd2']);
  assert.deepEqual(s.drafts[book.map.d2.id].meta, { brief: { goal: 'g' } });
  s.calls.length = 0;
  run = await Sync.pass(s.api, book, local(docs, 'WELCOME'));
  assert.deepEqual(s.calls, ['GET /api/drafts'], 'nothing changed, so only the list is asked');
  assert.equal(run.saved, 0);
});

test('an edit is saved on the version it was based on', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'First')]));
  var head = book.map.d1.head;
  await Sync.pass(s.api, book, local([doc('d1', 'First, better')]));
  assert.equal(s.drafts[book.map.d1.id].text, 'First, better');
  assert.notEqual(book.map.d1.head, head);
});

test('another device\'s edit comes back to be applied, and applying it keeps this device\'s Time-Lapse', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var docs = [doc('d1', 'First', { historySnapshots: ['t1'] })];
  await Sync.pass(s.api, book, local(docs));
  s.edit(book.map.d1.id, 'First, from the phone');
  var run = await Sync.pass(s.api, book, local(docs));
  assert.deepEqual(run.changes.map(function (c) { return c.type; }), ['update']);
  var out = Sync.apply(book, docs, run.changes, helpers);
  assert.equal(out.docs[0].id, 'd1');
  assert.equal(out.docs[0].text, 'First, from the phone');
  assert.deepEqual(out.docs[0].meta.historySnapshots, ['t1']);
  assert.deepEqual(out.touched, ['d1']);
  assert.deepEqual(out.kept, []);
  assert.equal(docs[0].text, 'First', 'the page\'s array is left for the page to replace');
  s.calls.length = 0;
  await Sync.pass(s.api, book, local(out.docs));
  assert.deepEqual(s.calls, ['GET /api/drafts'], 'what was fetched isn\'t sent back');
});

test('edited here and on another device: both versions are kept as drafts, and the next pass sends this one as new', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'Base')]));
  var serverId = book.map.d1.id;
  s.edit(serverId, 'Base, from the phone');
  var docs = [doc('d1', 'Base, from the laptop'), doc('d2', 'Other')];
  var run = await Sync.pass(s.api, book, local(docs));
  assert.deepEqual(run.changes.map(function (c) { return c.type; }), ['conflict']);
  var out = Sync.apply(book, docs, run.changes, helpers);
  assert.deepEqual(out.docs.map(function (d) { return d.text; }), ['Base, from the laptop', 'Base, from the phone', 'Other']);
  assert.equal(out.kept.length, 1);
  assert.equal(book.map[out.docs[1].id].id, serverId, 'the fetched copy follows the server\'s draft');
  assert.equal(book.map.d1, undefined, 'this device\'s version is no longer that draft');
  await Sync.pass(s.api, book, local(out.docs));
  var texts = Object.keys(s.drafts).map(function (id) { return s.drafts[id].text; }).sort();
  assert.deepEqual(texts, ['Base, from the laptop', 'Base, from the phone', 'Other']);
});

test('a save refused as a conflict (another device saved in between) keeps both too', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'Base')]));
  var api = Object.assign({}, s.api, {
    post: function (route, body) {
      s.edit(body.id, 'Sneaked in');
      return s.api.post(route, body);
    }
  });
  var docs = [doc('d1', 'Mine')];
  var run = await Sync.pass(api, book, local(docs));
  assert.deepEqual(run.changes.map(function (c) { return c.type; }), ['conflict']);
  var out = Sync.apply(book, docs, run.changes, helpers);
  assert.deepEqual(out.docs.map(function (d) { return d.text; }), ['Mine', 'Sneaked in']);
});

test('an edit made here while a pass fetched another device\'s is not overwritten: both are kept', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var docs = [doc('d1', 'Base')];
  await Sync.pass(s.api, book, local(docs));
  s.edit(book.map.d1.id, 'Phone');
  var run = await Sync.pass(s.api, book, local(docs));
  docs[0] = doc('d1', 'Typed meanwhile');
  var out = Sync.apply(book, docs, run.changes, helpers);
  assert.deepEqual(out.docs.map(function (d) { return d.text; }), ['Typed meanwhile', 'Phone']);
});

test('a draft fetched for a draft deleted here meanwhile is not brought back', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'Base')]));
  s.edit(book.map.d1.id, 'Phone');
  var run = await Sync.pass(s.api, book, local([doc('d1', 'Base')]));
  Sync.forget({ u: book }, 'd1', 'u');
  var out = Sync.apply(book, [], run.changes, helpers);
  assert.deepEqual(out.docs, []);
});

test('drafts made on another device are fetched as new drafts here, once', async function () {
  var s = fakeServer();
  var phone = { map: {}, gone: [] };
  await Sync.pass(s.api, phone, local([doc('p1', 'From the phone', { brief: { goal: 'x' } })]));
  var book = { map: {}, gone: [] };
  var docs = [doc('d1', 'Laptop')];
  var run = await Sync.pass(s.api, book, local(docs));
  assert.deepEqual(run.changes.map(function (c) { return c.type; }), ['add']);
  var out = Sync.apply(book, docs, run.changes, helpers);
  assert.deepEqual(out.docs.map(function (d) { return d.text; }), ['Laptop', 'From the phone']);
  assert.deepEqual(out.docs[1].meta.brief, { goal: 'x' });
  assert.deepEqual(Sync.apply(book, out.docs, run.changes, helpers).docs.length, 2, 'applied twice, it is still one draft');
});

test('a draft deleted on another device is kept here and sent again as a new draft', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var docs = [doc('d1', 'Keep me')];
  await Sync.pass(s.api, book, local(docs));
  var old = book.map.d1.id;
  delete s.drafts[old];
  var run = await Sync.pass(s.api, book, local(docs));
  assert.equal(run.saved, 1);
  assert.notEqual(book.map.d1.id, old);
  assert.equal(s.drafts[book.map.d1.id].text, 'Keep me');
});

test('finished and deleted travel as meta: a draft marked on one device is marked on the other (WH17)', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var docs = [doc('d1', 'Done', { finished: true }), doc('d2', 'Binned', { deletedAt: 1765000000000 })];
  await Sync.pass(s.api, book, local(docs));
  assert.equal(s.drafts[book.map.d1.id].meta.finished, true);
  assert.equal(s.drafts[book.map.d2.id].meta.deletedAt, 1765000000000);
  var other = { map: {}, gone: [] };
  var run = await Sync.pass(s.api, other, local([]));
  var out = Sync.apply(other, [], run.changes, helpers);
  var byText = {};
  out.docs.forEach(function (d) { byText[d.text] = d; });
  assert.equal(byText.Done.meta.finished, true);
  assert.equal(byText.Binned.meta.deletedAt, 1765000000000);
});

test('a draft\'s folder travels as meta: filed on one device, filed on the other (WH18)', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'Filed', { folder: 'Poems' })]));
  assert.equal(s.drafts[book.map.d1.id].meta.folder, 'Poems');
  var other = { map: {}, gone: [] };
  var run = await Sync.pass(s.api, other, local([]));
  var out = Sync.apply(other, [], run.changes, helpers);
  assert.equal(out.docs[0].meta.folder, 'Poems');
});

test('a draft\'s tags travel as meta: tagged on one device, tagged on the other (WH19)', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'Tagged', { tags: ['sea', 'poetry'] })]));
  assert.deepEqual(s.drafts[book.map.d1.id].meta.tags, ['sea', 'poetry']);
  var other = { map: {}, gone: [] };
  var run = await Sync.pass(s.api, other, local([]));
  var out = Sync.apply(other, [], run.changes, helpers);
  assert.deepEqual(out.docs[0].meta.tags, ['sea', 'poetry']);
});

test('a draft in Recently deleted here, gone for good on another device, is dropped here, not sent again (WH17)', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var docs = [doc('d1', 'Binned', { deletedAt: 1765000000000 }), doc('d2', 'Kept')];
  await Sync.pass(s.api, book, local(docs));
  var old = book.map.d1.id;
  delete s.drafts[old];
  var run = await Sync.pass(s.api, book, local(docs));
  assert.equal(run.saved, 0, 'nothing sent again');
  assert.deepEqual(run.changes, [{ type: 'drop', localId: 'd1' }]);
  assert.equal(book.map.d1, undefined);
  var out = Sync.apply(book, docs, run.changes, helpers);
  assert.deepEqual(out.docs.map(function (d) { return d.id; }), ['d2']);
  assert.deepEqual(out.dropped, ['d1']);
  assert.deepEqual(out.touched, []);
  var again = Sync.apply(book, out.docs, run.changes, helpers);
  assert.deepEqual(again.dropped, [], 'a draft already gone is not dropped twice');
});

test('a draft deleted on the server between the list and the save is sent again as new', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'One')]));
  var api = Object.assign({}, s.api, {
    post: function (route, body) {
      if (body.id) delete s.drafts[body.id];
      return s.api.post(route, body);
    }
  });
  await Sync.pass(api, book, local([doc('d1', 'Two')]));
  assert.deepEqual(Object.keys(s.drafts).map(function (id) { return s.drafts[id].text; }), ['Two']);
});

test('a draft deleted here is deleted on the server, even when that waits for the next pass', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'Bin me'), doc('d2', 'Keep')]));
  Sync.forget({ me: book }, 'd1', 'me');
  s.setDown(true);
  var run = await Sync.pass(s.api, book, local([doc('d2', 'Keep')]));
  assert.equal(run.status, 'offline');
  assert.equal(book.gone.length, 1, 'still to do');
  s.setDown(false);
  run = await Sync.pass(s.api, book, local([doc('d2', 'Keep')]));
  assert.equal(run.status, 'ok');
  assert.deepEqual(book.gone, []);
  assert.deepEqual(Object.keys(s.drafts).map(function (id) { return s.drafts[id].text; }), ['Keep']);
  book.gone.push('already-gone');
  await Sync.pass(s.api, book, []);
  assert.deepEqual(book.gone, [], 'gone already is done');
});

test('a deletion the server refuses is tried again later', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: ['S9'] };
  s.refuse('DELETE /api/drafts/draft', { status: 500, json: null });
  var run = await Sync.pass(s.api, book, []);
  assert.equal(run.status, 'ok');
  assert.deepEqual(book.gone, ['S9']);
});

test('signed out on the server (a 401 anywhere) stops the pass and says so', async function () {
  var s = fakeServer();
  s.setSignedOut(true);
  var run = await Sync.pass(s.api, { map: {}, gone: [] }, local([doc('d1', 'x')]));
  assert.equal(run.status, 'signedOut');
  s.setSignedOut(false);
  var book = { map: {}, gone: [] };
  await Sync.pass(s.api, book, local([doc('d1', 'x')]));
  s.refuse('POST /api/drafts', { status: 401, json: { error: 'not_signed_in' } });
  run = await Sync.pass(s.api, book, local([doc('d1', 'y'), doc('d2', 'z')]));
  assert.equal(run.status, 'signedOut');
  book.gone.push('S1');
  s.setSignedOut(true);
  assert.equal((await Sync.pass(s.api, book, [])).status, 'signedOut');
});

test('offline or a broken list: nothing is lost and the pass says why', async function () {
  var s = fakeServer();
  s.setDown(true);
  assert.equal((await Sync.pass(s.api, { map: {}, gone: [] }, local([doc('d1', 'x')]))).status, 'offline');
  s.setDown(false);
  s.refuse('GET /api/drafts', { status: 500, json: null });
  assert.equal((await Sync.pass(s.api, { map: {}, gone: [] }, [])).status, 'failed');
  s.refuse('GET /api/drafts', { status: 200, json: { drafts: 'no' } });
  assert.equal((await Sync.pass(s.api, { map: {}, gone: [] }, [])).status, 'failed');
});

test('a draft the server won\'t take (too large) is counted and stays here; the rest go on', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var api = Object.assign({}, s.api, {
    post: function (route, body) {
      return body.text === 'huge' ? Promise.resolve({ status: 413, json: { error: 'too_large' } }) : s.api.post(route, body);
    }
  });
  var run = await Sync.pass(api, book, local([doc('d1', 'huge'), doc('d2', 'fine')]));
  assert.equal(run.failed, 1);
  assert.equal(run.saved, 1);
  assert.equal(book.map.d1, undefined);
  await Sync.pass(s.api, book, local([doc('d2', 'fine, edited')]));
  run = await Sync.pass(api, book, local([doc('d2', 'huge')]));
  assert.equal(run.failed, 1, 'a refused edit stays here too');
});

test('a draft that can\'t be fetched is counted, and tried again next pass', async function () {
  var s = fakeServer();
  var phone = { map: {}, gone: [] };
  await Sync.pass(s.api, phone, local([doc('p1', 'Phone')]));
  s.refuse('GET /api/drafts/draft', { status: 500, json: null });
  var run = await Sync.pass(s.api, { map: {}, gone: [] }, []);
  assert.equal(run.failed, 1);
  assert.deepEqual(run.changes, []);
  s.refuse('GET /api/drafts/draft', { status: 401, json: null });
  assert.equal((await Sync.pass(s.api, { map: {}, gone: [] }, [])).status, 'signedOut');
});

var FULL = { status: 507, json: { error: 'storage_full' } };
function slow(wait) { return { status: 429, json: { error: 'too_many_requests' }, retryAfter: wait }; }
function posts(s) { return s.calls.filter(function (k) { return k === 'POST /api/drafts'; }).length; }

test('a full account: the pass stops saving, still fetches and deletes, and doesn\'t send the refused draft again', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: ['old'] };
  var limits = Sync.limits();
  await Sync.pass(s.api, { map: {}, gone: [] }, local([doc('p1', 'Phone')]));
  s.refuse('POST /api/drafts', FULL);
  var before = posts(s);
  var run = await Sync.pass(s.api, book, local([doc('d1', 'x'), doc('d2', 'y')]), limits, 1000);
  assert.equal(run.status, 'ok');
  assert.equal(run.full, 2, 'both are unsaved');
  assert.equal(run.failed, 0, 'and said as full, not as failed');
  assert.equal(posts(s), before + 1, 'no more saves once one found no room');
  assert.equal(run.changes.length, 1, 'the other device\'s draft still comes');
  assert.deepEqual(book.gone, [], 'and the deletion is sent');
});

test('a full account: the next passes leave the refused draft alone, try the others, then itself again after a while', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var limits = Sync.limits();
  var items = local([doc('d1', 'big'), doc('d2', 'small')]);
  var api = Object.assign({}, s.api, {
    post: function (route, body) { return body.text === 'big' ? (s.calls.push('big'), Promise.resolve(FULL)) : s.api.post(route, body); }
  });
  function sent() { return s.calls.filter(function (k) { return k === 'big'; }).length; }
  await Sync.pass(api, book, items, limits, 1000);
  var run = await Sync.pass(api, book, items, limits, 61000);
  assert.equal(sent(), 1, 'not sent again a minute later');
  assert.equal(run.saved, 1, 'the draft behind it gets its turn');
  assert.equal(run.full, 1);
  await Sync.pass(api, book, local([doc('d1', 'big')]), limits, 1000 + Sync.HELD_MS);
  assert.equal(sent(), 2, 'tried again later: room may have been made on another device');
});

test('a full account: a refused draft is sent again once it changes, something is deleted, or history is cleared', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var limits = Sync.limits();
  s.refuse('POST /api/drafts', FULL);
  async function tries(items) {
    var before = posts(s);
    await Sync.pass(s.api, book, items, limits, 1000);
    return posts(s) - before;
  }
  assert.equal(await tries(local([doc('d1', 'one')])), 1);
  assert.equal(await tries(local([doc('d1', 'one')])), 0);
  assert.equal(await tries(local([doc('d1', 'two')])), 1, 'edited');
  Sync.release(limits);
  assert.equal(await tries(local([doc('d1', 'two')])), 1, 'history cleared');
  book.gone.push('already-gone');
  assert.equal(await tries(local([doc('d1', 'two')])), 1, 'a draft deleted');
});

test('a full account: a draft deleted on another device makes room, so the refused one is tried again', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var limits = Sync.limits();
  await Sync.pass(s.api, book, local([doc('d1', 'old')]));
  s.refuse('POST /api/drafts', FULL);
  await Sync.pass(s.api, book, local([doc('d1', 'old'), doc('d2', 'new')]), limits, 1000);
  delete s.drafts[book.map.d1.id];
  var before = posts(s);
  await Sync.pass(s.api, book, local([doc('d1', 'old', { deletedAt: 1 }), doc('d2', 'new')]), limits, 2000);
  assert.equal(posts(s), before + 1);
});

test('saving too fast: no more saves until Retry-After has passed, then they go by themselves', async function () {
  var s = fakeServer();
  var book = { map: {}, gone: [] };
  var limits = Sync.limits();
  var items = local([doc('d1', 'x'), doc('d2', 'y')]);
  s.refuse('POST /api/drafts', slow('30'));
  var run = await Sync.pass(s.api, book, items, limits, 1000);
  assert.equal(run.status, 'ok');
  assert.equal(run.busy, true);
  assert.equal(run.failed, 0);
  assert.equal(posts(s), 1, 'the second isn\'t tried');
  assert.equal(limits.until, 31000);
  s.refuse('POST /api/drafts', null);
  run = await Sync.pass(s.api, book, items, limits, 30999);
  assert.equal(posts(s), 1, 'still waiting');
  assert.equal(run.busy, true);
  run = await Sync.pass(s.api, book, items, limits, 31000);
  assert.equal(run.saved, 2);
  assert.equal(run.busy, false);
});

test('a Retry-After that is missing or odd waits a minute, and none waits more than an hour', async function () {
  var waits = [undefined, 'soon', '0', '999999'];
  var expected = [60000, 60000, 1000, 3600000];
  for (var i = 0; i < waits.length; i += 1) {
    var s = fakeServer();
    var limits = Sync.limits();
    s.refuse('POST /api/drafts', slow(waits[i]));
    await Sync.pass(s.api, { map: {}, gone: [] }, local([doc('d1', 'x')]), limits, 0);
    assert.equal(limits.until, expected[i], String(waits[i]));
  }
});

test('what the account says when the server refuses saves', function () {
  assert.equal(Sync.message({ status: 'ok', failed: 0, full: 1 }),
    'Your account on the server is full, so 1 draft couldn’t be saved there. Nothing is lost: it’s on this device. Deleting drafts or old history in your account makes room.');
  assert.equal(Sync.message({ status: 'ok', failed: 0, full: 2 }),
    'Your account on the server is full, so 2 drafts couldn’t be saved there. Nothing is lost: they’re on this device. Deleting drafts or old history in your account makes room.');
  assert.equal(Sync.message({ status: 'ok', failed: 0, busy: true }),
    'The server is getting saves too quickly. Your writing is safe on this device and will be sent again by itself shortly.');
  assert.match(Sync.message({ status: 'ok', failed: 1, full: 1 }), /is full.*1 couldn’t be saved/);
});

test('what the account says after a pass', function () {
  var at = new Date(2026, 11, 13, 9, 5);
  // When it synced goes beside the person's name (DR3: "Signed in as Writer · synced at 09:05"); the line under it is for what needs saying.
  assert.equal(Sync.syncedAt(at), 'synced at 09:05');
  assert.equal(Sync.syncedAt(new Date(2026, 11, 13, 14, 30)), 'synced at 14:30');
  assert.equal(Sync.message({ status: 'ok', failed: 0 }, at), '');
  assert.equal(Sync.message({ status: 'ok', failed: 2 }, at), '2 couldn’t be saved to the server; they stay on this device.');
  assert.equal(Sync.message({ status: 'ok', failed: 1 }, at), '1 couldn’t be saved to the server; it stays on this device.');
  assert.equal(Sync.message({ status: 'offline' }, at), 'Offline. Changes are saved here and will sync when you’re back.');
  assert.match(Sync.message({ status: 'failed' }, at), /safe on this device/);
  assert.match(Sync.message({ status: 'signedOut' }, at), /signed out/);
});

test('what is still waiting to reach the server: a draft never sent, one changed since, or a deletion (slice U1)', async function () {
  var s = fakeServer();
  var b = { map: {}, gone: [] };
  var items = local([doc('a', 'Alpha'), doc('w', 'Welcome')], 'Welcome');
  assert.equal(Sync.waiting(b, items), true, 'never sent');
  await Sync.pass(s.api, b, items);
  assert.equal(Sync.waiting(b, items), false, 'all sent; an untouched Welcome never waits');
  assert.equal(Sync.waiting(b, local([doc('a', 'Alpha, edited')])), true, 'changed since');
  Sync.forget({ me: b }, 'a', 'me');
  assert.equal(Sync.waiting(b, []), true, 'a deletion not yet sent');
  assert.equal(Sync.waiting(null, []), false);
});

test('a draft\'s meta from the server is taken as it is, with what only this device holds put back (stream #188, sync-keeps)', function () {
  var sent = { brief: 1, fileMark: 'theirs' };
  var here = { brief: 2, tags: ['a'], historySnapshots: [1], sessionStats: { drafted: 1 }, fileMark: 'mine' };
  assert.deepEqual(Sync.metaHere(sent, here), { brief: 1, historySnapshots: [1], sessionStats: { drafted: 1 }, fileMark: 'mine' });
  assert.deepEqual(Sync.metaHere({ brief: 1 }, {}), { brief: 1 }, 'nothing is made up');
  assert.deepEqual(Sync.metaHere({ brief: 1 }, undefined), { brief: 1 }, 'a draft new here');
  assert.deepEqual(sent, { brief: 1, fileMark: 'theirs' }, 'neither is changed');
});

test('a draft deleted for good in another window while a pass runs here is forgotten here too (ADR 0081)', function () {
  var books = { u1: { map: { a: { id: 'S1', head: 1, sum: 'x' }, b: { id: 'S2', head: 1, sum: 'y' } }, gone: ['S3'] } };
  Sync.takeForgotten(books, { u1: { map: { b: { id: 'S2' } }, gone: ['S1', 'S4'] }, u2: { map: {}, gone: ['S9'] } });
  assert.deepEqual(Object.keys(books.u1.map), ['b']);
  assert.deepEqual(books.u1.gone, ['S3', 'S1'], 'and one this pass has already deleted is not asked for again');
  assert.deepEqual(Object.keys(books), ['u1']);
});
