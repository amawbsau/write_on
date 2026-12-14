'use strict';

// The starter, slice K6 of Keep writing (issue #26), in jsdom: off by default; with it on, the
// Starter button, Tools > Give me a starter… and the palette deal three cards on the page, never
// by themselves. Typing puts them away, and so does Esc. Picking a card opens its angle, first line
// and shape; a question card opens an answer box whose answer becomes a starter by rules. Use this,
// Title and first line, Keep for later and Deal again. Kept starters are on the device under a key
// of their own; an answer is kept only with its starter. Layout and focus are checked in Chromium
// (tests/keep-writing.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var STARTERS_KEY = 'writeon_starters_v1';
var HARBOUR = '# Harbour\n\nThe boats came in late, and nobody waited on the quay for them that night.\n';

function settle() {
  return new Promise(function (r) { setTimeout(r, 300); });
}

/** The app, with `random` for Math.random so that deals are known; the starter on with `on`. */
async function open(on, random) {
  var storage = on ? { writeon_settings_v1: JSON.stringify({ starter: true }) } : {};
  var dom = appDom.openApp({
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.Math.random = random || function () { return 0.1; };
    }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  await ctx.App.getState().recoveryReady;
  return ctx;
}

/** A blank draft opened, as New draft makes it. */
async function blankDraft(ctx) {
  ctx.App.createNewDraft();
  await settle();
  return ctx.App.getState().activeDocId;
}

/** Harbour, a draft with words, added and opened. */
async function harbourDraft(ctx) {
  var harbour = ctx.Core.parseWorkingMarkdown(HARBOUR, { title: 'Harbour' });
  ctx.App.getState().docs.unshift(harbour);
  ctx.App.switchDraft(harbour.id);
  await settle();
  return harbour.id;
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  var node = byId(ctx, id);
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
}

function cards(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#starterCards .wo-starter-card'));
}

/** The first dealt card from the built-in list or the time of year. */
function listedCard(ctx) {
  return cards(ctx).filter(function (c) { return /^[bs]-/.test(c.getAttribute('data-starter-id')); })[0];
}

function activeDoc(ctx) {
  var s = ctx.App.getState();
  return s.docs.filter(function (d) { return d.id === s.activeDocId; })[0];
}

function texts(doc) {
  return Array.prototype.map.call(doc.blocks, function (b) { return b.variants[b.activeVariant]; });
}

function press(ctx, target, key) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true });
  (target || ctx.doc).dispatchEvent(ev);
  return ev;
}

function typeInto(ctx, input, value) {
  input.value = value;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(STARTERS_KEY) || 'null');
}

function setSwitch(ctx, on) {
  var input = byId(ctx, 'settingStarter');
  input.checked = on;
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function paletteLabels(ctx, query) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
  ctx.doc.body.dispatchEvent(ev);
  typeInto(ctx, byId(ctx, 'paletteInput'), query);
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#paletteList [role="option"] .wo-palette-label'), function (n) { return n.textContent; });
}

test('off by default, in Settings > Goals & habits (DR6); off, there is no way in and nothing is dealt or kept', async function () {
  var ctx = await open(false);
  await blankDraft(ctx);
  var input = byId(ctx, 'settingStarter');
  assert.equal(input.checked, false);
  assert.ok(byId(ctx, 'settingsPanel-goals').contains(input), 'the switch is in Goals & habits');
  assert.equal(shown(ctx, 'starterBtn'), false);
  assert.ok(byId(ctx, 'menuStarter').classList.contains('wo-hidden'));
  assert.equal(shown(ctx, 'starterDeal'), false, 'never dealt by itself, not even on a blank draft');
  assert.equal(paletteLabels(ctx, 'starter').indexOf('Give me a starter…'), -1, 'not in the palette');
  assert.equal(ctx.win.localStorage.getItem(STARTERS_KEY), null);
  await appDom.closeApp(ctx.dom);
});

