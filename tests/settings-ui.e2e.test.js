'use strict';

// Settings (stream #188, app-split step 6 part 22: src/settings-ui.js) and the phone's bars
// (src/look-ui.js): what every control stores, one at a time, byte for byte, and sets on the page;
// what each field shows when Settings opens; that no credential is ever stored; the sections; another
// window's settings coming in; and the bars across 640 px. Written on the code as it stood in app.js,
// before the move. Opening Settings from the account, the damaged copies and Readwise is held by
// account.e2e, damaged.e2e and readwise-picker.e2e. PIN_SETTINGS=1 rewrites the fixture.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var sharedStorage = require('./helpers/shared-storage.js').sharedStorage;
var byId = appDom.byId;

var KEPT = path.join(__dirname, 'fixtures', 'settings-ui.json');

/** Today as the law a week stores it (src/law-week.js). Its start is the one thing kept that moves with the calendar. */
function today() {
  var d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(function (n) { return String(n).padStart(2, '0'); }).join('-');
}

/** `actual` is what was kept when this was written on the code before the move. */
function asKept(name, seen) {
  // wo-look-easing is on for a moment after a change of theme (tests/look-ease.journey.test.js): not a state.
  var actual = JSON.parse(JSON.stringify(seen).split(today()).join('<today>').split('wo-look-easing ').join(''));
  var kept = fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : {};
  if (process.env.PIN_SETTINGS) {
    kept[name] = actual;
    var lines = Object.keys(kept).map(function (key) { return JSON.stringify(key) + ': ' + JSON.stringify(kept[key]); });
    fs.writeFileSync(KEPT, '{\n' + lines.join(',\n') + '\n}\n');
  }
  assert.deepEqual(actual, kept[name], name);
}

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function draft() {
  return { id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, overflow: [], meta: {}, blocks: [block('b0', 'h1', 'Harbour'), block('b1', 'p', 'The boats -- "late" -- came in... again.')] };
}

/** A matchMedia that answers width queries by `media.width`, and says when the width changes. */
function fakeMedia(win, media) {
  return function (query) {
    var max = /max-width:\s*(\d+)px/.exec(query);
    var list = {
      get matches() { return max ? media.width <= Number(max[1]) : false; },
      addEventListener: function (type, fn) { if (max) media.listeners.push({ max: Number(max[1]), fn: fn, was: media.width <= Number(max[1]) }); },
      removeEventListener: function () {}
    };
    return list;
  };
}

function resize(ctx, width) {
  ctx.media.width = width;
  ctx.media.listeners.forEach(function (l) {
    var now = width <= l.max;
    if (now === l.was) return;
    l.was = now;
    l.fn({ matches: now });
  });
  Object.defineProperty(ctx.win, 'innerWidth', { value: width, configurable: true });
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
}

async function open(options) {
  var opts = options || {};
  var media = { width: opts.width || 1280, listeners: [] };
  var ctx = appDom.open(Object.assign({ drafts: [draft()] }, opts, {
    width: media.width,
    beforeParse: function (win) {
      win.matchMedia = fakeMedia(win, media);
      if (opts.beforeParse) opts.beforeParse(win);
    }
  }));
  ctx.media = media;
  ctx.state = ctx.App.getState();
  await appDom.settle(ctx);
  return ctx;
}

async function close(ctx) {
  await ctx.App.saveNow();
  await appDom.closeApp(ctx.dom);
}

function modal(ctx) { return byId(ctx, 'settingsModal'); }
function all(ctx, selector) { return Array.from(ctx.doc.querySelectorAll('#settingsModal ' + selector)); }
function nameOf(node) { return node.id || node.name + '=' + node.value; }

