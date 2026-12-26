'use strict';

// A phone's "•••" in the Library's head (stream #259, slice L1; src/library-menu-ui.js): the
// Library's backup block opens and closes as a menu, says when a backup is due, and opens the
// week's law. What it looks like, and that it is a phone's alone, is src/styles/library-phone.css,
// measured in Chromium (tests/phone-library.journey.test.js); here, the part's own behaviour.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Days = require('../src/days.js');

var DAY = 24 * 3600 * 1000;

function daysBefore(n) {
  var keys = [];
  for (var i = n; i >= 1; i -= 1) keys.push(Days.dayKey(Days.addDays(new Date(), -i)));
  return keys;
}

function parts(ctx) {
  var doc = ctx.doc;
  return {
    more: doc.getElementById('libraryMoreBtn'),
    box: doc.getElementById('draftsBackup'),
    week: doc.getElementById('lawWeekMenuBtn'),
    backup: doc.getElementById('backupDraftsBtn'),
    search: doc.getElementById('draftsSearchInput')
  };
}

function isOpen(p) {
  return p.box.classList.contains('is-open');
}

function key(ctx, node, name) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  node.dispatchEvent(ev);
  return ev;
}

function pointerDown(ctx, node) {
  node.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
}

function openLibrary(ctx) {
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(ctx.doc.getElementById('draftsSidebar').classList.contains('wo-hidden'), false);
}

test('"•••" opens the backup block as a menu with the focus on its first entry, and closes it again', async function () {
  var ctx = appDom.open();
  var p = parts(ctx);
  openLibrary(ctx);
  assert.equal(p.more.getAttribute('aria-controls'), 'draftsBackup');
  assert.equal(p.more.getAttribute('aria-expanded'), 'false');
  assert.equal(p.box.getAttribute('role'), 'group');
  assert.equal(p.box.getAttribute('aria-label'), 'Library options');

  p.more.click();
  assert.equal(isOpen(p), true);
  assert.equal(p.more.getAttribute('aria-expanded'), 'true');
  assert.equal(ctx.doc.activeElement, p.backup);

  p.more.click();
  assert.equal(isOpen(p), false);
  assert.equal(p.more.getAttribute('aria-expanded'), 'false');
  assert.equal(ctx.doc.activeElement, p.more);
  await appDom.closeApp(ctx.dom);
});

test('Esc closes the menu and not the Library; another key, and Esc with the menu shut, are not taken', async function () {
  var ctx = appDom.open();
  var p = parts(ctx);
  openLibrary(ctx);
  p.more.click();
  assert.equal(key(ctx, p.backup, 'ArrowDown').defaultPrevented, false);
  assert.equal(isOpen(p), true);
  assert.equal(key(ctx, p.backup, 'Escape').defaultPrevented, true);
  assert.equal(isOpen(p), false);
  assert.equal(ctx.doc.activeElement, p.more, 'the focus is back on "•••"');
  assert.equal(ctx.doc.getElementById('draftsSidebar').classList.contains('wo-hidden'), false, 'the Library is still open');

  key(ctx, p.more, 'Escape');
  assert.equal(ctx.doc.getElementById('draftsSidebar').classList.contains('wo-hidden'), true, 'with the menu shut, Esc is the Library\'s');
  await appDom.closeApp(ctx.dom);
});

test('a press outside closes the menu; a press inside it or on "•••" does not', async function () {
  var ctx = appDom.open();
  var p = parts(ctx);
  openLibrary(ctx);
  p.more.click();
  pointerDown(ctx, p.box.querySelector('#backupLastLine'));
  pointerDown(ctx, p.more);
  assert.equal(isOpen(p), true);
  pointerDown(ctx, ctx.doc.getElementById('draftsList'));
  assert.equal(isOpen(p), false);
  pointerDown(ctx, ctx.doc.getElementById('draftsList'));
  assert.equal(isOpen(p), false, 'and nothing listens once it is shut');
  await appDom.closeApp(ctx.dom);
});

test('an entry pressed closes the menu and does what it did at the foot; a press on the line does not', async function () {
  var ctx = appDom.open();
  var p = parts(ctx);
  openLibrary(ctx);
  p.more.click();
  p.box.querySelector('#backupLastLine').click();
  assert.equal(isOpen(p), true, 'the line is not an entry');
  p.backup.click();
  assert.equal(isOpen(p), false);
  assert.equal(ctx.doc.activeElement, p.more);
  await new Promise(function (resolve) { setTimeout(resolve, 20); });
  assert.equal(ctx.doc.getElementById('backupLastLine').textContent, 'Last backed up today', 'the backup was made');

  p.backup.click();
  assert.equal(isOpen(p), false, 'pressed with the menu shut (wider than a phone, at the foot) it opens nothing');
  await appDom.closeApp(ctx.dom);
});

