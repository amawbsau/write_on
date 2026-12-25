'use strict';

// Arriving by a link (slice T1 of stream #309, ADR 0072), in jsdom: the wiring and the branches.
// `#session=` opens Write with the bar resting and a sprint offered, never started by the page;
// `draft=` opens that draft; `theme=` is for the visit only; `back=` is one link, never followed
// by itself; all four leave the address, nothing is stored and nothing is sent. The brief's checks
// 1 to 5, 8 and 9 are here; layout, real storage and a real reload: arrival.journey.test.js.
// A page is slow to open in jsdom and an arrival is read once, at boot, so each page is one visit
// and its tests walk it in order.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var core = require('../src/core.js');

var BACK = 'https://checkin.example/week?n=52';
var MINUTE = 60 * 1000;

function $(ctx, id) { return ctx.doc.getElementById(id); }
function shown(ctx, id) { return appDom.shown(ctx, id); }
function state(ctx) { return ctx.App.getState(); }
function html(ctx) { return ctx.doc.documentElement; }
function settle(ms) { return new Promise(function (r) { setTimeout(r, ms || 250); }); }
function stored(ctx) { return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)); }
function address(ctx) { return ctx.win.location.pathname + ctx.win.location.search + ctx.win.location.hash; }
function mode(ctx) { return ['write', 'edits', 'review'].filter(function (m) { return html(ctx).classList.contains('wo-mode-' + m); })[0]; }
function toasts(ctx) { return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent; }); }
/** The line as it reads: the words of what it shows, in order. */
function lineText(ctx) {
  return Array.prototype.filter.call($(ctx, 'arrivalOffer').children, function (n) { return !n.classList.contains('wo-hidden'); })
    .map(function (n) { return n.textContent.trim(); }).join(' ');
}
function own(ctx, id) { return !$(ctx, id).classList.contains('wo-hidden'); }

function drafts() {
  return [
    core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late.\n', { title: 'Harbour' }),
    core.parseWorkingMarkdown('# Towpath\n\nMost mornings I walk the long way.\n', { title: 'Towpath' })
  ];
}

/** The app opened at `search`, on two stored drafts (a return) unless told otherwise; every call to fetch is kept. */
async function arrive(search, options) {
  var opts = Object.assign({ firstRun: true, url: 'http://localhost/' + search }, options);
  if (opts.drafts === undefined) opts.drafts = drafts();
  if (!opts.drafts) delete opts.drafts;
  else if (!opts.settings) opts.settings = { writeFirstTold: true }; // a return with no note of Write (F6)
  var asked = [];
  var given = opts.beforeParse;
  opts.beforeParse = function (win) {
    win.fetch = function (url, init) {
      asked.push(String(url) + ' ' + JSON.stringify(init || {}));
      return Promise.reject(new Error('offline'));
    };
    if (given) given(win);
  };
  var ctx = appDom.open(opts);
  ctx.asked = asked;
  await state(ctx).recoveryReady;
  await settle();
  return ctx;
}

function type(ctx, text, where) {
  var target = where || ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[1];
  target.textContent = text;
  target.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

/** Move the running sprint back in time, as if `minutes` had passed, and let its clock tick. */
async function runFor(ctx, minutes) {
  var s = state(ctx).sprint;
  s.startedAt -= minutes * MINUTE;
  s.endsAt -= minutes * MINUTE;
  await settle(1200);
}

function logged(ctx) {
  var log = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.log) || '{"days":{}}');
  return Object.keys(log.days).reduce(function (all, day) { return all.concat(log.days[day].sprints || []); }, []);
}

/* One visit with everything asked for: a return, in a stored Review, in the warm paper theme. ---- */

var full = null;
test.before(async function () {
  var docs = drafts();
  full = await arrive('?utm=mail#session=90&theme=tock&back=' + encodeURIComponent(BACK) + '&top&draft=' + docs[1].id, {
    drafts: docs,
    settings: { viewMode: 'review', theme: 'light', font: 'serif', highlight: 'dotted', fontSize: 23, writeFirstTold: true }
  });
  full.docs = docs;
});
test.after(async function () {
  await appDom.closeApp(full.dom);
});

test('check 3: once read, the address carries none of ours; the query and the rest of the fragment stay', function () {
  assert.equal(address(full), '/?utm=mail#top');
});