/** Everything the fields of Settings show. */
function fields(ctx) {
  var out = {};
  all(ctx, 'input, select, textarea').forEach(function (node) {
    out[nameOf(node)] = node.type === 'checkbox' || node.type === 'radio' ? node.checked : node.value;
  });
  ['settingFontSizeVal', 'settingGhostOpacityVal', 'aiModelLabel', 'aiAzureStatus', 'testAiStatus', 'settingsSectionName'].forEach(function (id) {
    out[id + ' text'] = byId(ctx, id).textContent;
  });
  out.modelPlaceholder = byId(ctx, 'settingModel').placeholder;
  out.versionPlaceholder = byId(ctx, 'settingAzureApiVersion').placeholder;
  out.models = Array.from(byId(ctx, 'settingModelSelect').options, function (o) { return o.value + '|' + o.textContent; });
  out.hidden = all(ctx, '.wo-hidden').map(function (n) { return n.id; }).filter(Boolean);
  out.face = modal(ctx).getAttribute('data-face');
  return out;
}

function attributes(node) {
  var out = {};
  Array.from(node.attributes).forEach(function (a) { if (a.name !== 'data-booted' && a.name !== 'style') out[a.name] = a.value; });
  return out;
}

/** What settings set on the page outside the modal. */
function page(ctx) {
  return {
    html: attributes(ctx.doc.documentElement),
    style: ctx.doc.documentElement.getAttribute('style'),
    body: ctx.doc.body.className,
    app: byId(ctx, 'appRoot').className,
    spell: byId(ctx, 'pageView').getAttribute('spellcheck'),
    words: Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-editable'), function (n) { return n.innerHTML; }),
    shown: ['goalBar', 'skimBar', 'lawWeekLine', 'startStarterBtn', 'chainCalendarBtn', 'sprintBtn'].map(function (id) {
      return byId(ctx, id) ? byId(ctx, id).className : null;
    })
  };
}

function toasts(ctx) {
  var out = Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent; });
  byId(ctx, 'toastContainer').textContent = '';
  return out;
}

function stored(ctx) { return ctx.win.localStorage.getItem(appDom.KEYS.settings); }

/** The keys of `now` whose value differs from `was`. */
function changed(was, now) {
  var out = {};
  Object.keys(now).forEach(function (k) { if (JSON.stringify(was[k]) !== JSON.stringify(now[k])) out[k] = now[k]; });
  return out;
}

/** A recorder: each call gives what changed since the last. */
function recorder(ctx) {
  var f = fields(ctx);
  var p = page(ctx);
  var s = stored(ctx);
  return function () {
    var nf = fields(ctx);
    var np = page(ctx);
    var ns = stored(ctx);
    var out = { fields: changed(f, nf), page: changed(p, np), toasts: toasts(ctx) };
    if (ns !== s) out.stored = ns;
    f = nf; p = np; s = ns;
    return out;
  };
}

function fire(ctx, node, type) { node.dispatchEvent(new ctx.win.Event(type, { bubbles: true })); }

function openSettings(ctx) { byId(ctx, 'settingsBtn').click(); }

function choose(ctx, id, value) {
  byId(ctx, id).value = value;
  fire(ctx, byId(ctx, id), 'change');
}

/** Change one control as a writer would, and say what that did: after typing, and after leaving it. */
function use(ctx, node, record) {
  var out = [];
  if (node.type === 'checkbox' || node.type === 'radio') {
    node.click();
    out.push(record());
  } else if (node.tagName === 'SELECT') {
    var other = Array.from(node.options).filter(function (o) { return o.value !== node.value; })[0];
    node.value = other ? other.value : node.value;
    fire(ctx, node, 'change');
    out.push(record());
  } else {
    node.value = node.type === 'range' ? (Number(node.value) >= Number(node.max) ? node.min : node.max) : node.type === 'number' ? '3' : ' first words\nmore words ';
    fire(ctx, node, 'input');
    out.push(record());
    fire(ctx, node, 'change');
    out.push(record());
  }
  return out;
}

var PANELS = ['appearance', 'writing', 'goals', 'checks', 'ai', 'publishing', 'connections', 'shortcuts', 'drafts', 'account'];

