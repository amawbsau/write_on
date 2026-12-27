'use strict';

// A stand-in for the hosted app's drafts API in memory, behind a fetch, for the jsdom journeys
// (sync.e2e.test.js, history.e2e.test.js, ai-keys.e2e.test.js). Every save is a version, as on the
// server (server/README.md, "Drafts and history"); `user` null means signed out. Stored AI keys and
// the relay (server/README.md, "Stored AI keys", "The AI relay"): `aiKeys` holds what was saved,
// by provider, and `relayReply` is what the stand-in provider answers. The account's settings
// (server/README.md, "Account and admin"): `passkeys`, `codesLeft`, and `onlyAdmin` for the
// account that can't be deleted; `deleted` once it is. Adding a passkey (W8q) pushes onto `passkeys`
// with the credential the page sent; a finish without the ceremony just begun is `ceremony_expired`.
// The author's shelves (CM12): `shelves` is the account's record ({ shelves, head, updatedAt }).
// The AI choice (W11): `aiChoice` is the account's provider and model ({ provider, model, updatedAt },
// all null when none is kept); only the hosted page's providers and nothing but those two fields.
// Goals & habits (W12a): `goals` is the account's record ({ goals, updatedAt }, both null when none
// is kept); a save takes `{ goals }` with only the goals' fields (server/README.md, "Goals & habits").
// The writing log (W12b): `writingLogs` holds each device's { device, log, updatedAt } by device id;
// a save replaces that device's alone (server/README.md, "The writing log").
// Published pages (PP1): `pages` is { handle, index, typeface, list } (the @name, null until claimed, whether the
// index is on (PP3; `indexFails` makes setting it fail), the pages' typeface (PP5; `typefaceFails` likewise), and each page as the server answers it); 'taken' is an @name someone else has, and an address another page has;
// `oldSlugs` the addresses the writer's pages had before (H5, ADR 0061): a first publish at another page's, or at one of these without `takeOldSlug` (Q5), is 409 slug_taken
// `siteFor` ({ before, after }) turns writers' subdomains on (ADR 0029), and `plainDrawings` is how many drawings a publish then says went as the PNG alone (ADR 0077)
// (server/README.md, "Published pages"). Every body is read with the server's own field lists (`FIELDS`
// below, stream #186): one with a field the server doesn't read is refused with the route's code, as there.
// Registration, sign-in and recovery (server/README.md, "Signing in") answer signed out, as there: a
// finish with the ceremony just begun signs the browser in; `recoveryCode` is the one code that works.
// Readwise (server/README.md, "Readwise"): `readwise` is the account's connection ({ connected: false }, or
// connected with its counts); `readwiseTokens` the tokens the stand-in Readwise takes (any other is refused),
// `readwiseLibrary` the counts a connection then has, `readwiseBooks` the sources its two reads answer from, each
// with its `list` of highlights (searched as the server searches), `readwiseReadFails` an answer ([status, code,
// Retry-After]) the reads give instead, `readwiseSlow` a promise they wait for, and `readwiseFails` an answer ([status, code]) every
// change gets instead. The token given is never kept here: only that one was.
// PDF (`POST /api/pdf`) answers 503 pdf_unavailable: there is no compile worker here.

var Drafts = require('../../server/lib/drafts.js'); // the rules the fake repeats are the server's own
var AiChoice = require('../../server/lib/ai-choice.js');
var AiKeys = require('../../server/lib/ai-keys.js');
var http = require('../../server/lib/http.js');
var Goals = require('../../server/lib/goals.js');
var Auth = require('../../server/lib/auth-routes.js');
var readwiseSearch = require('../../server/lib/readwise.js').search; // the search is the server's own