test('checks 1 and 5: the draft named is the one shown, in Write, the bar stepped back, a 90-minute sprint ready', function () {
  assert.equal(state(full).activeDocId, full.docs[1].id);
  assert.equal($(full, 'docTitleInput').value, 'Towpath');
  assert.equal(mode(full), 'write');
  assert.ok(html(full).classList.contains('wo-bar-resting'), 'the bar rests before a key is typed');
  assert.ok(shown(full, 'arrivalOffer'));
  assert.equal(lineText(full), '90 minutes · Start · Back to checkin.example ×');
  assert.equal($(full, 'arrivalOffer').getAttribute('aria-label'), 'A sprint, ready to start');
  assert.ok(html(full).classList.contains('wo-arrival-foot'));
});

test('the view shown is not stored: the writer\'s own is still Review', function () {
  assert.equal(stored(full).viewMode, 'review');
  assert.equal(state(full).settings.viewMode, 'review');
});

test('check 2: the page loading starts nothing', function () {
  assert.equal(state(full).sprint, null);
  assert.ok(!shown(full, 'sprintBar'));
  assert.deepEqual(logged(full), []);
});

test('the way back is a link with the host it goes to, for the writer to press, in this tab', function () {
  var link = $(full, 'arrivalBackLink');
  assert.equal(link.tagName, 'A');
  assert.equal(link.href, BACK);
  assert.equal(link.textContent, 'Back to checkin.example');
  assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(link.getAttribute('target'), null);
  assert.equal(full.win.location.host, 'localhost', 'and nothing followed it');
});

test('check 8: the visit is shown in the theme asked for; the stored theme is unchanged and still the one chosen in Settings', function () {
  assert.equal(html(full).getAttribute('data-theme'), 'tock-light');
  assert.equal(html(full).getAttribute('data-scheme'), 'light');
  assert.equal(html(full).getAttribute('data-font'), 'sans', 'in the theme\'s own face, or its colours would sit under the writer\'s serif');
  assert.equal(html(full).getAttribute('data-hl'), 'squiggle', 'and its marker');
  assert.equal(html(full).style.getPropertyValue('--wo-editor-size'), '23px', 'the text size stays the writer\'s: it is what they can read');
  assert.equal(stored(full).theme, 'light');
  assert.deepEqual([stored(full).font, stored(full).highlight, stored(full).fontSize], ['serif', 'dotted', 23]);
  assert.equal($(full, 'settingFont').value, 'serif', 'Settings shows the writer\'s own face');
  assert.equal(full.doc.querySelector('#settingHighlight input:checked').value, 'dotted');
  assert.equal(full.doc.querySelector('#settingTheme input:checked').value, 'light');
  assert.ok(own(full, 'visitThemeNote'));
  assert.match($(full, 'visitThemeNote').textContent, /^This visit is shown in “Light, cream with highlighter”/);
  assert.equal($(full, 'settingTheme').getAttribute('aria-describedby'), 'visitThemeNote');
});

test('a setting changed during the visit stores the writer\'s theme, not the visit\'s', function () {
  var size = $(full, 'settingFontSize');
  size.value = '21';
  size.dispatchEvent(new full.win.Event('input', { bubbles: true }));
  assert.equal(stored(full).theme, 'light');
  assert.equal(stored(full).font, 'serif');
  assert.equal(stored(full).viewMode, 'review');
  assert.equal(html(full).getAttribute('data-theme'), 'tock-light', 'and the visit is still shown in its own');
});

test('check 2: the first key in the page starts the sprint; the line goes, and the sprint can be seen and stopped though sprints are off', async function () {
  type(full, 'Most mornings I walk the long way, by the canal.');
  await settle();
  assert.equal(state(full).sprint.minutes, 90);
  assert.ok(shown(full, 'sprintBar'));
  assert.ok(!shown(full, 'arrivalOffer'));
  assert.ok(!html(full).classList.contains('wo-arrival-foot'));
  assert.equal(stored(full).sprints, false, 'the switch in Goals & habits is the writer\'s');
  assert.ok(own(full, 'menuSprint') && own(full, 'sprintBtn'), 'the sprint\'s dialog is in the Tools menu and the count while one runs');
  $(full, 'menuSprint').click();
  assert.match($(full, 'sprintStatus').textContent, /^\d\d:\d\d left · \d+ words?$/);
  assert.ok(shown(full, 'sprintStopBtn'));
  assert.equal($(full, 'sprintBackLink').href, BACK);
  assert.equal($(full, 'sprintBackLink').getAttribute('rel'), 'noopener noreferrer');
  $(full, 'closeSprintBtn').click();
});