PANELS.forEach(function (panel) {
  test('every control of the ' + panel + ' section, one at a time', async function () {
    var ctx = await open();
    openSettings(ctx);
    byId(ctx, 'settingsTab-' + panel).click();
    var record = recorder(ctx);
    var names = all(ctx, '#settingsPanel-' + panel + ' input, #settingsPanel-' + panel + ' select, #settingsPanel-' + panel + ' textarea').map(nameOf);
    var out = {};
    names.forEach(function (name) {
      var node = all(ctx, 'input, select, textarea').filter(function (n) { return nameOf(n) === name; })[0];
      out[name] = use(ctx, node, record);
    });
    asKept('controls: ' + panel, out);
    await close(ctx);
  });
});

function fakeAi(answers) {
  return function () {
    var next = answers.shift();
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(next); }, text: function () { return Promise.resolve(JSON.stringify(next)); } });
  };
}

test('each AI provider: its rows, its models, a model chosen and typed, and the addresses', async function () {
  var ctx = await open();
  openSettings(ctx);
  var record = recorder(ctx);
  var out = {};
  ['anthropic', 'openai', 'gemini', 'azure', 'ollama', 'none', 'anthropic'].forEach(function (p, i) {
    choose(ctx, 'settingProvider', p);
    out[i + ' ' + p] = record();
  });
  var select = byId(ctx, 'settingModelSelect');
  select.value = select.options[1].value;
  fire(ctx, select, 'change');
  out.chosen = record();
  select.value = '__custom__';
  fire(ctx, select, 'change');
  out.custom = [record(), ctx.doc.activeElement.id];
  [['settingModel', ' my-model '], ['settingModel', select.options[0].value], ['settingModel', ''], ['settingApiKey', ' sk-test '], ['settingBaseUrl', ' http://here:1 ']].forEach(function (pair, i) {
    byId(ctx, pair[0]).value = pair[1];
    fire(ctx, byId(ctx, pair[0]), 'input');
    out['typed ' + i] = record();
  });
  choose(ctx, 'settingProvider', 'azure');
  record();
  [['settingAzureEndpoint', ' https://r.openai.azure.com '], ['settingModel', 'dep'], ['settingAzureApiVersion', ' 2025-01-01 ']].forEach(function (pair) {
    byId(ctx, pair[0]).value = pair[1];
    fire(ctx, byId(ctx, pair[0]), 'input');
    out['azure ' + pair[0]] = record();
  });
  asKept('providers', out);
  await close(ctx);
});

async function asked(ctx, id, record) {
  byId(ctx, id).click();
  var during = [byId(ctx, 'testAiStatus').textContent, byId(ctx, 'loadModelsBtn').disabled];
  await pause(60);
  var after = record();
  return [during, byId(ctx, 'testAiStatus').textContent, byId(ctx, 'loadModelsBtn').disabled, after];
}