test('turned on, nothing appears until asked; the Starter button deals three cards on the page, the first focused', async function () {
  var ctx = await open(false);
  await blankDraft(ctx);
  setSwitch(ctx, true);
  assert.equal(JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1')).starter, true);
  assert.equal(shown(ctx, 'starterBtn'), true);
  assert.equal(byId(ctx, 'menuStarter').classList.contains('wo-hidden'), false);
  assert.equal(shown(ctx, 'starterDeal'), false, 'only when asked');

  byId(ctx, 'starterBtn').click();
  assert.equal(shown(ctx, 'starterDeal'), true);
  assert.ok(byId(ctx, 'pageView').contains(byId(ctx, 'starterDeal')), 'on the page');
  var dealt = cards(ctx);
  assert.equal(dealt.length, 3);
  assert.ok(dealt[2].classList.contains('is-question'), 'a question for you, last');
  assert.match(dealt[2].textContent, /A question for you/);
  assert.equal(ctx.doc.activeElement, dealt[0], 'the first card has the focus');
  dealt.forEach(function (c) { assert.equal(c.getAttribute('aria-pressed'), 'false'); });
  assert.equal(shown(ctx, 'starterDetail'), false, 'nothing picked yet');
  assert.equal(ctx.win.localStorage.getItem(STARTERS_KEY), null, 'dealing keeps nothing');
  await appDom.closeApp(ctx.dom);
});

test('Tools > Give me a starter… and the palette deal too; Deal again deals other cards', async function () {
  var n = 0;
  var draws = [0.1, 0.9, 0.9, 0.0, 0.0, 0.1, 0.9, 0.9, 0.0, 0.0];
  var ctx = await open(true, function () { var v = draws[n % draws.length]; n += 1; return v; });
  await blankDraft(ctx);
  byId(ctx, 'menuStarter').click();
  assert.equal(shown(ctx, 'starterDeal'), true);
  var first = cards(ctx).map(function (c) { return c.getAttribute('data-starter-id'); });
  byId(ctx, 'starterDealBtn').click();
  var again = cards(ctx).map(function (c) { return c.getAttribute('data-starter-id'); });
  assert.equal(again.length, 3);
  again.forEach(function (id) { assert.equal(first.indexOf(id), -1, id + ' is new'); });

  byId(ctx, 'starterCloseBtn').click();
  assert.equal(shown(ctx, 'starterDeal'), false);
  var labels = paletteLabels(ctx, 'starter');
  assert.ok(labels.indexOf('Give me a starter…') !== -1, 'in the palette while on');
  press(ctx, byId(ctx, 'paletteInput'), 'Enter');
  assert.equal(shown(ctx, 'starterDeal'), true, 'the palette deals');
  await appDom.closeApp(ctx.dom);
});

test('typing in the text puts the cards away, and so does Esc, the focus going back to the text', async function () {
  var ctx = await open(true);
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  var editable = ctx.doc.querySelector('#editorContainer .wo-block:last-child .wo-editable');
  editable.textContent = 'Once';
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  assert.equal(shown(ctx, 'starterDeal'), false, 'gone as soon as the author types');

  byId(ctx, 'starterBtn').click();
  assert.equal(shown(ctx, 'starterDeal'), true);
  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(shown(ctx, 'starterDeal'), false, 'Esc puts them away');
  assert.ok(ctx.doc.activeElement.closest('#editorContainer'), 'the focus is back in the text');

  byId(ctx, 'starterBtn').click();
  typeInto(ctx, byId(ctx, 'docTitleInput'), 'A title');
  assert.equal(shown(ctx, 'starterDeal'), false, 'typing a title puts them away too');
  await appDom.closeApp(ctx.dom);
});

test('picking a card opens its angle, a first line and a shape; Use this puts its title in a blank draft', async function () {
  var ctx = await open(true);
  await blankDraft(ctx);
  var draftsBefore = ctx.App.getState().docs.length;
  byId(ctx, 'starterBtn').click();
  var plain = listedCard(ctx);
  var id = plain.getAttribute('data-starter-id');
  var card = ctx.win.WriteOnStarter.BUILT_IN.concat(ctx.win.WriteOnStarter.SEASONS).filter(function (c) { return c.id === id; })[0];
  plain.click();
  assert.equal(plain.getAttribute('aria-pressed'), 'false', 'the old button is redrawn');
  assert.equal(ctx.doc.querySelector('[data-starter-id="' + id + '"]').getAttribute('aria-pressed'), 'true');
  assert.equal(ctx.doc.activeElement, ctx.doc.querySelector('[data-starter-id="' + id + '"]'), 'the picked card keeps the focus');
  assert.equal(shown(ctx, 'starterDetail'), true);
  assert.equal(shown(ctx, 'starterAnswerBox'), false);
  assert.equal(byId(ctx, 'starterLeadLabel').textContent, 'Angle');
  assert.equal(byId(ctx, 'starterLead').textContent, card.angle);
  assert.equal(byId(ctx, 'starterFirst').textContent, card.first);
  assert.equal(byId(ctx, 'starterShape').textContent, card.shape);

  byId(ctx, 'starterUseBtn').click();
  await settle();
  assert.equal(shown(ctx, 'starterDeal'), false, 'used, the cards go');
  var doc = activeDoc(ctx);
  assert.equal(ctx.App.getState().docs.length, draftsBefore, 'the blank draft is used, not a new one');
  assert.equal(doc.title, card.title);
  assert.deepEqual(texts(doc), [card.title, '']);
  assert.equal(byId(ctx, 'docTitleInput').value, card.title);
  assert.ok(ctx.doc.activeElement.closest('#editorContainer'), 'ready to write');
  await appDom.closeApp(ctx.dom);
});

test('Title and first line on a draft with words opens a new draft, the old one untouched', async function () {
  var ctx = await open(true);
  var harbour = await harbourDraft(ctx);
  var before = texts(activeDoc(ctx));
  var draftsBefore = ctx.App.getState().docs.length;
  byId(ctx, 'starterBtn').click();
  listedCard(ctx).click();
  var first = byId(ctx, 'starterFirst').textContent;
  byId(ctx, 'starterBothBtn').click();
  await settle();
  var s = ctx.App.getState();
  assert.equal(s.docs.length, draftsBefore + 1, 'a new draft');
  assert.notEqual(s.activeDocId, harbour);
  assert.deepEqual(texts(activeDoc(ctx))[1], first, 'its first line is in');
  var old = s.docs.filter(function (d) { return d.id === harbour; })[0];
  assert.deepEqual(texts(old), before, 'Harbour is as it was');
  await appDom.closeApp(ctx.dom);
});

test('a question card opens an answer box; the answer becomes a starter by rules, kept only if the starter is kept', async function () {
  var ctx = await open(true);
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  var q = cards(ctx)[2];
  var question = q.querySelector('.wo-starter-topic').textContent;
  q.click();
  assert.equal(shown(ctx, 'starterAnswerBox'), true);
  assert.equal(byId(ctx, 'starterQuestion').textContent, question);
  assert.equal(ctx.doc.activeElement.id, 'starterAnswer', 'the answer box has the focus');
  assert.ok(byId(ctx, 'starterAnswer').placeholder, 'an example answer shows');
  assert.match(byId(ctx, 'starterLeadLabel').textContent, /^Becomes \(/);
  assert.equal(shown(ctx, 'starterActions'), false, 'no actions until there is an answer');

  byId(ctx, 'starterTurnBtn').click();
  assert.equal(shown(ctx, 'starterActions'), false, 'a blank answer turns into nothing');

  typeInto(ctx, byId(ctx, 'starterAnswer'), 'That heat pumps are noisy');
  assert.equal(shown(ctx, 'starterDeal'), true, 'typing an answer does not put the cards away');
  press(ctx, byId(ctx, 'starterAnswer'), 'Enter');
  assert.equal(shown(ctx, 'starterActions'), true);
  assert.equal(shown(ctx, 'starterAnswerBox'), false);
  var made = byId(ctx, 'starterLead').textContent;
  assert.match(made, /heat pumps are noisy/);
  assert.equal(ctx.doc.activeElement.id, 'starterUseBtn');
  assert.equal(ctx.win.localStorage.getItem(STARTERS_KEY), null, 'the answer is not kept by itself');

  byId(ctx, 'starterKeepBtn').click();
  var book = stored(ctx);
  assert.equal(book.kept.length, 1);
  assert.equal(book.kept[0].title, made);
  assert.equal(book.kept[0].answer, 'That heat pumps are noisy');
  assert.equal(book.kept[0].question, question);
  assert.equal(byId(ctx, 'starterKeptBtn').textContent, 'Kept for later (1)');
  byId(ctx, 'starterKeepBtn').click();
  assert.equal(stored(ctx).kept.length, 1, 'kept once');

  byId(ctx, 'starterUseBtn').click();
  await settle();
  assert.equal(activeDoc(ctx).title, made);
  await appDom.closeApp(ctx.dom);
});

test('kept starters are listed under Kept for later, open with their actions, and delete', async function () {
  var ctx = await open(true);
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  listedCard(ctx).click();
  byId(ctx, 'starterKeepBtn').click();
  var keptTitle = stored(ctx).kept[0].title;
  byId(ctx, 'starterCloseBtn').click();

  byId(ctx, 'starterBtn').click();
  assert.equal(byId(ctx, 'starterKeptBtn').textContent, 'Kept for later (1)', 'kept across deals');
  assert.equal(shown(ctx, 'starterKeptList'), false);
  byId(ctx, 'starterKeptBtn').click();
  assert.equal(byId(ctx, 'starterKeptBtn').getAttribute('aria-expanded'), 'true');
  var row = byId(ctx, 'starterKeptList').querySelector('li');
  assert.match(row.textContent, new RegExp(keptTitle.slice(0, 10)));
  row.querySelector('[aria-label^="Open kept starter"]').click();
  assert.equal(shown(ctx, 'starterActions'), true);
  assert.equal(ctx.doc.activeElement.id, 'starterUseBtn');

  byId(ctx, 'starterKeptList').querySelector('[aria-label^="Delete kept starter"]').click();
  assert.deepEqual(stored(ctx).kept, []);
  assert.equal(byId(ctx, 'starterKeptBtn').textContent, 'Kept for later (0)');
  assert.equal(byId(ctx, 'starterKeptList').children.length, 0);
  byId(ctx, 'starterKeptBtn').click();
  assert.equal(byId(ctx, 'starterKeptBtn').getAttribute('aria-expanded'), 'false');
  await appDom.closeApp(ctx.dom);
});

test('an unfinished draft comes back as a card that opens it', async function () {
  var ctx = await open(true);
  var harbour = await harbourDraft(ctx);
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  var mine = cards(ctx).filter(function (c) { return /Your writing/.test(c.textContent); })[0];
  assert.ok(mine, 'the deal has the author’s own draft');
  assert.match(mine.textContent, /Finish “Harbour”/);
  mine.click();
  assert.equal(byId(ctx, 'starterUseBtn').textContent, 'Open the draft');
  assert.equal(shown(ctx, 'starterBothBtn'), false);
  byId(ctx, 'starterUseBtn').click();
  await settle();
  assert.equal(ctx.App.getState().activeDocId, harbour);
  await appDom.closeApp(ctx.dom);
});

test('turning it off puts the cards away and the ways in with them; a stored book that cannot be read is empty', async function () {
  var ctx = await open(true);
  await blankDraft(ctx);
  ctx.win.localStorage.setItem(STARTERS_KEY, '{not json');
  byId(ctx, 'starterBtn').click();
  assert.equal(byId(ctx, 'starterKeptBtn').textContent, 'Kept for later (0)');
  setSwitch(ctx, false);
  assert.equal(shown(ctx, 'starterDeal'), false);
  assert.equal(shown(ctx, 'starterBtn'), false);
  await appDom.closeApp(ctx.dom);
});

// K6b: the starter's other sources. A passage set aside in Overflow comes back as a card; with an
// AI key set, a fourth card asks AI for three more, only when clicked, sending none of the
// author's writing.

var SET_ASIDE_MD = '# Harbour\n\nThe boats came in late.\n\n<!-- overflow -->\n\nThe quay smelt of *diesel* and rope, and nobody waited.\n';

/** A provider reply with three starters, for a stubbed fetch. */
var AI_REPLY = JSON.stringify({
  choices: [{ message: { content: JSON.stringify([
    { title: 'The site visit', topic: 'What a site visit shows that drawings don’t.', why: 'A scene sells.', angle: 'One visit.', first: 'We walked in and saw it.', shape: 'Arrive → see → learn', kind: 'work' },
    { title: 'Slow tools', topic: 'Why slower tools make better work.', angle: 'Argue it.', first: 'Fast is overrated.', shape: 'Claim → case → doubt', kind: 'thinking' },
    { title: 'Morning walk', topic: 'Your walk to work, in ten lines.', angle: 'Ten lines.', first: 'It was still dark.', shape: 'Ten lines', kind: 'warm-up' }
  ]) } }]
});

/** The app's fetch stubbed: each request recorded in `sent`, answered by `reply` (a status and text). */
function stubFetch(ctx, reply) {
  var sent = [];
  ctx.win.fetch = async function (url, opts) {
    sent.push({ url: url, body: String(opts && opts.body) });
    return { ok: reply.status === 200, status: reply.status, text: async function () { return reply.text; } };
  };
  return sent;
}

function withKey(ctx) {
  var s = ctx.App.getState().settings;
  s.provider = 'openai';
  s.apiKey = 'test-key';
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent; });
}