test('check 2: it runs 90 minutes and ends in the usual line, logged as any sprint; the way back is at the foot again', async function () {
  await runFor(full, 89);
  assert.ok(state(full).sprint, 'not over at 89 minutes');
  await runFor(full, 1);
  assert.equal(state(full).sprint, null);
  assert.ok(toasts(full).some(function (t) { return /^90-minute sprint: \d+ words?\.$/.test(t); }), toasts(full).join(' | '));
  var sprints = logged(full);
  assert.equal(sprints.length, 1);
  assert.equal(sprints[0].minutes, 90);
  assert.ok(shown(full, 'arrivalOffer'));
  assert.equal(lineText(full), 'Back to checkin.example ×');
  assert.equal($(full, 'arrivalOffer').getAttribute('aria-label'), 'Where you came from');
  assert.ok(!own(full, 'menuSprint'), 'with sprints off, the way in goes again');
  type(full, 'Most mornings I walk the long way, by the canal, and.');
  assert.ok(!shown(full, 'arrivalOffer'), 'it goes at the next key');
  assert.equal(state(full).sprint, null, 'and no second sprint starts');
});

test('choosing a view ends the visit\'s Write, and that choice is stored', function () {
  full.App.setViewMode('edits', true);
  assert.equal(mode(full), 'edits');
  assert.equal(stored(full).viewMode, 'edits');
});

test('choosing a theme in Settings ends the visit\'s theme, the one already chosen included', function () {
  full.doc.querySelector('#settingTheme input[value="light"]').click();
  assert.equal(html(full).getAttribute('data-theme'), 'light');
  assert.equal(html(full).getAttribute('data-font'), 'serif', 'the writer\'s face and marker are back with it');
  assert.equal(html(full).getAttribute('data-hl'), 'dotted');
  assert.ok(!own(full, 'visitThemeNote'));
  full.doc.querySelector('#settingTheme input[value="gwilym-light"]').click();
  assert.equal(html(full).getAttribute('data-theme'), 'gwilym-light');
  assert.equal(stored(full).theme, 'gwilym-light');
});

test('nothing was sent because of the link: no request carries a parameter of it', function () {
  var told = full.asked.filter(function (call) { return /session|checkin|theme|draft=|utm/.test(call); });
  assert.deepEqual(told, []);
  ['docs', 'settings', 'log', 'place'].forEach(function (key) {
    assert.doesNotMatch(String(full.win.localStorage.getItem(appDom.KEYS[key])), /checkin\.example/, key + ' keeps no way back');
  });
});

/* A first launch with a session: the sprint's offer has the foot. --------------------------------- */

test('on a first launch the sprint\'s offer has the foot of the window, and Start starts it', async function () {
  var ctx = await arrive('#session=25', { drafts: null });
  assert.equal(address(ctx), '/');
  assert.ok(shown(ctx, 'arrivalOffer'));
  assert.equal(lineText(ctx), '25 minutes · Start ×');
  assert.ok(!shown(ctx, 'startOffer'), 'the tour\'s line gives way');
  assert.ok(!shown(ctx, 'arrivalBackLink'));
  assert.ok(!shown(ctx, 'sprintBackLink'));
  assert.equal(mode(ctx), 'write');
  assert.equal(stored(ctx).viewMode, undefined, 'no view is stored for a writer who chose none');
  $(ctx, 'arrivalStartBtn').click();
  assert.equal(state(ctx).sprint.minutes, 25);
  assert.ok(!shown(ctx, 'arrivalOffer'));
  assert.ok(ctx.doc.activeElement.closest('#editorContainer, #docTitleInput'), 'and the keyboard is in the page');
  type(ctx, 'First words', $(ctx, 'docTitleInput'));
  assert.equal(state(ctx).sprint.minutes, 25, 'typing starts no other');
  $(ctx, 'menuSprint').click();
  $(ctx, 'sprintStopBtn').click();
  assert.equal(state(ctx).sprint, null);
  assert.ok(!shown(ctx, 'arrivalOffer'), 'with no way back there is no line after the sprint');
  await appDom.closeApp(ctx.dom);
});

/* What is not believed: the page opens as usual. --------------------------------------------------- */

test('checks 4 and 9: a length that is no sprint\'s, a theme not on the list, an http way back and a draft not here open Write_On as usual', async function () {
  var ctx = await arrive('#session=17&theme=dark&back=' + encodeURIComponent('http://checkin.example/') + '&draft=doc_nowhere_1', {
    settings: { viewMode: 'edits', theme: 'light', writeFirstTold: true }
  });
  assert.equal(address(ctx), '/', 'ours still leave the address');
  assert.ok(!shown(ctx, 'arrivalOffer'));
  assert.ok(!html(ctx).classList.contains('wo-bar-resting'));
  assert.equal(mode(ctx), 'edits');
  assert.equal(html(ctx).getAttribute('data-theme'), 'light');
  assert.ok(!own(ctx, 'visitThemeNote'));
  assert.equal($(ctx, 'docTitleInput').value, 'Harbour', 'the usual draft, and nothing said');
  assert.deepEqual(toasts(ctx), []);
  assert.equal($(ctx, 'arrivalBackLink').getAttribute('href'), null);
  type(ctx, 'The boats came in late, again.');
  assert.equal(state(ctx).sprint, null);
  await appDom.closeApp(ctx.dom);
});