test('when a backup is due "•••" is marked and says so; after a backup it no longer does', async function () {
  var ctx = appDom.open({ settings: { backup: { at: Date.now() - 12 * DAY, changedDays: daysBefore(7), nudgedOn: Days.dayKey(new Date()) } } });
  var p = parts(ctx);
  assert.equal(p.more.classList.contains('is-due'), true);
  assert.equal(p.more.getAttribute('aria-label'), 'Library options, backup due');
  p.backup.click();
  await new Promise(function (resolve) { setTimeout(resolve, 20); });
  assert.equal(p.more.classList.contains('is-due'), false);
  assert.equal(p.more.getAttribute('aria-label'), 'Library options');
  await appDom.closeApp(ctx.dom);
});

test('the week\'s law: no entry while the course is off; on, "This week: …" opens it and Close goes back to "•••"', async function () {
  var ctx = appDom.open();
  var p = parts(ctx);
  openLibrary(ctx);
  p.more.click();
  assert.equal(p.week.classList.contains('wo-hidden'), true);
  assert.equal(p.week.textContent, '');
  p.more.click();

  ctx.doc.getElementById('settingLawWeek').click();
  p.more.click();
  assert.equal(p.week.classList.contains('wo-hidden'), false);
  assert.match(p.week.textContent, /^This week: .+…$/);
  assert.equal(p.week.getAttribute('aria-haspopup'), 'dialog');
  p.week.click();
  assert.equal(isOpen(p), false);
  assert.equal(ctx.doc.getElementById('lawWeekModal').classList.contains('wo-hidden'), false);
  assert.match(ctx.doc.getElementById('lawWeekWhere').textContent, /^Week 1 of 22 · /);
  ctx.doc.getElementById('closeLawWeekBtn').click();
  assert.equal(ctx.doc.activeElement, p.more);
  await appDom.closeApp(ctx.dom);
});

test('once the course is done the entry is its last line', async function () {
  var ctx = appDom.open();
  var LawWeek = ctx.win.WriteOnLawWeek;
  var state = ctx.App.getState();
  state.settings.lawWeek = LawWeek.begin([], new Date(Date.now() - 400 * DAY));
  var now = LawWeek.current(state.settings.lawWeek, new Date());
  assert.equal(now.finished, true);
  var p = parts(ctx);
  openLibrary(ctx);
  p.more.click();
  assert.equal(p.week.textContent, now.line);
  await appDom.closeApp(ctx.dom);
});

test('closing the Library shuts the menu, and the search\'s hint is the width\'s', async function () {
  var ctx = appDom.open();
  var p = parts(ctx);
  openLibrary(ctx);
  assert.equal(p.search.placeholder, 'Search drafts…');
  assert.equal(p.search.getAttribute('aria-label'), 'Search drafts by title and text');
  p.more.click();
  ctx.doc.getElementById('closeDraftsBtn').click();
  assert.equal(isOpen(p), false);

  ctx.win.innerWidth = 384;
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  assert.equal(p.search.placeholder, 'Search…');
  assert.equal(p.search.getAttribute('aria-label'), 'Search drafts by title and text', 'its name is unchanged');
  ctx.win.innerWidth = 1024;
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  assert.equal(p.search.placeholder, 'Search drafts…');
  await appDom.closeApp(ctx.dom);
});

test('a row says the day and, in a part a phone does not show, the time of day; the folder and + New buttons keep their names', async function () {
  var ctx = appDom.open();
  var draft = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came home.', { title: 'Harbour' });
  draft.editedAt = Date.now() - 3 * DAY;
  var fresh = ctx.Core.parseWorkingMarkdown('# Quay\n\nJust written.', { title: 'Quay' });
  fresh.editedAt = Date.now() - 5 * 60 * 1000;
  ctx.App.getState().docs.unshift(draft, fresh);
  openLibrary(ctx);
  var metas = Array.prototype.map.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-select-meta'), function (n) { return n; });
  var old = metas.filter(function (n) { return / at \d\d:\d\d$/.test(n.textContent); })[0];
  assert.match(old.textContent, /^\d+ words · \d+ \w{3}( \d{4})? at \d\d:\d\d$/, 'the whole of it, as before');
  assert.match(old.querySelector('.wo-draft-clock').textContent, /^ at \d\d:\d\d$/);
  var recent = metas.filter(function (n) { return /minutes ago$/.test(n.textContent); })[0];
  assert.match(recent.textContent, /^\d+ words · 5 minutes ago$/);
  assert.equal(recent.querySelector('.wo-draft-clock'), null, 'nothing to leave out of "5 minutes ago"');
  assert.equal(ctx.doc.getElementById('newFolderBtn').textContent, '+ Folder');
  assert.equal(ctx.doc.getElementById('newDraftBtn').textContent, '+ New');
  await appDom.closeApp(ctx.dom);
});