// Each route that reads a body's fields: the server's list and the code it refuses others with.
var FIELDS = {
  'POST /api/drafts': [Drafts.BODIES.save, 'bad_draft'],
  'PUT /api/settings/history': [require('../../server/lib/drafts-routes.js').BODIES.history, 'bad_retention'],
  'PUT /api/shelves': [require('../../server/lib/shelves.js').BODIES.save, 'bad_shelves'],
  'PUT /api/settings/goals': [require('../../server/lib/goals-routes.js').BODIES.goals, 'bad_goals'],
  'PUT /api/writing-log': [require('../../server/lib/writing-logs-routes.js').BODIES.log, 'bad_log'],
  'PUT /api/settings/ai': [AiChoice.BODIES.choice, 'bad_choice'],
  'PUT /api/ai-keys': [AiKeys.BODIES.key, 'bad_key'],
  'PUT /api/readwise': [require('../../server/lib/readwise.js').BODIES.connect, 'bad_token'],
  'POST /api/invitations': [Auth.BODIES.invitation, 'bad_invitation'],
  'POST /api/auth/register/begin': [Auth.BODIES.registration, 'bad_auth'],
  'POST /api/auth/register/finish': [Auth.BODIES.ceremony, 'bad_auth'],
  'POST /api/auth/signin/finish': [Auth.BODIES.ceremony, 'bad_auth'],
  'POST /api/auth/passkeys/finish': [Auth.BODIES.ceremony, 'bad_auth'],
  'POST /api/auth/check/finish': [Auth.BODIES.ceremony, 'bad_auth'],
  'POST /api/auth/passkeys/begin': [Auth.BODIES.passkey, 'bad_auth'],
  'POST /api/invitations/check': [Auth.BODIES.check, 'bad_invitation'],
  'PUT /api/account/passkey': [require('../../server/lib/account.js').BODIES.label, 'bad_label'],
  'POST /api/auth/recover': [Auth.BODIES.recovery, 'bad_auth'],
  'DELETE /api/account': [require('../../server/lib/account-routes.js').BODIES.deleteAccount, 'confirm_required'],
  'POST /api/ai/relay': [require('../../server/lib/ai-relay.js').BODIES.relay, 'bad_relay'],
  'POST /api/pdf': [require('../../server/lib/latex.js').BODIES.job, 'bad_tex'],
  'POST /api/pages': [require('../../server/lib/pages.js').BODIES.publish, 'bad_page'],
  'PUT /api/pages/page': [require('../../server/lib/pages.js').BODIES.change, 'bad_page'],
  'PUT /api/pages/handle': [require('../../server/lib/pages-routes.js').BODIES.handle, 'bad_handle'],
  'PUT /api/pages/index': [require('../../server/lib/pages-routes.js').BODIES.index, 'bad_index'],
  'PUT /api/pages/typeface': [require('../../server/lib/pages-routes.js').BODIES.typeface, 'bad_typeface'],
  'PUT /api/pages/name': [require('../../server/lib/pages-routes.js').BODIES.name, 'bad_name']
};

// The routes that answer signed out, as the server's do.
var PUBLIC = ['POST /api/invitations/check', 'POST /api/auth/register/begin', 'POST /api/auth/register/finish', 'POST /api/auth/signin/begin', 'POST /api/auth/signin/finish', 'POST /api/auth/recover'];

/** The route's code when `body` holds a field its route doesn't read (or lacks one it needs), else null. */
function refused(key, body) {
  var rule = FIELDS[key];
  return rule && !http.hasFields(body, rule[0]) ? rule[1] : null;
}

function reply(status, json, headers) {
  var sent = headers || {};
  return Promise.resolve({ status: status, headers: { get: function (name) { return name in sent ? sent[name] : null; } },
    text: function () { return Promise.resolve(JSON.stringify(json)); } });
}