test('a passage set aside in Overflow comes back as a card; Title and first line start a new piece from it', async function () {
  var ctx = await open(true);
  ctx.App.getState().docs.length = 0;
  var harbour = ctx.Core.parseWorkingMarkdown(SET_ASIDE_MD, { title: 'Harbour' });
  ctx.App.getState().docs.unshift(harbour);
  ctx.App.switchDraft(harbour.id);
  await settle();
  byId(ctx, 'starterBtn').click();
  var passage = cards(ctx).filter(function (c) { return /set aside/.test(c.textContent); })[0];
  assert.ok(passage, 'the deal has the passage set aside: ' + cards(ctx).map(function (c) { return c.textContent; }).join(' | '));
  assert.match(passage.textContent, /“Harbour”/);
  assert.doesNotMatch(passage.textContent, /\*/, 'the passage is shown as plain text');
  passage.click();
  assert.equal(byId(ctx, 'starterFirst').textContent, 'The quay smelt of diesel and rope, and nobody waited.');
  byId(ctx, 'starterBothBtn').click();
  await settle();
  assert.notEqual(ctx.App.getState().activeDocId, harbour.id, 'a draft with words is left as it was');
  assert.deepEqual(texts(activeDoc(ctx)), ['The quay smelt of diesel and rope, and nobody waited', 'The quay smelt of diesel and rope, and nobody waited.']);
  await appDom.closeApp(ctx.dom);
});