test('Load models and Test connection: what each says, and what it sets', async function () {
  var answers = [];
  var ctx = await open({ beforeParse: function (win) { win.fetch = fakeAi(answers); } });
  openSettings(ctx);
  var record = recorder(ctx);
  var out = {};
  out.noProvider = await asked(ctx, 'loadModelsBtn', record);
  choose(ctx, 'settingProvider', 'openai');
  byId(ctx, 'settingApiKey').value = 'sk-test';
  fire(ctx, byId(ctx, 'settingApiKey'), 'input');
  record();
  answers.push({ data: [{ id: 'gpt-a' }, { id: 'gpt-mini-b' }] });
  out.firstTaken = await asked(ctx, 'loadModelsBtn', record);
  byId(ctx, 'settingModel').value = 'MINI';
  fire(ctx, byId(ctx, 'settingModel'), 'input');
  record();
  answers.push({ data: [{ id: 'gpt-a' }, { id: 'gpt-mini-b' }] });
  out.hintMatched = await asked(ctx, 'loadModelsBtn', record);
  byId(ctx, 'settingModel').value = 'nothing-like';
  fire(ctx, byId(ctx, 'settingModel'), 'input');
  record();
  answers.push({ data: [{ id: 'gpt-a' }] });
  out.hintKept = await asked(ctx, 'loadModelsBtn', record);
  answers.push({ data: [] });
  out.none = await asked(ctx, 'loadModelsBtn', record);
  answers.push(new Error('no line'));
  out.failed = await asked(ctx, 'loadModelsBtn', record);
  answers.push(new Error(''));
  out.failedSilently = await asked(ctx, 'loadModelsBtn', record);
  answers.push({ choices: [{ message: { content: '["plain","lucid"]' } }], model: 'gpt-answered' });
  out.tested = await asked(ctx, 'testAiBtn', record);
  answers.push({ choices: [{ message: { content: '["plain","lucid"]' } }] });
  out.testedSame = await asked(ctx, 'testAiBtn', record);
  answers.push(new Error('down'));
  out.testFailed = await asked(ctx, 'testAiBtn', record);
  answers.push(new Error(''));
  out.testFailedSilently = await asked(ctx, 'testAiBtn', record);
  openSettings(ctx);
  out.statusClearedOnOpening = byId(ctx, 'testAiStatus').textContent;
  asKept('ai buttons', out);
  await close(ctx);
});

test('the buttons of Settings: typography, forget, full screen, publish, back up, close and done', async function () {
  var ctx = await open({ settings: { apiKey: 'x', provider: 'openai' } });
  openSettings(ctx);
  var record = recorder(ctx);
  var out = {};
  byId(ctx, 'formatDraftTypographyBtn').click();
  out.typography = record();
  ['settingApiKey', 'blogApiKeyInput', 'liClientSecretInput', 'liAccessTokenInput'].forEach(function (id) { byId(ctx, id).value = 'secret'; });
  ctx.state.settings.apiKey = 'secret';
  byId(ctx, 'forgetCredentialsBtn').click();
  out.forgot = [record(), ['settingApiKey', 'blogApiKeyInput', 'liClientSecretInput', 'liAccessTokenInput'].map(function (id) { return byId(ctx, id).value; }), ctx.state.settings.apiKey];
  byId(ctx, 'closeSettingsBtn').click();
  out.closed = appDom.shown(ctx, 'settingsModal');
  openSettings(ctx);
  byId(ctx, 'saveSettingsBtn').click();
  out.done = appDom.shown(ctx, 'settingsModal');
  openSettings(ctx);
  byId(ctx, 'settingsPublishBtn').click();
  out.publish = [appDom.shown(ctx, 'settingsModal'), appDom.shown(ctx, 'publishModal')];
  byId(ctx, 'closePublishModalBtn').click();
  toasts(ctx);
  openSettings(ctx);
  byId(ctx, 'settingsBackupBtn').click();
  await pause(60);
  out.backup = [ctx.state.lastExport.kind, toasts(ctx).length];
  asKept('buttons', out);
  await close(ctx);
});

var CHANGED = {
  theme: 'dark', font: 'mono', highlight: 'highlighter', chrome: 'minimal', frameless: true, fontSize: 22, audio: true, highContrast: true, ghostOpacity: 75,
  smartTypography: false, spellcheck: false, provider: 'azure', model: 'my-deployment', baseUrl: 'http://here:2', azureEndpoint: 'https://r.openai.azure.com', azureApiVersion: '2025-02-02',
  typewriter: false, focusDim: 'sentence', snapshotKeepDays: 90, aiFeedbackOnly: true, aiSendShelves: true, skimView: true, reviewNotes: 'hand', reviewPen: 'blue',
  dailyGoal: 400, goalBar: true, goalConfetti: true, chainCalendar: true, chainRestDays: [1, 2], chainFreezes: 2, chainBy: 'week', chainWeekDays: 3, sprints: true, nudge: true, nudgeAfter: 120,
  milestones: true, weeklyRecap: true, leftOff: false, leftOffChosen: true, starter: true, lawWeek: true, restBar: false, lineLength: 'wide',
  phraseWatchList: ['at the end of the day'], phraseNeverCheck: ['very'], phraseListsOff: ['cliches'], jargonGlossary: [{ term: 'API', gloss: 'a doorway' }]
};

