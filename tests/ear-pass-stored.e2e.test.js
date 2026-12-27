'use strict';

// Read aloud (stream #188, app-split step 6 part 21: src/ear-pass-ui.js): what a voice, a speed and
// a stumble store, byte for byte; the cues in order with speech, without it and with no voices;
// play, pause, stop, reading from here; and that its timer and the speech stop. Written on the code
// as it stood in app.js, before the move. What stops a pass by itself (another draft, Source, the
// Board, Time-Lapse, Esc), and what it does when the words change under it, came after (ear-stops).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var VOICES = [
  { name: 'Network', lang: 'en-GB', localService: false, default: false, voiceURI: 'net' },
  { name: 'Samantha', lang: 'en-US', localService: true, default: false, voiceURI: 'samantha' },
  { name: 'Daniel', lang: 'en-GB', localService: true, default: true, voiceURI: 'daniel' }
];

var SENTENCES = ['Harbour', 'The boats came in late.', 'Nobody waited for them.', 'Morning came.'];

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function drafts() {
  return [
    { id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 3, overflow: [], meta: {}, blocks: [block('b0', 'h2', 'Harbour'), block('b1', 'p', SENTENCES[1] + ' ' + SENTENCES[2]), block('b2', 'p', SENTENCES[3])] },
    { id: 'doc-b', title: 'Other', createdAt: 1, updatedAt: 2, overflow: [], meta: {}, blocks: [block('c0', 'p', 'Another draft entirely.')] }
  ];
}

/** The pass's own timers, held: told by what they run. `fire` runs the one waiting. */
function holdCueTimers(win) {
  var waiting = new Map();
  var next = 1e6;
  var realSet = win.setTimeout.bind(win);
  var realClear = win.clearTimeout.bind(win);
  win.setTimeout = function (fn, ms) {
    if (typeof fn !== 'function' || !/earState/.test(String(fn))) return realSet.apply(null, arguments);
    next += 1;
    waiting.set(next, { fn: fn, ms: ms });
    return next;
  };
  win.clearTimeout = function (id) {
    if (!waiting.delete(id)) realClear(id);
  };
  return {
    delays: function () { return Array.from(waiting.values(), function (t) { return t.ms; }); },
    fire: function () {
      var first = waiting.entries().next().value;
      assert.ok(first, 'a cue is waiting');
      waiting.delete(first[0]);
      first[1].fn();
    }
  };
}

function stubSpeech(win, voices, throws) {
  var said = [];
  var log = [];
  win.SpeechSynthesisUtterance = function (text) { this.text = text; };
  win.speechSynthesis = {
    getVoices: function () { return voices; },
    speak: function (u) {
      if (throws) throw new Error('cannot speak');
      said.push(u);
      log.push('speak ' + u.text);
    },
    cancel: function () { log.push('cancel'); },
    addEventListener: function () {}
  };
  return { said: said, log: log };
}

/** options.voices: the device's voices; null for a browser that can't speak. */
async function open(options) {
  var opts = options || {};
  var seen = {};
  var ctx = appDom.open({
    drafts: drafts(),
    settings: opts.settings,
    beforeParse: function (win) {
      seen.timers = holdCueTimers(win);
      if (opts.voices !== null) seen.speech = stubSpeech(win, opts.voices || VOICES, opts.throws);
    }
  });
  ctx.timers = seen.timers;
  ctx.speech = seen.speech;
  await appDom.settle(ctx);
  return ctx;
}

function stored(ctx, key) { return ctx.win.localStorage.getItem(appDom.KEYS[key]); }
function text(ctx, id) { return byId(ctx, id).textContent; }
function toast(ctx) { return text(ctx, 'toastContainer'); }
function lastSaid(ctx) { return ctx.speech.said[ctx.speech.said.length - 1]; }
function marked(ctx) { return Array.from(ctx.doc.querySelectorAll('.wo-ear-active'), function (n) { return n.textContent; }); }
function badges(ctx) { return Array.from(ctx.doc.querySelectorAll('.wo-ear-stumble-badge'), function (n) { return n.closest('.wo-block').getAttribute('data-block-id'); }); }
function barShown(ctx) { return appDom.shown(ctx, 'earPassBar'); }