test('with no AI key there is no card that asks AI, and nothing is sent', async function () {
  var ctx = await open(true);
  var sent = stubFetch(ctx, { status: 200, text: AI_REPLY });
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  assert.equal(byId(ctx, 'starterAskAi'), null);
  assert.deepEqual(sent, []);
  await appDom.closeApp(ctx.dom);
});

test('with a key set, a fourth card asks AI for three more, only when clicked; none of the author’s writing is sent', async function () {
  var ctx = await open(true);
  var sent = stubFetch(ctx, { status: 200, text: AI_REPLY });
  withKey(ctx);
  await harbourDraft(ctx);
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  var ask = byId(ctx, 'starterAskAi');
  assert.ok(ask, 'the fourth card is there');
  assert.match(ask.textContent, /Ask AI for three more/);
  assert.equal(cards(ctx).filter(function (c) { return c !== ask; }).length, 3);
  assert.deepEqual(sent, [], 'nothing is sent until the author asks');
  ask.click();
  await settle();
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /openai/);
  ['Harbour', 'boats', 'quay'].forEach(function (mine) {
    assert.equal(sent[0].body.indexOf(mine), -1, mine + ' is not sent');
  });
  var fromAi = cards(ctx).filter(function (c) { return /^ai-/.test(c.getAttribute('data-starter-id') || ''); });
  assert.equal(fromAi.length, 3, 'three more on the page');
  assert.match(fromAi[0].textContent, /Asked of AI · work/);
  assert.equal(ctx.doc.activeElement, fromAi[0], 'the first of them has the focus');
  fromAi[1].click();
  assert.equal(byId(ctx, 'starterFirst').textContent, 'Fast is overrated.');
  byId(ctx, 'starterUseBtn').click();
  await settle();
  assert.equal(activeDoc(ctx).title, 'Slow tools');
  await appDom.closeApp(ctx.dom);
});

