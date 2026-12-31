'use strict';

// Settings in one place (stream #188, slice 2): what a setting is and its default, how a stored
// copy is read, and what is never stored — the credentials, one list (CLAUDE.md, Boundaries).
var test = require('node:test');
var assert = require('node:assert/strict');
var Settings = require('../src/settings.js');

function withEveryCredential() {
  var s = Settings.defaults();
  s.apiKey = 'sk-secret';
  s.ghost.adminApiKey = 'ghost-secret';
  s.linkedin.clientSecret = 'li-secret';
  s.linkedin.accessToken = 'li-token';
  return s;
}

function valueAt(s, path) {
  return path.split('.').reduce(function (at, key) { return at && at[key]; }, s);
}

test('the credentials are the AI key, the Ghost admin key and the LinkedIn secret and token', function () {
  assert.deepEqual(Settings.CREDENTIALS, ['apiKey', 'ghost.adminApiKey', 'linkedin.clientSecret', 'linkedin.accessToken']);
});

test('the defaults name every credential, blank', function () {
  Settings.CREDENTIALS.forEach(function (path) {
    assert.equal(valueAt(Settings.defaults(), path), '', path);
  });
});

test('the defaults are the check-in look by the device\'s light or dark (ADR 0095), and the rest as the app has always started', function () {
  var d = Settings.defaults();
  assert.equal(d.theme, 'system');
  assert.equal(d.font, 'sans');
  assert.equal(d.fontSize, 19);
  assert.equal(d.ghostOpacity, 58);
  assert.equal(d.provider, 'none');
  assert.equal(d.baseUrl, 'http://localhost:11434');
  assert.deepEqual(d.chainRestDays, [0, 6]);
  assert.equal(d.reviewNotes, 'tidy');
  assert.equal(d.reviewPen, 'red');
  assert.equal(Settings.DEFAULT_GHOST_OPACITY, 58);
  // ADR 0049: never backed up, the browser not yet asked; typewriter scrolling on, dimming off.
  assert.deepEqual(d.backup, { at: 0, changedDays: [], nudgedOn: '', persistAsked: false });
  assert.equal(d.typewriter, true);
  // ADR 0068: all but the paragraph dims until the choice is used; the bar rests; a line is medium.
  assert.equal(d.focusDim, 'paragraph');
  assert.equal(d.focusDimChosen, false);
  assert.equal(d.restBar, true);
  assert.equal(d.lineLength, 'medium');
});

test('each call gives fresh defaults, and DEFAULTS cannot be changed', function () {
  var a = Settings.defaults();
  a.ghost.siteUrl = 'https://changed.example';
  a.customDictionary.push('word');
  assert.equal(Settings.defaults().ghost.siteUrl, '');
  assert.deepEqual(Settings.defaults().customDictionary, []);
  assert.ok(Object.isFrozen(Settings.DEFAULTS));
  assert.ok(Object.isFrozen(Settings.DEFAULTS.ghost));
  assert.deepEqual(Settings.defaults(), JSON.parse(JSON.stringify(Settings.DEFAULTS)));
});

test('withoutCredentials blanks each credential and leaves the settings given alone', function () {
  var s = withEveryCredential();
  var safe = Settings.withoutCredentials(s);
  Settings.CREDENTIALS.forEach(function (path) {
    assert.equal(valueAt(safe, path), '', path);
  });
  assert.equal(s.apiKey, 'sk-secret');
  assert.equal(s.ghost.adminApiKey, 'ghost-secret');
  assert.notEqual(safe.ghost, s.ghost);
});

test('withoutCredentials keeps everything else', function () {
  var s = withEveryCredential();
  s.ghost.siteUrl = 'https://blog.example';
  s.linkedin.clientId = 'client-1';
  s.theme = 'dark';
  var safe = Settings.withoutCredentials(s);
  assert.equal(safe.ghost.siteUrl, 'https://blog.example');
  assert.equal(safe.linkedin.clientId, 'client-1');
  assert.equal(safe.theme, 'dark');
});

test('withoutCredentials adds no Ghost or LinkedIn settings that were not there, as before', function () {
  assert.deepEqual(Settings.withoutCredentials({ theme: 'dark', apiKey: 'k' }), { theme: 'dark', apiKey: '' });
  assert.deepEqual(Settings.withoutCredentials({ ghost: 'not an object' }), { ghost: 'not an object', apiKey: '' });
});