/** The sources and highlights the stand-in's Readwise reads answer from, in the shapes the server sends. */
function readwiseBooks() {
  function h(id, text, location, locationType, note) {
    return { id: id, text: text, note: note || '', location: location, locationType: locationType, url: 'https://readwise.io/open/' + id };
  }
  return [
    { id: 101, title: 'Wanderlust: A History of Walking', author: 'Rebecca Solnit', category: 'books', url: '', list: [
      h(9001, 'Thinking is usually counted as doing nothing, and doing nothing is hard to do.', 5, 'page'),
      h(9002, 'Walking keeps the body busy enough that the mind is left free to wander.', 14, 'page', 'For the opening.'),
      h(9003, 'A city walked through is a city read, one street at a time.', 2210, 'location')] },
    { id: 102, title: 'A Philosophy of Walking', author: 'Frédéric Gros', category: 'books', url: '', list: [
      h(9101, 'Slowness stretches the hours.', 3, 'order'), h(9102, 'A day on foot holds more than a day spent hurrying.', 1840, 'offset')] },
    { id: 103, title: 'Notes on Walking to Work', author: '', category: 'articles', url: 'https://towpath.example/walking-to-work', list: [
      h(9201, 'The towpath is slower and I arrive with an idea.', null, 'none')] },
    { id: 105, title: 'An Emptied Book', author: 'Nobody Now', category: 'books', url: '', list: [] }
  ];
}

function param(route, name) {
  var found = new RegExp('[?&]' + name + '=([^&]*)').exec(route);
  return found ? decodeURIComponent(found[1]) : null;
}