test('asking again replaces the AI cards; a failed or empty answer changes nothing and says so', async function () {
  var ctx = await open(true);
  withKey(ctx);
  stubFetch(ctx, { status: 200, text: AI_REPLY });
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  byId(ctx, 'starterAskAi').click();
  await settle();
  byId(ctx, 'starterAskAi').click();
  await settle();
  assert.equal(cards(ctx).filter(function (c) { return /^ai-/.test(c.getAttribute('data-starter-id') || ''); }).length, 3);

  stubFetch(ctx, { status: 500, text: 'down' });
  byId(ctx, 'starterAskAi').click();
  await settle();
  assert.equal(cards(ctx).filter(function (c) { return /^ai-/.test(c.getAttribute('data-starter-id') || ''); }).length, 3, 'the cards stay');
  assert.ok(toasts(ctx).some(function (t) { return /AI didn’t answer/.test(t); }), toasts(ctx).join(' | '));
  assert.equal(byId(ctx, 'starterAskAi').disabled, false);

  stubFetch(ctx, { status: 200, text: JSON.stringify({ choices: [{ message: { content: 'Sorry.' } }] }) });
  byId(ctx, 'starterAskAi').click();
  await settle();
  assert.ok(toasts(ctx).some(function (t) { return /nothing to use/.test(t); }), toasts(ctx).join(' | '));
  await appDom.closeApp(ctx.dom);
});