function change(ctx, id, value) {
  var select = byId(ctx, id);
  select.value = value;
  select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function key(ctx, target, name, more) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: name, bubbles: true, cancelable: true }, more));
  target.dispatchEvent(ev);
  return ev;
}

function status(ctx) {
  return [text(ctx, 'earPassStatus'), text(ctx, 'earPlayPauseBtn'), text(ctx, 'earStumbleCount')];
}

test('a voice chosen in either picker is the only thing stored; a speed stores nothing', async function () {
  var ctx = await open();
  byId(ctx, 'earPassBtn').click();
  byId(ctx, 'earStopBtn').click();
  change(ctx, 'settingReadAloudVoice', 'daniel');
  await appDom.settle(ctx);
  var before = stored(ctx, 'settings');
  var draftsBefore = stored(ctx, 'docs');

  change(ctx, 'settingReadAloudVoice', 'samantha');
  await appDom.settle(ctx);
  assert.equal(stored(ctx, 'settings'), JSON.stringify(Object.assign(JSON.parse(before), { readAloudVoice: 'samantha' })));
  assert.equal(byId(ctx, 'earVoiceSelect').value, 'samantha');

  change(ctx, 'earVoiceSelect', '');
  await appDom.settle(ctx);
  assert.equal(stored(ctx, 'settings'), JSON.stringify(Object.assign(JSON.parse(before), { readAloudVoice: '' })));
  assert.equal(byId(ctx, 'settingReadAloudVoice').value, '');

  var kept = stored(ctx, 'settings');
  change(ctx, 'earSpeedSelect', '1.15');
  await appDom.settle(ctx);
  assert.equal(stored(ctx, 'settings'), kept);
  assert.equal(stored(ctx, 'docs'), draftsBefore);
});

test('the cues are read in order, each marked on the page, to the end', async function () {
  var ctx = await open();
  byId(ctx, 'earPassBtn').click();
  assert.equal(toast(ctx), '');
  assert.equal(barShown(ctx), true);
  assert.equal(byId(ctx, 'earPassBtn').classList.contains('is-active'), true);
  SENTENCES.forEach(function (sentence, i) {
    assert.equal(lastSaid(ctx).text, sentence);
    assert.equal(lastSaid(ctx).rate, 1);
    assert.equal(lastSaid(ctx).voice.name, 'Daniel');
    assert.deepEqual(status(ctx), ['Reading aloud (' + (i + 1) + ' / 4)', 'Pause', '0 stumbles']);
    assert.deepEqual(marked(ctx), [sentence]);
    assert.equal(ctx.timers.delays().length, 1);
    lastSaid(ctx).onend();
  });
  assert.equal(barShown(ctx), false);
  assert.deepEqual(marked(ctx), []);
  assert.deepEqual(ctx.timers.delays(), []);
  assert.match(toast(ctx), /Ear Pass complete$/);
  assert.equal(ctx.speech.log[ctx.speech.log.length - 1], 'cancel');
  assert.equal(ctx.App.getState().earState.active, false);
});

test('each cue cancels the speech before it speaks, and waits 2.2 s past its estimate', async function () {
  var ctx = await open();
  change(ctx, 'earSpeedSelect', '1.15');
  ctx.speech.log.length = 0;
  byId(ctx, 'earPassBtn').click();
  assert.equal(lastSaid(ctx).rate, 1.15);
  assert.deepEqual(ctx.timers.delays(), [900 + 2200]);
  ctx.timers.fire();
  assert.deepEqual(ctx.speech.log, ['cancel', 'cancel', 'speak Harbour', 'cancel', 'speak ' + SENTENCES[1]]);
  assert.deepEqual(ctx.timers.delays(), [Math.round(5 * 340 / 1.15) + 2200]);
});