test('what each field shows when Settings opens, with the defaults and with everything changed', async function () {
  for (var pair of [['defaults', {}], ['changed', CHANGED]]) {
    var ctx = await open({ settings: pair[1] });
    openSettings(ctx);
    asKept('opened: ' + pair[0], fields(ctx));
    await close(ctx);
  }
});

test('the phone\'s More sheet opens Settings, on the list', async function () {
  var ctx = await open({ width: 384 });
  byId(ctx, 'mobileMoreBtn').click();
  byId(ctx, 'mobileSettingsBtn').click();
  assert.equal(appDom.shown(ctx, 'settingsModal'), true);
  assert.equal(modal(ctx).getAttribute('data-face'), 'list');
  byId(ctx, 'closeSettingsBtn').click();
  assert.equal(ctx.doc.activeElement.id, 'mobileMoreBtn');
  await close(ctx);
});

function where(ctx) {
  var on = modal(ctx).querySelector('[role="tab"][aria-selected="true"]');
  return [appDom.shown(ctx, 'settingsModal'), modal(ctx).getAttribute('data-face'), on && on.id, byId(ctx, 'settingsSectionName').textContent,
    ctx.doc.activeElement.id || ctx.doc.activeElement.tagName,
    all(ctx, '[role="tab"]').map(function (t) { return t.tabIndex; }).join(''),
    all(ctx, '[role="tabpanel"]:not(.wo-hidden)').map(function (p) { return p.id; }).join()];
}

function key(ctx, name, target) {
  (target || ctx.doc.activeElement).dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

[[1280, 'desktop'], [384, 'phone']].forEach(function (size) {
  test('the sections on a ' + size[1] + ': chosen, the arrows, Back and Esc, and a resize', async function () {
    var ctx = await open({ width: size[0] });
    var out = [];
    function step(name) { out.push([name].concat(where(ctx))); }
    openSettings(ctx);
    step('opened');
    byId(ctx, 'settingsTab-goals').focus();
    ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'End', 'Home', 'x'].forEach(function (k) { key(ctx, k); step(k); });
    byId(ctx, 'settingsTab-drafts').click();
    step('drafts clicked');
    byId(ctx, 'settingsSections').click();
    step('the list itself clicked');
    byId(ctx, 'settingsBackBtn').click();
    step('back');
    byId(ctx, 'settingsTab-writing').click();
    key(ctx, 'Escape');
    step('Esc in a section');
    key(ctx, 'Escape');
    step('Esc again');
    openSettings(ctx);
    step('opened again');
    var list = byId(ctx, 'settingsSections');
    Object.defineProperty(list, 'scrollWidth', { value: 900, configurable: true });
    Object.defineProperty(list, 'clientWidth', { value: 300, configurable: true });
    var tab = byId(ctx, 'settingsTab-drafts');
    Object.defineProperty(tab, 'offsetWidth', { value: 100, configurable: true });
    tab.getBoundingClientRect = function () { return { left: 700 - list.scrollLeft }; };
    list.getBoundingClientRect = function () { return { left: 0 }; };
    tab.click();
    step('drafts, the strip scrolls');
    out.push(list.scrollLeft);
    list.scrollLeft = 0;
    resize(ctx, size[0] === 384 ? 1280 : 384);
    step('resized');
    out.push(list.scrollLeft);
    key(ctx, 'Escape', ctx.doc.body);
    step('Esc after the resize');
    asKept('sections: ' + size[1], out);
    await close(ctx);
  });
});