test('cards put away while AI is asked stay away when it answers', async function () {
  var ctx = await open(true);
  withKey(ctx);
  stubFetch(ctx, { status: 200, text: AI_REPLY });
  await blankDraft(ctx);
  byId(ctx, 'starterBtn').click();
  byId(ctx, 'starterAskAi').click();
  assert.equal(byId(ctx, 'starterAskAi').disabled, true, 'one question at a time');
  assert.match(byId(ctx, 'starterAskAi').textContent, /Asking AI/);
  press(ctx, ctx.doc.body, 'Escape');
  await settle();
  assert.equal(shown(ctx, 'starterDeal'), false);
  byId(ctx, 'starterBtn').click();
  assert.equal(cards(ctx).filter(function (c) { return /^ai-/.test(c.getAttribute('data-starter-id') || ''); }).length, 0);
  await appDom.closeApp(ctx.dom);
});

// K6c: the reader's own words, kept in Clear writing (customer words, CM10), come back as a card
// from the author's writing. Use this starts a new piece from them; asking AI sends none of them.

/** The app with the starter on and `words` kept as customer words, on a blank draft and nothing else. */
async function withCustomerWords(words) {
  var dom = appDom.openApp({
    storage: { writeon_settings_v1: JSON.stringify({ starter: true, customerWords: words }) },
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.Math.random = function () { return 0.1; };
    }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  await ctx.App.getState().recoveryReady;
  ctx.App.getState().docs.length = 0;
  await blankDraft(ctx);
  return ctx;
}

test('a customer’s saved question comes back as a card; Use this starts a post that answers it', async function () {
  var ctx = await withCustomerWords(['Will it be cold upstairs?']);
  byId(ctx, 'starterBtn').click();
  var theirs = cards(ctx).filter(function (c) { return /customer/.test(c.textContent); })[0];
  assert.ok(theirs, 'the deal has the customer’s words: ' + cards(ctx).map(function (c) { return c.textContent; }).join(' | '));
  assert.equal(theirs.getAttribute('data-starter-id'), 'c-will-it-be-cold-upstairs');
  assert.match(theirs.textContent, /Will it be cold upstairs\?/);
  theirs.click();
  byId(ctx, 'starterBothBtn').click();
  await settle();
  assert.deepEqual(texts(activeDoc(ctx)), ['“Will it be cold upstairs?” The short answer, and why', 'I get asked this on every project, so here’s the answer once.']);
  await appDom.closeApp(ctx.dom);
});

test('asking AI for more sends none of the customer’s words', async function () {
  var ctx = await withCustomerWords(['Will it be cold upstairs?']);
  var sent = stubFetch(ctx, { status: 200, text: AI_REPLY });
  withKey(ctx);
  byId(ctx, 'starterBtn').click();
  assert.ok(cards(ctx).some(function (c) { return /customer/.test(c.textContent); }), 'their words are on the table');
  byId(ctx, 'starterAskAi').click();
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.indexOf('cold upstairs'), -1, 'the customer’s words are not sent');
  await appDom.closeApp(ctx.dom);
});
