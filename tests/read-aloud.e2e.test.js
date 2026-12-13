'use strict';

// Read aloud that leaves a list (writing help, item 7, issue #22), in jsdom. jsdom has no
// speechSynthesis, so a stub stands in for it: it lists two on-device voices and a network one,
// and records what it is asked to say. Settings and the Ear Pass bar offer the on-device voices
// only, and the choice is kept as a setting; Read from here starts at the caret's paragraph; the
// stumbles marked while listening stay in the Lab, with Show me, until the sentence is rewritten.
// The Ear Pass as it was (Read aloud, Pause, speed, Stumble, Stop) keeps working beside them.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TEXTS = [
  ['h2', 'Harbour'],
  ['p', 'The boats came in late. Nobody waited for them.'],
  ['p', 'The thing which was the thing was the thing. It was clunky.'],
  ['p', 'Morning came. The gulls were loud.']
];

function draft(texts) {
  return {
    id: 'doc-a', title: 'Harbour', updatedAt: 2, overflow: [], meta: {},
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function stubSpeech(win, voices) {
  var said = [];
  var listeners = [];
  win.SpeechSynthesisUtterance = function (text) { this.text = text; };
  win.speechSynthesis = {
    voices: voices,
    getVoices: function () { return this.voices; },
    speak: function (u) { said.push(u); },
    cancel: function () {},
    addEventListener: function (name, fn) { if (name === 'voiceschanged') listeners.push(fn); }
  };
  win.__said = said;
  win.__voicesChanged = function (next) {
    win.speechSynthesis.voices = next;
    listeners.forEach(function (fn) { fn(); });
  };
}

var VOICES = [
  { name: 'Google UK English Female', lang: 'en-GB', localService: false, default: false, voiceURI: 'google-uk' },
  { name: 'Samantha', lang: 'en-US', localService: true, default: false, voiceURI: 'samantha' },
  { name: 'Daniel', lang: 'en-GB', localService: true, default: true, voiceURI: 'daniel' }
];

function open(voices, settings) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(TEXTS)] }) };
  if (settings) storage.writeon_settings_v1 = JSON.stringify(settings);
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      stubSpeech(win, voices === undefined ? VOICES : voices);
    },
    storage: storage
  });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function options(select) {
  return Array.prototype.map.call(select.options, function (o) { return o.value + '=' + o.textContent; });
}

function choose(ctx, id, value) {
  var select = byId(ctx, id);
  select.value = value;
  select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function lastSaid(ctx) {
  return ctx.win.__said[ctx.win.__said.length - 1];
}

function stumbleCards(ctx) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="stumbles"]'));
}

function readFromHere(ctx) {
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.readFromHere'; })[0]);
}