test('forStorage holds no credential, and copes with nothing', function () {
  var raw = JSON.stringify(Settings.forStorage(withEveryCredential()));
  ['sk-secret', 'ghost-secret', 'li-secret', 'li-token'].forEach(function (secret) {
    assert.equal(raw.indexOf(secret), -1, secret);
  });
  assert.deepEqual(Settings.forStorage(null), { apiKey: '' });
  assert.deepEqual(Settings.forStorage(undefined), { apiKey: '' });
});

test('stored reads no credential, even one an old copy kept', function () {
  var read = Settings.stored(withEveryCredential(), Settings.defaults());
  Settings.CREDENTIALS.forEach(function (path) {
    assert.equal(valueAt(read, path), '', path);
  });
});

test("stored round-trips today's stored settings unchanged, key order included", function () {
  var s = Settings.defaults();
  s.theme = 'gwilym-dark';
  s.fontSize = 22;
  s.highContrast = true;
  s.ghostOpacity = 40;
  s.customDictionary = ['drafti.ng'];
  s.ghost.siteUrl = 'https://blog.example';
  s.linkedin.clientId = 'client-1';
  s.linkedin.authorName = 'A. Writer';
  s.linkedinContacts = [{ name: 'Sam', urn: 'urn:li:person:1' }];
  s.skimView = true;
  s.someLaterSetting = 'kept';
  var raw = JSON.stringify(Settings.forStorage(s));
  var again = JSON.stringify(Settings.forStorage(Settings.stored(JSON.parse(raw), Settings.defaults())));
  assert.equal(again, raw);
});

test('stored fills what an old copy lacks from the settings it is read over', function () {
  var base = Settings.defaults();
  base.ghost.proxyUrl = 'https://proxy.example';
  var read = Settings.stored({ theme: 'dark', ghost: { siteUrl: 'https://blog.example' } }, base);
  assert.equal(read.theme, 'dark');
  assert.equal(read.font, 'sans');
  assert.deepEqual(read.ghost, { siteUrl: 'https://blog.example', adminApiKey: '', proxyUrl: 'https://proxy.example' });
  assert.deepEqual(read.linkedin, base.linkedin);
  assert.notEqual(read.linkedin, base.linkedin);
  assert.equal(base.theme, 'system');
});

test('stored keeps the contacts only when the copy holds a list', function () {
  var base = Settings.defaults();
  base.linkedinContacts = [{ name: 'Kept' }];
  assert.deepEqual(Settings.stored({ linkedinContacts: 'x' }, base).linkedinContacts, [{ name: 'Kept' }]);
  assert.deepEqual(Settings.stored({ linkedinContacts: [] }, base).linkedinContacts, []);
});

test('stored puts back the default for a switch, the ghost text or the dictionary of the wrong kind', function () {
  var read = Settings.stored({
    smartTypography: 'yes',
    spellcheck: null,
    highContrast: 1,
    ghostOpacity: 'lots',
    customDictionary: 'word',
    skimView: 'true'
  }, Settings.defaults());
  assert.equal(read.smartTypography, true);
  assert.equal(read.spellcheck, true);
  assert.equal(read.highContrast, false);
  assert.equal(read.ghostOpacity, 58);
  assert.deepEqual(read.customDictionary, []);
  assert.equal(read.skimView, false);
});

test('stored keeps switches turned off and a ghost opacity given as text', function () {
  var read = Settings.stored({ smartTypography: false, spellcheck: false, ghostOpacity: '70' }, Settings.defaults());
  assert.equal(read.smartTypography, false);
  assert.equal(read.spellcheck, false);
  assert.equal(read.ghostOpacity, '70');
});

test('stored treats a Ghost or LinkedIn setting that is not an object as missing', function () {
  var base = Settings.defaults();
  var read = Settings.stored({ ghost: 'x', linkedin: ['y'] }, base);
  assert.deepEqual(read.ghost, base.ghost);
  assert.deepEqual(read.linkedin, base.linkedin);
});

test('stored of something that is not settings is the settings it is read over', function () {
  var base = Settings.defaults();
  base.theme = 'dark';
  [null, undefined, 'text', 3, ['a']].forEach(function (raw) {
    assert.deepEqual(Settings.stored(raw, base), base);
  });
});

test('stored over nothing reads over the defaults', function () {
  assert.deepEqual(Settings.stored({ theme: 'dark' }).theme, 'dark');
  assert.equal(Settings.stored({ theme: 'dark' }).font, 'sans');
});
