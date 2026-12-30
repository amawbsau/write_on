'use strict';

// Who may call main through the preload bridge, and with what (issue #129, docs/adr/0087).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var B = require('../electron/bridge-calls.js');

var APP = 'file:///opt/drafti.ng/resources/app.asar/write_on.html';
var PAGE = { url: APP + '#draft', parent: null };

function refused(channel, payload) { return B.refusal('writeon:' + channel, PAGE, payload, APP) !== null; }

test('every call the preload offers has a rule, main answers each, and there is no rule for another', function () {
  function channels(file, pattern) {
    var text = fs.readFileSync(path.join(__dirname, '..', 'electron', file), 'utf8');
    return Array.from(text.matchAll(pattern), function (m) { return m[1]; }).sort();
  }
  assert.deepEqual(channels('preload.js', /ipcRenderer\.invoke\('([^']+)'/g), B.CALLS.slice().sort());
  assert.deepEqual(channels('main.js', /answerPage\('([^']+)'/g), B.CALLS.slice().sort());
  assert.match(B.refusal('writeon:other', PAGE, undefined, APP), /no such call/);
  assert.match(B.refusal('toString', PAGE, undefined, APP), /no such call/);
});

test('only the app\'s own page is answered: not a frame in it, another page, or a frame that has gone', function () {
  assert.equal(B.refusal('writeon:about', PAGE, undefined, APP), null);
  [
    null, undefined,
    { url: APP, parent: PAGE },
    { url: 'about:srcdoc', parent: PAGE },
    { url: 'about:blank', parent: null },
    { url: 'https://example.com/write_on.html', parent: null },
    { url: 'file:///opt/other/write_on.html', parent: null }
  ].forEach(function (frame) {
    assert.match(B.refusal('writeon:about', frame, undefined, APP), /only to the app's own page/, JSON.stringify(frame && frame.url));
  });
});

test('each call takes what the page sends it', function () {
  [
    ['openFile', undefined], ['showInFolder', undefined], ['about', undefined],
    ['saveFile', { filePath: null, defaultName: 'a.md', content: '# A' }],
    ['saveFile', { filePath: '/home/a/a.md', content: '' }],
    ['exportFile', { format: 'docx', defaultName: 'a.docx', bytes: [80, 75] }],
    ['activeFile', null], ['activeFile', '/home/a/a.md'],
    ['aiRequest', { url: 'https://api.anthropic.com/v1/models', options: { method: 'GET', headers: { 'x-api-key': 'k' } } }],
    ['aiRequest', { url: 'https://a.example/', options: { method: 'PUT', headers: {}, body: undefined, bodyBase64: 'AAAA' } }],
    ['aiRequest', { url: 'https://a.example/', options: undefined }],
    ['openExternal', 'https://example.com/'],
    ['writeClipboardText', ''], ['showNativeContextMenu', { x: 1.5, y: 2 }], ['showNativeContextMenu', undefined],
    ['addSpellWord', 'Writeonish'], ['setSpellcheck', false], ['setSpellLanguages', ['en-GB']], ['setMenu', []], ['setMenu', 'nothing'],
    ['windowAction', { action: 'print', payload: undefined }], ['windowAction', { action: 'goalProgress', payload: { fraction: null } }],
    ['windowAction', { action: 'openRecent', payload: { x: 12, y: 40 } }]
  ].forEach(function (row) { assert.equal(refused(row[0], row[1]), false, JSON.stringify(row)); });
});

test('and nothing else: another type, a field it doesn\'t name, an action or a method there is not', function () {
  [
    ['openFile', '/etc/hostname'], ['showInFolder', '/etc/hostname'],
    ['saveFile', undefined], ['saveFile', 'text'], ['saveFile', []], ['saveFile', { content: 7 }], ['saveFile', { filePath: ['a.md'] }], ['saveFile', { content: '', mode: 511 }],
    ['exportFile', { bytes: 'PK' }], ['activeFile', 7],
    ['aiRequest', undefined], ['aiRequest', { url: 7 }], ['aiRequest', { url: 'https://a.example/', options: { redirect: 'follow' } }],
    ['aiRequest', { url: 'https://a.example/', options: { method: 'CONNECT' } }], ['aiRequest', { url: 'https://a.example/', options: { headers: ['a'] } }],
    ['aiRequest', { url: 'https://a.example/', options: { headers: { a: 1 } } }], ['aiRequest', { url: 'https://a.example/', options: { headers: { Host: 'b.example' } } }],
    ['aiRequest', { url: 'https://a.example/', options: { headers: { 'Transfer-Encoding': 'chunked' } } }], ['aiRequest', { url: 'https://a.example/', options: { body: {} } }],
    ['openExternal', { url: 'https://example.com/' }], ['writeClipboardText', {}],
    // Posting was cut (docs/CUT.md): main has no such call.
    ['httpRequest', { url: 'https://blog.example/', options: undefined }], ['startLinkedinOAuth', { authUrl: 'https://www.linkedin.com/oauth/' }],
    ['showNativeContextMenu', { x: 'left' }], ['showNativeContextMenu', { misspelledWord: 'teh' }],
    ['addSpellWord', undefined], ['setSpellcheck', 'yes'], ['setSpellLanguages', 'en-GB'], ['setSpellLanguages', [7]],
    ['windowAction', undefined], ['windowAction', { action: 'openDevTools' }], ['windowAction', { action: 'print', payload: 'now' }], ['windowAction', { action: 'print', toString: 1 }]
  ].forEach(function (row) { assert.equal(refused(row[0], row[1]), true, JSON.stringify(row)); });
});
