'use strict';

// What the page stores of the settings (stream #188, slice 2; src/settings.js), in jsdom on the
// built page: the settings stored today come back from a reload byte for byte, a stored
// credential is never read back or stored again, and Forget credentials blanks every one.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var KEY = 'writeon_settings_v1';

function open(storage) {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  return { dom: dom, win: dom.window, doc: dom.window.document, state: dom.window.WriteOnApp.getState() };
}

async function storedAfterBoot(storage) {
  var ctx = open(storage);
  var raw = ctx.win.localStorage.getItem(KEY);
  await appDom.closeApp(ctx.dom);
  return raw;
}

test('a fresh page stores the defaults, with no credential', async function () {
  var stored = JSON.parse(await storedAfterBoot());
  assert.equal(stored.theme, 'light');
  assert.equal(stored.ghostOpacity, 58);
  assert.equal(stored.apiKey, '');
  assert.equal(stored.ghost.adminApiKey, '');
  assert.equal(stored.linkedin.clientSecret, '');
  assert.equal(stored.linkedin.accessToken, '');
});

test("today's stored settings come back from a reload unchanged, byte for byte", async function () {
  var settings = JSON.parse(await storedAfterBoot());
  settings.theme = 'gwilym-dark';
  settings.font = 'alegreya';
  settings.fontSize = 22;
  settings.highContrast = true;
  settings.smartTypography = false;
  settings.ghostOpacity = 40;
  settings.customDictionary = ['Write_On'];
  settings.provider = 'openai';
  settings.model = 'gpt-test';
  settings.ghost.siteUrl = 'https://blog.example';
  settings.linkedin.clientId = 'client-1';
  settings.linkedin.authorName = 'A. Writer';
  settings.linkedinContacts = [{ name: 'Sam', urn: 'urn:li:person:1' }];
  settings.dailyGoal = 500;
  settings.goalBar = true;
  settings.skimView = true;
  settings.reviewNotes = 'hand';
  var raw = JSON.stringify(settings);
  assert.equal(await storedAfterBoot({ [KEY]: raw }), raw);
});

test('a credential an old copy stored is not read, and is stored blank', async function () {
  var settings = JSON.parse(await storedAfterBoot());
  settings.apiKey = 'sk-secret';
  settings.ghost.adminApiKey = 'ghost-secret';
  settings.linkedin.clientSecret = 'li-secret';
  settings.linkedin.accessToken = 'li-token';
  var ctx = open({ [KEY]: JSON.stringify(settings) });
  assert.equal(ctx.state.settings.apiKey, '');
  assert.equal(ctx.state.settings.ghost.adminApiKey, '');
  assert.equal(ctx.state.settings.linkedin.clientSecret, '');
  assert.equal(ctx.state.settings.linkedin.accessToken, '');
  var raw = ctx.win.localStorage.getItem(KEY);
  ['sk-secret', 'ghost-secret', 'li-secret', 'li-token'].forEach(function (secret) {
    assert.equal(raw.indexOf(secret), -1, secret);
  });
  await appDom.closeApp(ctx.dom);
});

test('a key typed this session is used but never stored, and Forget credentials blanks every one', async function () {
  var ctx = open();
  ctx.state.settings.apiKey = 'sk-secret';
  ctx.state.settings.ghost.adminApiKey = 'ghost-secret';
  ctx.state.settings.linkedin.clientSecret = 'li-secret';
  ctx.state.settings.linkedin.accessToken = 'li-token';
  ctx.state.settings.ghost.siteUrl = 'https://blog.example';
  ctx.doc.getElementById('settingsBtn').click();
  ctx.doc.getElementById('settingHighContrast').click();
  var raw = ctx.win.localStorage.getItem(KEY);
  assert.equal(JSON.parse(raw).highContrast, true);
  ['sk-secret', 'ghost-secret', 'li-secret', 'li-token'].forEach(function (secret) {
    assert.equal(raw.indexOf(secret), -1, secret);
  });
  assert.equal(ctx.state.settings.apiKey, 'sk-secret', 'kept for this session');

  ctx.doc.getElementById('forgetCredentialsBtn').click();
  assert.equal(ctx.state.settings.apiKey, '');
  assert.equal(ctx.state.settings.ghost.adminApiKey, '');
  assert.equal(ctx.state.settings.linkedin.clientSecret, '');
  assert.equal(ctx.state.settings.linkedin.accessToken, '');
  assert.equal(ctx.state.settings.ghost.siteUrl, 'https://blog.example', 'the rest is kept');
  assert.equal(ctx.doc.getElementById('settingApiKey').value, '');
  await appDom.closeApp(ctx.dom);
});