test('where the browser cannot speak, or speaking fails, the timer alone steps through the cues', async function () {
  for (var options of [{ voices: null }, { throws: true }]) {
    var ctx = await open(options);
    byId(ctx, 'earPassBtn').click();
    assert.deepEqual(ctx.timers.delays(), [900]);
    SENTENCES.forEach(function (sentence, i) {
      assert.deepEqual(marked(ctx), [sentence]);
      assert.equal(text(ctx, 'earPassStatus'), 'Reading aloud (' + (i + 1) + ' / 4)');
      ctx.timers.fire();
    });
    assert.equal(barShown(ctx), false);
    assert.match(toast(ctx), /Ear Pass complete$/);
  }
});

test('with no voices on the device, no voice is set', async function () {
  var ctx = await open({ voices: [] });
  byId(ctx, 'earPassBtn').click();
  assert.equal(lastSaid(ctx).text, 'Harbour');
  assert.equal(lastSaid(ctx).voice, undefined);
  assert.equal(byId(ctx, 'earVoiceSelect').options.length, 1);
  byId(ctx, 'earStopBtn').click();
});

test('pause holds the cue and stops the timer and the speech; resume reads it again; a speed or voice chosen reads it again only while playing', async function () {
  var ctx = await open();
  byId(ctx, 'earPassBtn').click();
  ctx.timers.fire();
  var spoken = ctx.speech.said.length;
  byId(ctx, 'earPlayPauseBtn').click();
  assert.deepEqual(status(ctx), ['Paused (2 / 4)', 'Resume', '0 stumbles']);
  assert.deepEqual(ctx.timers.delays(), []);
  assert.equal(ctx.speech.log[ctx.speech.log.length - 1], 'cancel');
  lastSaid(ctx).onend();
  change(ctx, 'earSpeedSelect', '1.3');
  change(ctx, 'earVoiceSelect', 'samantha');
  assert.equal(ctx.speech.said.length, spoken);

  assert.equal(ctx.App.toggleEarPlayPause(), true);
  assert.equal(lastSaid(ctx).text, SENTENCES[1]);
  assert.equal(lastSaid(ctx).rate, 1.3);
  assert.equal(lastSaid(ctx).voice.name, 'Samantha');
  change(ctx, 'earSpeedSelect', '0.9');
  assert.equal(lastSaid(ctx).rate, 0.9);
  assert.equal(ctx.speech.said.length, spoken + 2);
  assert.equal(ctx.timers.delays().length, 1);
  assert.equal(ctx.App.toggleEarPlayPause(), false);
  byId(ctx, 'earStopBtn').click();
});

test('Stop, the top bar’s button and the More sheet’s end the pass, its timer and its speech', async function () {
  var ctx = await open();
  var stops = [
    function () { byId(ctx, 'earStopBtn').click(); },
    function () { byId(ctx, 'earPassBtn').click(); },
    function () { byId(ctx, 'mobileEarBtn').click(); },
    function () { ctx.App.stopEarPass(); }
  ];
  stops.forEach(function (stop) {
    byId(ctx, 'mobileEarBtn').click();
    assert.equal(barShown(ctx), true);
    var u = lastSaid(ctx);
    ctx.speech.log.length = 0;
    stop();
    assert.equal(barShown(ctx), false);
    assert.deepEqual(marked(ctx), []);
    assert.deepEqual(ctx.timers.delays(), []);
    assert.deepEqual(ctx.speech.log, ['cancel']);
    u.onend();
    assert.deepEqual(ctx.speech.log, ['cancel'], 'a late end of speech reads nothing more');
  });
  assert.equal(ctx.App.toggleEarPlayPause(), false);
  assert.equal(ctx.App.dropEarStumble(), false);
  assert.doesNotMatch(toast(ctx), /Ear Pass complete/);
});

test('reading from here starts at the caret’s paragraph, and says so when there is nothing to read', async function () {
  var ctx = await open();
  ctx.App.getState().activeBlockId = 'b2';
  assert.equal(ctx.App.readFromHere(), true);
  assert.equal(lastSaid(ctx).text, 'Morning came.');
  assert.equal(text(ctx, 'earPassStatus'), 'Reading aloud (4 / 4)');
  byId(ctx, 'earStopBtn').click();

  ctx.App.getDoc().blocks[2].ghosted = true;
  assert.equal(ctx.App.readFromHere(), false);
  assert.match(toast(ctx), /Nothing to read aloud from here/);
  assert.equal(barShown(ctx), false);

  ctx.App.getDoc().blocks.forEach(function (b) { b.ghosted = true; });
  assert.equal(ctx.App.startEarPass(), false);
  assert.match(toast(ctx), /Nothing active to read aloud/);
  assert.deepEqual(ctx.timers.delays(), []);
});