function command(ctx, id) { ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0]); }

test('opened by a command, by a key and at a given setting', async function () {
  var ctx = await open({ width: 384 });
  var out = {};
  command(ctx, 'settings.open');
  out.settings = where(ctx);
  byId(ctx, 'closeSettingsBtn').click();
  command(ctx, 'help.shortcuts');
  out.shortcuts = where(ctx);
  out.list = byId(ctx, 'shortcutsList').innerHTML;
  byId(ctx, 'closeSettingsBtn').click();
  ctx.App.openGlossarySetting();
  out.glossary = where(ctx);
  asKept('commands', out);
  await close(ctx);
});

test('the damaged copies are drawn when Library & backup is chosen', async function () {
  var ctx = await open({ storage: { writeon_log_v1: 'x{' } });
  openSettings(ctx);
  await pause(60);
  byId(ctx, 'damagedList').textContent = '';
  byId(ctx, 'settingsTab-writing').click();
  await pause(60);
  assert.equal(byId(ctx, 'damagedList').children.length, 0);
  byId(ctx, 'settingsTab-drafts').click();
  await pause(60);
  assert.equal(byId(ctx, 'damagedList').children.length, 1);
  await close(ctx);
});

test('another window\'s settings come in while Settings is open', async function () {
  var shared = sharedStorage({});
  var idb = memoryIdb();
  function install(win) { shared.install(win); idb.install(win); }
  var a = await open({ beforeParse: install });
  var b = await open({ beforeParse: install });
  openSettings(a);
  var record = recorder(a);
  openSettings(b);
  choose(b, 'settingFont', 'mono');
  b.doc.querySelector('input[name="settingTheme"][value="dark"]').click();
  byId(b, 'settingPhraseWatchList').value = 'at this moment';
  fire(b, byId(b, 'settingPhraseWatchList'), 'change');
  await pause(100);
  var out = { followed: record() };
  byId(a, 'settingAudio').click();
  out.changedHere = record();
  openSettings(a);
  out.reopened = record();
  asKept('two windows', out);
  await close(a);
  await close(b);
});

var SECRETS = ['SECRET-AI', 'SECRET-GHOST', 'SECRET-LICLIENT', 'SECRET-LITOKEN'];
var FIELDS = ['settingApiKey', 'blogApiKeyInput', 'liClientSecretInput', 'liAccessTokenInput'];

['anthropic', 'openai', 'gemini', 'azure', 'ollama'].forEach(function (provider) {
  test('no key or token is ever stored, with ' + provider, async function () {
    var idb = memoryIdb();
    var bridged = [];
    var ctx = await open({ beforeParse: function (win) {
      idb.install(win);
      win.scriptableAPI = { saveState: function (kept) { bridged.push(JSON.stringify(kept)); return Promise.resolve(); }, openExternal: function () {} };
    } });
    async function none(when) {
      await ctx.App.saveNow();
      byId(ctx, 'settingsBackupBtn').click();
      await pause(40);
      var local = Object.keys(ctx.win.localStorage).map(function (k) { return ctx.win.localStorage.getItem(k); }).join('\n');
      var backup = Buffer.from(ctx.state.lastExport.data).toString('utf8');
      var places = { localStorage: local, indexedDb: JSON.stringify(Array.from(idb.data.entries())), bridge: bridged.join('\n'), backup: backup };
      Object.keys(places).forEach(function (place) {
        assert.ok(places[place].length > 0, place + ' was written');
        assert.doesNotMatch(places[place], /SECRET/, when + ': ' + place);
      });
    }
    function fill(values) {
      FIELDS.forEach(function (id, i) {
        byId(ctx, id).value = values[i];
        fire(ctx, byId(ctx, id), 'input');
        fire(ctx, byId(ctx, id), 'change');
      });
    }
    openSettings(ctx);
    choose(ctx, 'settingProvider', provider);
    for (var i = 0; i < FIELDS.length; i += 1) {
      var values = FIELDS.map(function (_, j) { return j <= i ? SECRETS[j] : ''; });
      fill(values);
      await none('filled ' + FIELDS[i]);
    }
    assert.equal(ctx.state.settings.apiKey, 'SECRET-AI');
    assert.equal(ctx.state.settings.linkedin.accessToken, 'SECRET-LITOKEN');
    assert.equal(ctx.state.settings.ghost.adminApiKey, 'SECRET-GHOST');
    fill(SECRETS.map(function (s) { return s + '-changed'; }));
    await none('changed');
    byId(ctx, 'settingFont').value = 'mono';
    fire(ctx, byId(ctx, 'settingFont'), 'change');
    await none('another setting');
    fill(['', '', '', '']);
    await none('cleared');
    fill(SECRETS);
    byId(ctx, 'forgetCredentialsBtn').click();
    await none('forgotten');
    await close(ctx);
  });
});