function fakeServer(user) {
  var s = { user: user, drafts: {}, versions: {}, retentionDays: null, calls: [], next: 1, clock: 1700000000000 };
  s.aiKeys = {};
  s.readwise = { connected: false };
  s.readwiseTokens = [];
  s.readwiseLibrary = { sources: 212, highlights: 1284 };
  s.readwiseFails = null;
  s.readwiseBooks = readwiseBooks();
  s.readwiseReadFails = null;
  s.readwiseSlow = null;
  s.relayReply = { ok: true, status: 200, text: '{}' };
  s.passkeys = [{ id: 'cred-one', createdAt: s.clock, usedAt: s.clock }, { id: 'cred-two', createdAt: s.clock, usedAt: null }];
  s.codesLeft = 10;
  // H2 (ADR 0050): the invitations the check calls dead, and how a saved AI key's try goes.
  s.deadInvitations = [];
  s.tried = 'ready';
  s.onlyAdmin = false;
  s.recoveryCode = 'AAAA-BBBB-CCCC-DDDD';
  s.deleted = false;
  // The account's shelves (server/README.md, "The shelves"): one record, saved on its version.
  s.shelves = { shelves: null, head: null, updatedAt: null };
  s.aiChoice = { provider: null, model: null, updatedAt: null };
  s.goals = { goals: null, updatedAt: null };
  s.writingLogs = {};
  // H3 (ADR 0054): `name` is the name on the writer's pages (`nameFails` makes setting it fail). There is no route for a preview (Q5): one asked for is a 404, and a call a journey can count.
  s.pages = { handle: null, name: '', index: false, typeface: 'serif', list: [], oldSlugs: [] };
  function pageOf(draftId) {
    return s.pages.list.filter(function (p) { return p.draftId === draftId; })[0];
  }
  s.save = function (body) {
    var d = s.drafts[body.id];
    if (body.id && !d) return [404, { error: 'not_found' }];
    if (d && body.base !== d.head) return [409, { error: 'conflict', draft: { id: d.id, head: d.head } }];
    var id = body.id || 'S' + s.next;
    var head = 'v' + s.next;
    var at = s.clock + s.next * 60000;
    s.drafts[id] = { id: id, head: head, title: body.title, text: body.text, meta: body.meta, updatedAt: at };
    s.versions[id] = [{ id: head, draftId: id, parent: d ? d.head : null, createdAt: at, title: body.title, text: body.text, meta: body.meta || {} }].concat(s.versions[id] || []);
    s.next += 1;
    return [body.id ? 200 : 201, { draft: { id: id, head: head } }];
  };
  function listOf(route) {
    return s.versions[param(route, 'id')];
  }
  /** Begins a ceremony of `kind`, keeping what its finish needs. */
  function begin(kind, extra) {
    s.ceremony = kind + '-' + s.next;
    s.ceremonyExtra = extra || {};
    s.next += 1;
    return [200, { ceremony: s.ceremony, options: { challenge: 'Y2hhbGxlbmdl' } }];
  }
  /** Finishes the ceremony just begun, or null when the body names another. */
  function finish(kind, body) {
    if (!s.ceremony || s.ceremony.indexOf(kind + '-') !== 0 || body.ceremony !== s.ceremony) return null;
    s.ceremony = null;
    return s.ceremonyExtra;
  }
  var EXPIRED = [400, { error: 'ceremony_expired' }];
  var CHECK_AGAIN = [403, { error: 'check_again' }];
  var routes = {
    'POST /api/invitations/check': function (body) {
      return [200, { live: typeof body.invitation === 'string' && s.deadInvitations.indexOf(body.invitation) === -1 }];
    },
    'POST /api/auth/register/begin': function (body) {
      if (!body.invitation || s.deadInvitations.indexOf(body.invitation) !== -1) return [400, { error: 'invitation_invalid' }];
      if (!String(body.name || '').trim()) return [400, { error: 'name_required' }];
      return begin('register', { name: body.name });
    },
    'POST /api/auth/register/finish': function (body) {
      var extra = finish('register', body);
      if (!extra) return EXPIRED;
      s.user = { id: 'u-' + s.next++, name: extra.name, admin: false };
      return [201, { user: s.user, recoveryCodes: [s.recoveryCode] }];
    },
    'POST /api/auth/signin/begin': function () { return begin('signin'); },
    'POST /api/auth/signin/finish': function (body) {
      if (!finish('signin', body)) return EXPIRED;
      s.user = s.user || { id: 'u1', name: 'Ada', admin: false };
      return [200, { user: s.user }];
    },
    'POST /api/auth/recover': function (body) {
      if (body.code !== s.recoveryCode) return [401, { error: 'recovery_failed' }];
      s.user = s.user || { id: 'u1', name: 'Ada', admin: false };
      return [200, { user: s.user, codesLeft: 9 }];
    },
    'POST /api/pdf': function () { return [503, { error: 'pdf_unavailable' }]; },
    'GET /api/drafts': function () {
      return [200, { drafts: Object.keys(s.drafts).map(function (id) { return { id: id, title: s.drafts[id].title, head: s.drafts[id].head }; }) }];
    },
    'POST /api/drafts': function (body) { return s.save(body); },
    'GET /api/drafts/draft': function (body, route) {
      var d = s.drafts[param(route, 'id')];
      return d ? [200, { draft: JSON.parse(JSON.stringify(d)) }] : [404, { error: 'not_found' }];
    },
    'DELETE /api/drafts/draft': function (body, route) {
      delete s.drafts[param(route, 'id')];
      delete s.versions[param(route, 'id')];
      return [200, { deleted: true }];
    },
    'GET /api/drafts/versions': function (body, route) {
      var list = listOf(route);
      if (!list) return [404, { error: 'not_found' }];
      return [200, { versions: list.map(function (v) { return { id: v.id, parent: v.parent, createdAt: v.createdAt, chars: v.text.length }; }) }];
    },
    'DELETE /api/drafts/versions': function (body, route) {
      var list = listOf(route);
      if (!list) return [404, { error: 'not_found' }];
      s.versions[param(route, 'id')] = list.slice(0, 1);
      return [200, { deleted: list.length - 1 }];
    },
    'GET /api/drafts/version': function (body, route) {
      var v = (listOf(route) || []).filter(function (x) { return x.id === param(route, 'version'); })[0];
      return v ? [200, { version: JSON.parse(JSON.stringify(v)) }] : [404, { error: 'not_found' }];
    },
    'DELETE /api/drafts/version': function (body, route) {
      var list = listOf(route) || [];
      var at = list.map(function (x) { return x.id; }).indexOf(param(route, 'version'));
      if (at === -1) return [404, { error: 'not_found' }];
      if (at === 0) return [409, { error: 'current_version' }];
      list.splice(at, 1);
      return [200, { deleted: 1 }];
    },
    'GET /api/shelves': function () { return [200, JSON.parse(JSON.stringify(s.shelves))]; },
    'PUT /api/shelves': function (body) {
      if (body.base !== s.shelves.head) return [409, { error: 'conflict', head: s.shelves.head }];
      s.shelves = { shelves: body.shelves, head: 'sh' + s.next, updatedAt: s.clock };
      s.next += 1;
      return [200, { head: s.shelves.head, updatedAt: s.clock }];
    },
    'GET /api/settings/history': function () { return [200, { retentionDays: s.retentionDays }]; },
    'PUT /api/settings/history': function (body) {
      var days = body.retentionDays;
      if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= Drafts.RETENTION_MAX_DAYS)) return [400, { error: 'bad_retention' }];
      s.retentionDays = days;
      return [200, { retentionDays: days }];
    },
    'GET /api/settings/ai': function () { return [200, Object.assign({}, s.aiChoice)]; },
    'PUT /api/settings/ai': function (body) {
      if (AiChoice.PROVIDERS.indexOf(body.provider) === -1) return [400, { error: 'bad_provider' }];
      if (typeof body.model !== 'string' || body.model.length > 200) return [400, { error: 'bad_model' }];
      s.aiChoice = { provider: body.provider, model: body.model, endpoint: body.endpoint || '', apiVersion: body.apiVersion || '', updatedAt: s.clock };
      return [200, Object.assign({}, s.aiChoice)];
    },
    'GET /api/settings/goals': function () { return [200, JSON.parse(JSON.stringify(s.goals))]; },
    'PUT /api/settings/goals': function (body) {
      var goals = body.goals;
      if (!http.hasFields(goals, { optional: Goals.FIELDS })) return [400, { error: 'bad_goals' }];
      s.goals = { goals: JSON.parse(JSON.stringify(goals)), updatedAt: s.clock };
      return [200, JSON.parse(JSON.stringify(s.goals))];
    },
    'GET /api/writing-log': function () {
      var devices = Object.keys(s.writingLogs).map(function (k) { return s.writingLogs[k]; });
      return [200, JSON.parse(JSON.stringify({ devices: devices.sort(function (a, b) { return a.updatedAt - b.updatedAt; }) }))];
    },
    'PUT /api/writing-log': function (body) {
      var bad = !/^[A-Za-z0-9_-]{8,64}$/.test(body.device) ||
        !body.log || typeof body.log.days !== 'object' || typeof body.log.celebrated !== 'string';
      if (bad) return [400, { error: 'bad_log' }];
      s.next += 1;
      s.writingLogs[body.device] = { device: body.device, log: JSON.parse(JSON.stringify(body.log)), updatedAt: s.clock + s.next };
      return [200, JSON.parse(JSON.stringify(s.writingLogs[body.device]))];
    },
    'GET /api/ai-keys': function () {
      return [200, { keys: Object.keys(s.aiKeys).sort().map(function (p) { return { provider: p, savedAt: s.aiKeys[p].savedAt, tried: s.aiKeys[p].tried || 'ready' }; }) }];
    },
    'PUT /api/ai-keys': function (body) {
      if (AiKeys.PROVIDERS.indexOf(body.provider) === -1) return [400, { error: 'bad_provider' }];
      if (!/^[\x21-\x7e]{8,1000}$/.test(body.key)) return [400, { error: 'bad_key' }];
      s.aiKeys[body.provider] = { key: body.key, savedAt: s.clock, tried: s.tried };
      return [200, { key: { provider: body.provider, savedAt: s.clock, tried: s.tried } }];
    },
    'DELETE /api/ai-keys/key': function (body, route) {
      var provider = param(route, 'provider');
      if (!s.aiKeys[provider]) return [404, { error: 'not_found' }];
      delete s.aiKeys[provider];
      return [200, { deleted: true }];
    },
    'GET /api/readwise': function () {
      return [200, { readwise: Object.assign({}, s.readwise) }];
    },
    'PUT /api/readwise': function (body) {
      if (s.readwiseFails) return [s.readwiseFails[0], { error: s.readwiseFails[1] }];
      if (typeof body.token !== 'string' || !/^[\x21-\x7e]{8,200}$/.test(body.token)) return [400, { error: 'bad_token' }];
      if (s.readwiseTokens.indexOf(body.token) === -1) return [400, { error: 'readwise_refused' }];
      s.readwise = Object.assign({ connected: true, connectedAt: s.clock }, s.readwiseLibrary);
      return [200, { readwise: Object.assign({}, s.readwise) }];
    },
    'DELETE /api/readwise': function () {
      if (s.readwiseFails) return [s.readwiseFails[0], { error: s.readwiseFails[1] }];
      s.readwise = { connected: false };
      return [200, { readwise: { connected: false } }];
    },
    'GET /api/readwise/sources': function (body, route) {
      return readwiseRead(function () {
        var listed = s.readwiseBooks.map(function (b) { return { id: b.id, title: b.title, author: b.author, category: b.category, highlights: b.list.length || 1, url: b.url }; });
        return [200, readwiseSearch(listed, param(route, 'q') || '')];
      });
    },
    'GET /api/readwise/highlights': function (body, route) {
      return readwiseRead(function () {
        var book = s.readwiseBooks.filter(function (b) { return String(b.id) === param(route, 'source'); })[0];
        if (!book) return [404, { error: 'not_found' }];
        return [200, { source: { id: book.id, title: book.title, author: book.author, category: book.category, highlights: book.list.length, url: book.url }, highlights: book.list }];
      });
    },
    'POST /api/ai/relay': function (body) {
      if (!s.aiKeys[body.provider]) return [409, { error: 'no_key' }];
      return [200, typeof s.relayReply === 'function' ? s.relayReply(body) : s.relayReply];
    },
    'POST /api/invitations': function (body) {
      if (!s.user.admin) return [403, { error: 'admin_only' }];
      return [201, { id: 'inv-' + s.next, url: 'https://write-on.example/#invite=FAKE-' + s.next++, admin: body.admin === true, expiresAt: '2026-12-27T00:00:00.000Z' }];
    },
    'GET /api/pages': function () {
      var mine = { handle: s.pages.handle, name: s.pages.name, index: s.pages.index, typeface: s.pages.typeface, pages: s.pages.list.slice(), oldSlugs: s.pages.oldSlugs.slice() };
      if (s.pages.siteFor) mine.site = s.pages.handle ? siteOf(s.pages.handle) : null;
      if (s.pages.siteFor && !s.pages.handle) mine.siteFor = s.pages.siteFor;
      return [200, mine];
    },
    'PUT /api/pages/name': function (body) {
      if (!s.pages.handle) return [409, { error: 'no_handle' }];
      if (s.pages.nameFails) return [500, { error: 'server_error' }];
      s.pages.name = body.name;
      return [200, { name: body.name }];
    },
    'PUT /api/pages/typeface': function (body) {
      if (!s.pages.handle) return [409, { error: 'no_handle' }];
      if (s.pages.typefaceFails) return [500, { error: 'server_error' }];
      s.pages.typeface = body.typeface;
      return [200, { typeface: body.typeface }];
    },
    'PUT /api/pages/index': function (body) {
      if (!s.pages.handle) return [409, { error: 'no_handle' }];
      if (s.pages.indexFails) return [500, { error: 'server_error' }];
      s.pages.index = body.on;
      return [200, { index: body.on }];
    },
    'PUT /api/pages/handle': function (body) {
      if (body.handle === 'taken') return [409, { error: 'handle_taken' }];
      s.pages.handle = body.handle;
      s.pages.list.forEach(function (p) { p.path = '/@' + body.handle + '/' + p.slug; });
      return [200, s.pages.siteFor ? { handle: body.handle, site: siteOf(body.handle) } : { handle: body.handle }];
    },
    'PUT /api/pages/page': function (body, route) {
      var page = pageOf(param(route, 'draftId'));
      if (!page) return [404, { error: 'not_found' }];
      if (body.slug === 'taken') return [409, { error: 'slug_taken' }];
      // As the server does (ADR 0024): the address it had is an old one now, and the one it takes is old no longer.
      s.pages.oldSlugs = s.pages.oldSlugs.concat(page.slug === body.slug ? [] : [page.slug]).filter(function (slug) { return slug !== body.slug; });
      Object.assign(page, { slug: body.slug, path: '/@' + s.pages.handle + '/' + body.slug, hideFromSearch: body.hideFromSearch });
      return [200, { page: page }];
    },
    'POST /api/pages': function (body) {
      if (!s.pages.handle) return [409, { error: 'no_handle' }];
      var had = pageOf(body.draftId);
      // An old address is taken only by a publish that says so (Q5, ADR 0061 as amended); a page's own, never.
      var used = s.pages.list.map(function (p) { return p.slug; }).concat(body.takeOldSlug === true ? [] : s.pages.oldSlugs, 'taken');
      if (!had && used.indexOf(body.slug) !== -1) return [409, { error: 'slug_taken' }];
      if (!had) s.pages.oldSlugs = s.pages.oldSlugs.filter(function (slug) { return slug !== body.slug; });
      var page = had || { draftId: body.draftId, slug: body.slug, path: '/@' + s.pages.handle + '/' + body.slug, publishedAt: s.clock };
      Object.assign(page, { title: body.title, state: 'published', updatedAt: s.clock, html: body.html, hideFromSearch: Boolean(body.hideFromSearch) });
      if (!had) s.pages.list.push(page);
      return [had ? 200 : 201, s.pages.plainDrawings ? { page: page, plainDrawings: s.pages.plainDrawings } : { page: page }];
    },
    'DELETE /api/pages/page': function (body, route) {
      var page = pageOf(param(route, 'draftId'));
      if (!page) return [404, { error: 'not_found' }];
      Object.assign(page, { state: 'gone', html: '', title: '' });
      return [200, { page: page }];
    },
    'GET /api/account': function () {
      return [200, { user: s.user, passkeys: s.passkeys.slice(), recoveryCodesLeft: s.codesLeft }];
    },
    // Asking for a passkey again (ADR 0083): while `checkAgain` is on, the changes that need it are refused until one is used.
    'POST /api/auth/check/begin': function () { return begin('check', {}); },
    'POST /api/auth/check/finish': function (body) {
      if (!finish('check', body)) return EXPIRED;
      if (s.checkFails) return [403, { error: 'check_failed' }];
      s.checkAgain = false;
      return [200, { checked: true }];
    },
    'POST /api/auth/passkeys/begin': function (body) {
      if (s.checkAgain) return CHECK_AGAIN;
      if (String(body.label || '').length > 40) return [400, { error: 'bad_label' }];
      var begun = begin('add', { label: body.label || '' });
      begun[1].options.user = { id: 'dQ', name: s.user.name };
      return begun;
    },
    'POST /api/auth/passkeys/finish': function (body) {
      var added = finish('add', body);
      if (!added) return EXPIRED;
      s.passkeys.push({ id: 'cred-added-' + s.passkeys.length, label: added.label, createdAt: s.clock, usedAt: null, response: body.response });
      return [200, { passkeys: s.passkeys.length }];
    },
    'PUT /api/account/passkey': function (body, route) {
      var key = s.passkeys.filter(function (p) { return p.id === param(route, 'id'); })[0];
      if (!key) return [404, { error: 'not_found' }];
      if (body.label.length > 40) return [400, { error: 'bad_label' }];
      key.label = body.label;
      return [200, { passkey: { id: key.id, label: key.label } }];
    },
    'DELETE /api/account/passkey': function (body, route) {
      if (s.checkAgain) return CHECK_AGAIN;
      var left = s.passkeys.filter(function (p) { return p.id !== param(route, 'id'); });
      if (left.length === s.passkeys.length) return [404, { error: 'not_found' }];
      if (!left.length) return [409, { error: 'last_passkey' }];
      s.passkeys = left;
      return [200, { passkeys: left.length, signedOut: s.otherSessions || 0 }];
    },
    'POST /api/account/recovery-codes': function () {
      if (s.checkAgain) return CHECK_AGAIN;
      s.codesLeft = 10;
      return [200, { recoveryCodes: Array.from({ length: 10 }, function (_, i) { return 'FAKE-CODE-' + (1000 + i); }) }];
    },
    'POST /api/account/signout-everywhere': function () {
      s.user = null;
      return [200, { signedOut: 2 }];
    },
    'DELETE /api/account': function (body) {
      if (!body || body.confirm !== s.user.name) return [400, { error: 'confirm_required' }];
      if (s.checkAgain) return CHECK_AGAIN;
      if (s.onlyAdmin) return [409, { error: 'last_admin' }];
      s.user = null;
      s.deleted = true;
      s.drafts = {};
      s.versions = {};
      return [200, { deleted: true }];
    }
  };
  /** A writer's subdomain, as the server writes it around their @name. */
  function siteOf(name) {
    return s.pages.siteFor.before + name + s.pages.siteFor.after;
  }

  /** One of Readwise's two reads: refused while not connected, failing as `readwiseReadFails` says. */
  function readwiseRead(answer) {
    if (!s.readwise.connected) return [409, { error: 'not_connected' }];
    var fails = s.readwiseReadFails;
    if (fails) return [fails[0], { error: fails[1] }, fails[2] ? { 'Retry-After': String(fails[2]) } : {}];
    return answer();
  }
  s.fetch = function (route, init) {
    var key = init.method + ' ' + route.split('?')[0];
    var body = init.body ? JSON.parse(init.body) : undefined;
    s.calls.push({ key: key, route: route, body: body, headers: init.headers });
    if (s.down) return Promise.reject(new TypeError('Failed to fetch'));
    if (key === 'GET /api/health') return reply(200, { status: 'ok', version: '1' });
    if (key === 'GET /api/session') return reply(200, { user: s.user });
    if (key === 'POST /api/auth/signout') { s.user = null; return reply(200, { ok: true }); }
    if (!s.user && PUBLIC.indexOf(key) === -1) return reply(401, { error: 'not_signed_in' });
    // A save past the writer's limits (ADR 0085): `saveRefused` is [status, code, Retry-After].
    if (key === 'POST /api/drafts' && s.saveRefused) return reply(s.saveRefused[0], { error: s.saveRefused[1] }, s.saveRefused[2] ? { 'Retry-After': String(s.saveRefused[2]) } : {});
    var code = refused(key, body);
    var answer = code ? [400, { error: code }] : routes[key] ? routes[key](body, route) : [404, { error: 'not_found' }];
    if (s.readwiseSlow && /^GET \/api\/readwise\//.test(key)) return s.readwiseSlow.then(function () { return reply(answer[0], answer[1], answer[2]); });
    return reply(answer[0], answer[1], answer[2]);
  };
  s.texts = function () {
    return Object.keys(s.drafts).map(function (id) { return s.drafts[id].text; });
  };
  s.draftCalls = function () {
    return s.calls.filter(function (c) { return /drafts/.test(c.key); });
  };
  return s;
}

