'use strict';

// The AI choice API over HTTP, against a running server (issue #23, W11; docs/adr/0016): a
// signed-in person's chosen AI provider and model, kept with the account so every signed-in device
// follows it. Never a key. In the export, deleted with the account. The "security:" tests: one
// person never reads or changes another's choice, changes need this origin and X-Write-On, and no
// key is ever accepted or stored by these routes.
var test = require('node:test');
var assert = require('node:assert/strict');
var h = require('./helpers/server.js');

var call = h.call;

test('signed out, the AI choice answers 401', async function () {
  var s = await h.server();
  try {
    assert.equal((await call(s, 'GET', '/api/settings/ai')).status, 401);
    var put = await call(s, 'PUT', '/api/settings/ai', { provider: 'anthropic', model: '' });
    assert.equal(put.status, 401);
    assert.deepEqual(put.json, { error: 'not_signed_in' });
  } finally { await s.running.close(); }
});

test('a writer keeps a provider and model, reads them back and changes them', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var none = await call(s, 'GET', '/api/settings/ai', undefined, { cookie: c });
    assert.equal(none.status, 200);
    assert.equal(none.headers['cache-control'], 'no-store');
    assert.deepEqual(none.json, { provider: null, model: null, endpoint: null, apiVersion: null, updatedAt: null });
    var saved = await call(s, 'PUT', '/api/settings/ai', { provider: 'anthropic', model: 'claude-sonnet-5-5' }, { cookie: c });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.provider, 'anthropic');
    assert.equal(saved.json.model, 'claude-sonnet-5-5');
    assert.equal(typeof saved.json.updatedAt, 'number');
    assert.deepEqual((await call(s, 'GET', '/api/settings/ai', undefined, { cookie: c })).json, saved.json);
    var off = await call(s, 'PUT', '/api/settings/ai', { provider: 'none', model: '' }, { cookie: c });
    assert.equal(off.json.provider, 'none');
    assert.equal(off.json.model, '');
    assert.deepEqual((await call(s, 'GET', '/api/settings/ai', undefined, { cookie: c })).json, off.json);
  } finally { await s.running.close(); }
});

test('only the hosted page\'s providers and a short model are kept: Ollama and anything else is refused', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var bad = [
      [{ provider: 'ollama', model: '' }, 'bad_provider'],
      [{ provider: 'Anthropic', model: '' }, 'bad_provider'],
      [{ model: '' }, 'bad_provider'],
      [{ provider: 'openai', model: 'm'.repeat(201) }, 'bad_model'],
      [{ provider: 'openai', model: 4 }, 'bad_model'],
      [{ provider: 'openai' }, 'bad_model']
    ];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await call(s, 'PUT', '/api/settings/ai', bad[i][0], { cookie: c });
      assert.equal(res.status, 400, JSON.stringify(bad[i][0]));
      assert.deepEqual(res.json, { error: bad[i][1] });
    }
    assert.equal((await call(s, 'PUT', '/api/settings/ai', { provider: 'gemini', model: 'm'.repeat(200) }, { cookie: c })).status, 200);
    assert.equal((await call(s, 'GET', '/api/settings/ai', undefined, { cookie: c })).json.provider, 'gemini');
  } finally { await s.running.close(); }
});

test('the AI choice is in the export and deleted with the account', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.equal(exported.json.aiChoice, null, 'none kept, none exported');
    await call(s, 'PUT', '/api/settings/ai', { provider: 'openai', model: 'gpt-5' }, { cookie: people.bo });
    exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.equal(exported.json.aiChoice.provider, 'openai');
    assert.equal(exported.json.aiChoice.model, 'gpt-5');
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: people.bo })).status, 200);
    var store = require('../lib/db.js').openDatabase(s.dbFile);
    try {
      assert.equal(store.prepare('SELECT COUNT(*) AS n FROM ai_choice').get().n, 0);
    } finally { store.close(); }
  } finally { await s.running.close(); }
});

test('changes are limited per person: past the limit, 429 with Retry-After', async function () {
  var s = await h.server({ limits: { aiChoice: { max: 2, windowMs: 60000 } } });
  try {
    var people = await h.twoPeople(s);
    var body = { provider: 'anthropic', model: '' };
    assert.equal((await call(s, 'PUT', '/api/settings/ai', body, { cookie: people.bo })).status, 200);
    assert.equal((await call(s, 'PUT', '/api/settings/ai', body, { cookie: people.bo })).status, 200);
    var third = await call(s, 'PUT', '/api/settings/ai', body, { cookie: people.bo });
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal((await call(s, 'PUT', '/api/settings/ai', body, { cookie: people.ada })).status, 200, 'another person has their own limit');
    assert.equal((await call(s, 'GET', '/api/settings/ai', undefined, { cookie: people.bo })).status, 200, 'reading isn\'t limited');
  } finally { await s.running.close(); }
});

test('security: one person never reads or changes another\'s AI choice', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await call(s, 'PUT', '/api/settings/ai', { provider: 'anthropic', model: 'a' }, { cookie: people.ada });
    assert.equal((await call(s, 'GET', '/api/settings/ai', undefined, { cookie: people.bo })).json.provider, null);
    await call(s, 'PUT', '/api/settings/ai', { provider: 'gemini', model: 'b' }, { cookie: people.bo });
    var ada = (await call(s, 'GET', '/api/settings/ai', undefined, { cookie: people.ada })).json;
    assert.equal(ada.provider, 'anthropic');
    assert.equal(ada.model, 'a');
  } finally { await s.running.close(); }
});

test('security: a change without this origin and X-Write-On is refused and changes nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var attempts = [{ crossSite: true }, { crossSite: true, headers: { Origin: 'https://evil.example', 'X-Write-On': '1' } }, { crossSite: true, headers: { Origin: h.ORIGIN } }];
    for (var i = 0; i < attempts.length; i += 1) {
      var res = await call(s, 'PUT', '/api/settings/ai', { provider: 'openai', model: '' }, Object.assign({ cookie: c }, attempts[i]));
      assert.equal(res.status, 403);
    }
    assert.equal((await call(s, 'GET', '/api/settings/ai', undefined, { cookie: c })).json.provider, null);
  } finally { await s.running.close(); }
});

test('security: the AI choice never takes or keeps a key', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var key = 'sk-ant-' + require('node:crypto').randomBytes(16).toString('hex');
    var res = await call(s, 'PUT', '/api/settings/ai', { provider: 'anthropic', model: '', apiKey: key }, { cookie: c });
    assert.equal(res.status, 400);
    assert.deepEqual(res.json, { error: 'bad_choice' });
    assert.equal((await call(s, 'GET', '/api/settings/ai', undefined, { cookie: c })).json.provider, null);
    var raw = require('node:fs').readFileSync(s.dbFile).toString('latin1');
    assert.equal(raw.indexOf(key), -1);
    assert.equal(s.lines.join('\n').indexOf(key), -1);
  } finally { await s.running.close(); }
});