function bars(ctx) {
  return ['draftsMenuBtn', 'mobileMoreBtn'].map(function (id) {
    var node = byId(ctx, id);
    var next = node.nextElementSibling;
    return [node.parentNode.id || node.parentNode.className, next && (next.getAttribute('data-phone-slot') || next.id || next.className)];
  });
}

test('the phone\'s bars across 640 px, both ways', async function () {
  var out = {};
  var wide = await open();
  out.desktop = bars(wide);
  resize(wide, 640);
  out.at640 = bars(wide);
  resize(wide, 641);
  out.at641 = bars(wide);
  resize(wide, 384);
  resize(wide, 1280);
  out.back = bars(wide);
  await close(wide);
  var phone = await open({ width: 384 });
  out.bootOnPhone = bars(phone);
  resize(phone, 900);
  out.widened = bars(phone);
  resize(phone, 384);
  out.narrowed = bars(phone);
  await close(phone);
  asKept('phone bars', out);
});

test('without matchMedia the bars stay in the toolbar', async function () {
  var ctx = appDom.open({ drafts: [draft()], width: 384 });
  await appDom.settle(ctx);
  assert.equal(byId(ctx, 'draftsMenuBtn').closest('[data-phone-slot]'), null);
  asKept('no matchMedia', bars(ctx));
  await close(ctx);
});

test('a page without a control it may not have still opens Settings', async function () {
  var ctx = await open();
  ['settingHighContrast', 'settingGhostOpacityVal', 'settingSpellcheck', 'settingFramelessWindow'].forEach(function (id) { byId(ctx, id).remove(); });
  openSettings(ctx);
  assert.equal(appDom.shown(ctx, 'settingsModal'), true);
  byId(ctx, 'settingGhostOpacity').value = '40';
  fire(ctx, byId(ctx, 'settingGhostOpacity'), 'input');
  assert.equal(ctx.state.settings.ghostOpacity, 40);
  await close(ctx);
});

test('Test connection keeps the model the provider was really asked for, when a short name was typed', async function () {
  var answer = { choices: [{ message: { content: '["plain"]' } }] };
  var ctx = await open({ settings: { provider: 'openai', model: 'mini', apiKey: '' }, beforeParse: function (win) { win.fetch = function () { return fakeAi([answer])(); }; } });
  openSettings(ctx);
  byId(ctx, 'settingApiKey').value = 'sk-test';
  fire(ctx, byId(ctx, 'settingApiKey'), 'input');
  byId(ctx, 'testAiBtn').click();
  await pause(60);
  assert.equal(ctx.state.settings.model, 'gpt-4o-mini');
  assert.equal(byId(ctx, 'settingModel').value, 'gpt-4o-mini');
  assert.equal(byId(ctx, 'settingModelSelect').value, 'gpt-4o-mini');
  await close(ctx);
});