test('check 4 and 9 again: ?session=abc with a way back that is a script; and a deleted draft is not opened', async function () {
  var docs = drafts();
  docs[1].meta = Object.assign({}, docs[1].meta, { deletedAt: Date.now() });
  var ctx = await arrive('#session=abc&back=javascript%3Aalert(1)&draft=' + docs[1].id, { drafts: docs });
  assert.ok(!shown(ctx, 'arrivalOffer'));
  assert.equal($(ctx, 'docTitleInput').value, 'Harbour');
  assert.equal(address(ctx), '/');
  await appDom.closeApp(ctx.dom);
});

/* The offer declined; a way back alone; where the bar may not rest. -------------------------------- */

test('× declines the sprint: typing then starts nothing; with "Rest the toolbar" off the bar stays', async function () {
  var ctx = await arrive('#session=45', { settings: { restBar: false, viewMode: 'write' } });
  assert.equal(lineText(ctx), '45 minutes · Start ×');
  assert.ok(!html(ctx).classList.contains('wo-bar-resting'));
  $(ctx, 'arrivalCloseBtn').click();
  assert.ok(!shown(ctx, 'arrivalOffer'));
  type(ctx, 'The boats came in late, again.');
  assert.equal(state(ctx).sprint, null);
  await appDom.closeApp(ctx.dom);
});

test('a way back with no session is the link alone, and the view is the writer\'s own', async function () {
  var ctx = await arrive('#back=' + encodeURIComponent(BACK), { settings: { viewMode: 'edits', writeFirstTold: true } });
  assert.equal(lineText(ctx), 'Back to checkin.example ×');
  assert.equal(mode(ctx), 'edits');
  assert.ok(!html(ctx).classList.contains('wo-bar-resting'));
  type(ctx, 'The boats came in late, again.');
  assert.ok(!shown(ctx, 'arrivalOffer'), 'it goes at the first key');
  assert.equal(state(ctx).sprint, null);
  assert.equal($(ctx, 'sprintBackLink').href, BACK, 'and is still in the sprint\'s dialog');
  await appDom.closeApp(ctx.dom);
});

/* A draft's own link. ------------------------------------------------------------------------------- */

function openRowMenu(ctx, title) {
  if (!state(ctx).draftsOpen) $(ctx, 'draftsMenuBtn').click();
  ctx.doc.querySelector('[aria-label="Actions for ' + title + '"]').click();
}

function menuItem(ctx, text) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('.wo-popup-menu .wo-menu-item'), function (b) { return b.textContent === text; })[0];
}

test('"Copy link" in a draft\'s row copies its address, by the id the account knows it by once synced; the link opens it', async function () {
  var docs = drafts();
  var book = { u1: { map: {}, gone: [] } };
  book.u1.map[docs[1].id] = { id: 'SrvTowpath_1', head: 'h', sum: 's' };
  var storage = {};
  storage[appDom.KEYS.sync] = JSON.stringify(book);
  var ctx = await arrive('', { drafts: docs, storage: storage });
  openRowMenu(ctx, 'Harbour');
  menuItem(ctx, 'Copy link').click();
  await settle(30);
  assert.equal(await ctx.win.navigator.clipboard.readText(), 'http://localhost/#draft=' + docs[0].id);
  assert.deepEqual(toasts(ctx), ['Link copied: it opens this draft in this browser only.']);
  openRowMenu(ctx, 'Towpath');
  menuItem(ctx, 'Copy link').click();
  await settle(30);
  assert.equal(await ctx.win.navigator.clipboard.readText(), 'http://localhost/#draft=SrvTowpath_1');
  assert.equal(toasts(ctx)[1], 'Link copied: it opens this draft wherever you are signed in.');
  ctx.App.runCommand({ run: 'copyDraftLink' }); // the palette's "Copy link to this draft": the open draft's
  await settle(30);
  assert.equal(await ctx.win.navigator.clipboard.readText(), 'http://localhost/#draft=' + state(ctx).activeDocId);
  var listed = ctx.win.WriteOnCommands.paletteCommands(ctx.win.WriteOnCommands.COMMANDS, { linkable: true }).some(function (c) { return c.id === 'draft.copyLink'; });
  var unlisted = ctx.win.WriteOnCommands.paletteCommands(ctx.win.WriteOnCommands.COMMANDS, {}).some(function (c) { return c.id === 'draft.copyLink'; });
  assert.deepEqual([listed, unlisted], [true, false], 'in the palette only where a page has an address');
  await appDom.closeApp(ctx.dom);

  var again = await arrive('#draft=SrvTowpath_1', { drafts: docs, storage: storage });
  assert.equal($(again, 'docTitleInput').value, 'Towpath');
  assert.ok(!shown(again, 'arrivalOffer'), 'a draft\'s link alone offers nothing');
  await appDom.closeApp(again.dom);
});