test('a stumble, marked by the button or Space, is kept for the session alone: nothing is stored', async function () {
  var ctx = await open();
  byId(ctx, 'earPassBtn').click();
  ctx.timers.fire();
  await appDom.settle(ctx);
  var draftsBefore = stored(ctx, 'docs');
  var settingsBefore = stored(ctx, 'settings');

  byId(ctx, 'earStumbleBtn').click();
  assert.match(toast(ctx), /Dropped stumble tick — click Ear! badge later to open takes/);
  assert.equal(key(ctx, ctx.doc.body, ' ').defaultPrevented, true);
  assert.deepEqual(status(ctx), ['Reading aloud (2 / 4)', 'Pause', '1 stumble']);
  assert.deepEqual(badges(ctx), ['b1']);
  ctx.timers.fire();
  assert.equal(ctx.App.dropEarStumble(), true);
  assert.equal(text(ctx, 'earStumbleCount'), '2 stumbles');
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.App.getState().earState.stumbles)), [
    { blockId: 'b1', sentenceIndex: 0, text: SENTENCES[1] },
    { blockId: 'b1', sentenceIndex: 1, text: SENTENCES[2] }
  ]);
  assert.deepEqual(Object.keys(ctx.App.getState().keptStumbles), ['doc-a']);

  byId(ctx, 'earSpeedSelect').focus();
  assert.equal(key(ctx, byId(ctx, 'earSpeedSelect'), ' ').defaultPrevented, false, 'a field’s Space is its own');
  byId(ctx, 'earSpeedSelect').blur();

  ctx.doc.querySelector('.wo-ear-stumble-badge').click();
  assert.ok(ctx.App.getState().altTarget, 'the badge opens the paragraph’s takes');

  while (ctx.App.getState().earState.active) ctx.timers.fire();
  assert.match(toast(ctx), /Ear Pass complete \(2 stumble ticks marked\)/);
  assert.deepEqual(badges(ctx), ['b1'], 'the badge stays after the pass');
  await appDom.settle(ctx);
  assert.equal(stored(ctx, 'docs'), draftsBefore);
  assert.equal(stored(ctx, 'settings'), settingsBefore);
});

/** The pass is over: no bar, no mark, no timer, the speech cancelled, and nothing said about it. */
function assertStopped(ctx, how) {
  assert.equal(ctx.App.getState().earState.active, false, how);
  assert.equal(barShown(ctx), false, how);
  assert.equal(byId(ctx, 'earPassBtn').classList.contains('is-active'), false, how);
  assert.deepEqual(marked(ctx), [], how);
  assert.deepEqual(ctx.timers.delays(), [], how);
  assert.equal(ctx.speech.log[ctx.speech.log.length - 1], 'cancel', how);
  assert.doesNotMatch(toast(ctx), /Ear Pass complete/, how);
}

test('it stops whenever the draft it reads is no longer the one shown', async function () {
  var ways = {
    'another draft chosen': function (app) { app.switchDraft('doc-b'); },
    'a new draft': function (app) { app.createNewDraft(); },
    'a command opening another draft': function (app, ctx) {
      key(ctx, ctx.doc.body, 'k', { ctrlKey: true });
      var input = byId(ctx, 'paletteInput');
      input.value = 'Other';
      input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
      key(ctx, input, 'Enter');
    },
    'Source opened': function (app) { app.toggleSourceMode(); },
    'Time-Lapse opened': function (app) { app.openTimelapse(); },
    'the Board opened': function (app, ctx) { byId(ctx, 'boardBtn').click(); },
    'the page going': function (app, ctx) { ctx.win.dispatchEvent(new ctx.win.Event('pagehide')); }
  };
  for (var how of Object.keys(ways)) {
    var ctx = await open();
    byId(ctx, 'earPassBtn').click();
    var u = lastSaid(ctx);
    ways[how](ctx.App, ctx);
    assertStopped(ctx, how);
    u.onend();
    assert.equal(ctx.speech.said.length, 1, how);
  }
});