function button(card, label) {
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

test('Settings offers the on-device voices only, and the voice chosen is kept and spoken with', async function () {
  var ctx = open();
  var select = byId(ctx, 'settingReadAloudVoice');
  assert.deepEqual(options(select), ['=Automatic (the device’s own default)', 'daniel=Daniel (en-GB)', 'samantha=Samantha (en-US)']);
  assert.equal(select.value, '');
  choose(ctx, 'settingReadAloudVoice', 'samantha');
  assert.equal(ctx.App.getState().settings.readAloudVoice, 'samantha');
  assert.equal(JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1')).readAloudVoice, 'samantha', 'kept as a setting');

  byId(ctx, 'earPassBtn').click();
  assert.equal(lastSaid(ctx).voice.name, 'Samantha');
  assert.equal(lastSaid(ctx).text, 'Harbour');
  assert.equal(byId(ctx, 'earVoiceSelect').value, 'samantha', 'the bar shows the same voice');

  choose(ctx, 'earVoiceSelect', 'daniel');
  assert.equal(ctx.App.getState().settings.readAloudVoice, 'daniel', 'a change in the bar is kept too');
  assert.equal(select.value, 'daniel', 'and shown in Settings');
  assert.equal(lastSaid(ctx).voice.name, 'Daniel', 'the sentence is read again in the new voice');
  byId(ctx, 'earStopBtn').click();
  await appDom.closeApp(ctx.dom);
});

test('automatic speaks with the device’s default voice, never a network one; a kept voice is shown on opening', async function () {
  var ctx = open(undefined, { readAloudVoice: 'samantha' });
  assert.equal(byId(ctx, 'settingReadAloudVoice').value, 'samantha', 'the kept choice is shown');
  choose(ctx, 'settingReadAloudVoice', '');
  byId(ctx, 'earPassBtn').click();
  assert.equal(lastSaid(ctx).voice.name, 'Daniel');
  byId(ctx, 'earStopBtn').click();
  await appDom.closeApp(ctx.dom);
});

test('voices that arrive late are offered when they come; with none on the device, the browser speaks as before', async function () {
  var ctx = open([]);
  assert.deepEqual(options(byId(ctx, 'settingReadAloudVoice')), ['=Automatic (the device’s own default)']);
  byId(ctx, 'earPassBtn').click();
  assert.equal(lastSaid(ctx).voice, undefined, 'no voice set: the browser’s own, as the Ear Pass always did');
  byId(ctx, 'earStopBtn').click();
  ctx.win.__voicesChanged(VOICES);
  assert.equal(byId(ctx, 'settingReadAloudVoice').options.length, 3);
  assert.equal(byId(ctx, 'earVoiceSelect').options.length, 3);
  await appDom.closeApp(ctx.dom);
});

test('Read from here starts at the caret’s paragraph; Read aloud still starts at the top', async function () {
  var ctx = open();
  ctx.App.getState().activeBlockId = 'b3';
  byId(ctx, 'toolsMenuBtn').click();
  byId(ctx, 'readFromHereBtn').click();
  assert.ok(byId(ctx, 'toolsMenu').classList.contains('wo-hidden'), 'choosing closes the menu');
  assert.equal(lastSaid(ctx).text, 'Morning came.');
  assert.equal(byId(ctx, 'earPassStatus').textContent, 'Reading aloud (6 / 7)');
  byId(ctx, 'earStopBtn').click();

  ctx.App.getDoc().blocks[2].ghosted = true;
  ctx.App.getState().activeBlockId = 'b2';
  readFromHere(ctx);
  assert.equal(lastSaid(ctx).text, 'Morning came.', 'from a ghosted paragraph, which is never read: the next one');
  byId(ctx, 'earStopBtn').click();

  byId(ctx, 'earPassBtn').click();
  assert.equal(lastSaid(ctx).text, 'Harbour', 'Read aloud starts at the top, as it always did');
  byId(ctx, 'earStopBtn').click();
  await appDom.closeApp(ctx.dom);
});

test('a stumble marked while listening stays in the Lab with Show me, until the sentence is rewritten', async function () {
  var ctx = open();
  ctx.App.getState().activeBlockId = 'b2';
  readFromHere(ctx);
  assert.equal(lastSaid(ctx).text, 'The thing which was the thing was the thing.');
  byId(ctx, 'earStumbleBtn').click();
  assert.equal(byId(ctx, 'earStumbleCount').textContent, '1 stumble');
  assert.ok(byId(ctx, 'editorContainer').querySelector('.wo-ear-stumble-badge'), 'the Ear! badge as before');
  byId(ctx, 'earStopBtn').click();

  var cards = stumbleCards(ctx);
  assert.equal(cards.length, 1, 'kept after the pass ends');
  assert.match(cards[0].textContent, /You stumbled here when it was read aloud: “The thing which was the thing was the thing\.”/);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('.wo-lens-stumbles'), 'its lens is in the legend');
  ctx.doc.querySelectorAll('.wo-block.is-pulse').forEach(function (b) { b.classList.remove('is-pulse'); });
  button(cards[0], 'Show me').click();
  var pulsed = Array.prototype.map.call(ctx.doc.querySelectorAll('.wo-block.is-pulse'), function (b) { return b.getAttribute('data-block-id'); });
  assert.deepEqual(pulsed, ['b2'], 'Show me goes to the paragraph');

  byId(ctx, 'earPassBtn').click();
  byId(ctx, 'earStopBtn').click();
  assert.equal(stumbleCards(ctx).length, 1, 'a new pass keeps the list');

  ctx.App.getDoc().blocks[2].variants[0] = 'Better now. It was clunky.';
  ctx.App.switchDraft('doc-a');
  assert.equal(stumbleCards(ctx).length, 0, 'the sentence rewritten: the stumble goes');
  await appDom.closeApp(ctx.dom);
});