/**
 * Several accounts on one server, each a fakeServer of its own (`of[name]`), for a browser that more
 * than one person uses: `who` is the one signed in, or null. In the page a person signs in with the
 * recovery code CODE-<name>; `down` takes the whole server away.
 */
function fakeAccounts(names) {
  var a = { who: null, of: {}, down: false };
  var nobody = fakeServer(null);
  names.forEach(function (name) {
    a.of[name] = fakeServer({ id: 'id-' + name, name: name, admin: false });
    a.of[name].person = a.of[name].user;
    a.of[name].recoveryCode = 'CODE-' + name;
  });
  a.fetch = function (route, init) {
    var key = init.method + ' ' + route.split('?')[0];
    if (a.down) return Promise.reject(new TypeError('Failed to fetch'));
    if (key === 'POST /api/auth/recover') a.who = names.filter(function (n) { return JSON.parse(init.body).code === 'CODE-' + n; })[0] || null;
    var server = a.who ? a.of[a.who] : nobody;
    if (a.who) server.user = server.person;
    var answer = server.fetch(route, init);
    if (['POST /api/auth/signout', 'POST /api/account/signout-everywhere', 'DELETE /api/account'].indexOf(key) !== -1) a.who = null;
    return answer;
  };
  return a;
}

module.exports = { fakeServer: fakeServer, fakeAccounts: fakeAccounts };