test('stumbles stay with the draft they were marked in, and another draft shows none of them', async function () {
  var ctx = await open();
  byId(ctx, 'earPassBtn').click();
  ctx.timers.fire();
  byId(ctx, 'earStumbleBtn').click();
  ctx.App.switchDraft('doc-b');
  assert.equal(ctx.App.dropEarStumble(), false);
  assert.deepEqual(Object.keys(ctx.App.getState().keptStumbles), ['doc-a']);
  assert.deepEqual(badges(ctx), []);
  ctx.App.switchDraft('doc-a');
  assert.deepEqual(badges(ctx), ['b1']);
});

test('started in Source or Time-Lapse, it reads the page, which it shows first', async function () {
  var ctx = await open();
  ctx.App.toggleSourceMode();
  assert.equal(ctx.App.startEarPass(), true);
  assert.equal(ctx.App.getState().sourceMode, false);
  assert.deepEqual(marked(ctx), ['Harbour']);
  ctx.App.stopEarPass();
  ctx.App.openTimelapse();
  assert.equal(ctx.App.startEarPass(), true);
  assert.equal(ctx.App.getState().timelapse, null);
  assert.equal(barShown(ctx), true);
  ctx.App.stopEarPass();
});

test('Esc stops it, after anything else there is for Esc to close', async function () {
  var ctx = await open();
  var closers = {
    'a menu': function () { byId(ctx, 'fileMenuBtn').click(); return ctx.doc.activeElement; },
    'the palette': function () { key(ctx, ctx.doc.body, 'k', { ctrlKey: true }); return byId(ctx, 'paletteInput'); },
    'the find bar': function () { byId(ctx, 'menuFind').click(); return byId(ctx, 'findInput'); }
  };
  byId(ctx, 'earPassBtn').click();
  Object.keys(closers).forEach(function (what) {
    key(ctx, closers[what](), 'Escape');
    assert.equal(barShown(ctx), true, what);
  });
  key(ctx, ctx.doc.body, 'Escape');
  assertStopped(ctx, 'Esc');
});

test('in focus mode, Esc stops it first, and leaves focus mode next', async function () {
  var ctx = await open({ settings: { chrome: 'minimal' } });
  byId(ctx, 'earPassBtn').click();
  key(ctx, ctx.doc.body, 'Escape');
  assertStopped(ctx, 'Esc');
  assert.equal(ctx.App.getState().settings.chrome, 'minimal');
  key(ctx, ctx.doc.body, 'Escape');
  assert.equal(ctx.App.getState().settings.chrome, 'full');
});

test('words edited and paragraphs deleted while it reads are read as they are now', async function () {
  var ctx = await open();
  byId(ctx, 'earPassBtn').click();
  ctx.App.getDoc().blocks[1].variants = ['The ships came in late. Nobody waited for them.'];
  ctx.timers.fire();
  assert.equal(lastSaid(ctx).text, 'The ships came in late.');
  ctx.App.getDoc().blocks.splice(1, 1);
  ctx.timers.fire();
  assert.equal(lastSaid(ctx).text, 'Morning came.');
  assert.equal(text(ctx, 'earPassStatus'), 'Reading aloud (2 / 2)');
  ctx.App.stopEarPass();
});

test('a pause, then the paragraph read deleted: it goes on with the next', async function () {
  var ctx = await open();
  byId(ctx, 'earPassBtn').click();
  ctx.timers.fire();
  byId(ctx, 'earPlayPauseBtn').click();
  ctx.App.getDoc().blocks.splice(1, 1);
  byId(ctx, 'earPlayPauseBtn').click();
  assert.equal(lastSaid(ctx).text, 'Morning came.');
  ctx.App.stopEarPass();
});