/* The fragment is shared with an invitation; the query is no longer read (T4). -------------------- */

test('a link of the old form, in the query, is tidied out of the address and asks for nothing', async function () {
  var ctx = await arrive('?session=90&keep=1&back=' + encodeURIComponent(BACK) + '&draft=' + drafts()[1].id + '#top', {
    settings: { viewMode: 'edits', writeFirstTold: true }
  });
  assert.equal(address(ctx), '/?keep=1#top');
  assert.ok(!shown(ctx, 'arrivalOffer'));
  assert.equal(mode(ctx), 'edits');
  assert.equal($(ctx, 'arrivalBackLink').getAttribute('href'), null);
  await appDom.closeApp(ctx.dom);
});

test('a link\'s fragment is not taken for an invitation: nothing is said of one, Settings stays shut and the first launch is not held', async function () {
  var ctx = await arrive('#session=25&theme=tock', { drafts: null, url: 'https://write.example/#session=25&theme=tock' });
  assert.equal(address(ctx), '/');
  assert.ok($(ctx, 'settingsModal').classList.contains('wo-hidden'));
  assert.equal(ctx.win.WriteOnAccount.invitationLink(ctx.win.location.hash), 'none');
  assert.ok(shown(ctx, 'arrivalOffer'), 'the offer is there, not waiting under anything');
  assert.deepEqual(toasts(ctx), []);
  await appDom.closeApp(ctx.dom);
});

test('a link that carries an invitation too: ours are read and leave, and the invitation is left whole in the address for the account', async function () {
  var token = 'tok_ABCDEFGHIJKLMNOP-1';
  var ctx = await arrive('#session=45&invite=' + token + '&back=' + encodeURIComponent(BACK));
  assert.equal(address(ctx), '/#invite=' + token);
  assert.equal(ctx.win.WriteOnAccount.invitationLink(ctx.win.location.hash), 'whole');
  assert.ok(shown(ctx, 'arrivalOffer'));
  assert.equal($(ctx, 'arrivalBackLink').textContent, 'Back to checkin.example');
  await appDom.closeApp(ctx.dom);
});

test('a fragment that changes while the page is open is left alone unless it holds one of ours', async function () {
  var ctx = await arrive('');
  ctx.win.location.hash = '#top';
  await settle(30);
  assert.equal(address(ctx), '/#top', 'another\'s fragment loads nothing again and is not tidied');
  await appDom.closeApp(ctx.dom);
});

test('the desktop app has no address: its rows have no "Copy link", and it copies nothing', async function () {
  var ctx = await arrive('', { beforeParse: function (win) { win.electronAPI = { windowAction: function () {} }; } });
  openRowMenu(ctx, 'Harbour');
  assert.ok(menuItem(ctx, 'Tags…'));
  assert.equal(menuItem(ctx, 'Copy link'), undefined);
  assert.equal(await ctx.App.copyDraftLink(state(ctx).activeDocId), false);
  await appDom.closeApp(ctx.dom);
});

test('the draft named is looked for again when the recovery copy replaces the drafts after the first draw', async function () {
  var ctx = await arrive('#draft=doc_later_1');
  assert.equal($(ctx, 'docTitleInput').value, 'Harbour');
  var later = core.parseWorkingMarkdown('# Later\n\nFound in the recovery copy.\n', { title: 'Later', id: 'doc_later_1' });
  state(ctx).docs.push(later);
  ctx.App.arrivalSettled('local');
  assert.equal($(ctx, 'docTitleInput').value, 'Harbour', 'only after a recovery');
  ctx.App.arrivalSettled('recovery');
  assert.equal($(ctx, 'docTitleInput').value, 'Later');
  await appDom.closeApp(ctx.dom);
});
