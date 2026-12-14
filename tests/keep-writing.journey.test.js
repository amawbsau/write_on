'use strict';

// Keep writing, slices K1 to K6 (issue #26), in real Chromium: the 2 px goal bar's layout and colour in
// each theme, the confetti shower appearing once when the goal is reached, and none when the
// system asks for reduced motion; the chain calendar's layout, colours and focus. The log and the settings' wiring are in
// tests/writing-log.e2e.test.js (jsdom).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var DESKTOP = { width: 1280, height: 860 };
var PHONE = { width: 390, height: 844 };
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var MIDDAY = new Date(2026, 5, 10, 12, 0, 0); // a Wednesday, mid-month: far from any day, week, month or year's end

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The app open with these settings stored, on a new empty draft with the caret in its paragraph. */
async function openWith(settings, options) {
  var opts = options || {};
  var context = await browser.newContext({ viewport: opts.viewport || DESKTOP, reducedMotion: opts.reducedMotion || 'no-preference', hasTouch: Boolean(opts.hasTouch) });
  await context.addInitScript(function (seed) {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('writeon_settings_v1', seed.settings);
      if (seed.log) localStorage.setItem('writeon_log_v1', seed.log);
      sessionStorage.setItem('seeded', '1');
    }
  }, { settings: JSON.stringify(settings), log: opts.log ? JSON.stringify(opts.log) : '' });
  // Time runs as usual from a fixed midday, and a test can jump it forward: started at the real time,
  // a 15-minute jump run late in the evening would cross midnight and log under the next day.
  if (opts.clock) await context.clock.install({ time: MIDDAY });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await saved(page);
  return { context: context, page: page, errors: errors };
}

function saved(page) {
  return page.waitForFunction(function () {
    var s = document.getElementById('saveStatus').textContent;
    return s && s.indexOf('Saving') === -1;
  });
}

async function write(page, text) {
  await page.keyboard.type(text);
  await page.waitForTimeout(250);
  await saved(page);
}

function barBox(page) {
  return page.evaluate(function () {
    var bar = document.getElementById('goalBar');
    var fill = document.getElementById('goalBarFill');
    var b = bar.getBoundingClientRect();
    var f = fill.getBoundingClientRect();
    var probe = document.createElement('span');
    probe.style.color = 'var(--wo-accent)';
    document.body.appendChild(probe);
    var accent = getComputedStyle(probe).color;
    probe.remove();
    var topbar = document.querySelector('.wo-topbar').getBoundingClientRect();
    return {
      display: getComputedStyle(bar).display,
      top: b.top, left: b.left, width: b.width, height: b.height,
      fillWidth: f.width, fill: getComputedStyle(fill).backgroundColor, accent: accent,
      zBar: Number(getComputedStyle(bar).zIndex), topbarTop: topbar.top,
      innerWidth: window.innerWidth
    };
  });
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', the goal bar is 2 px across the very top, in the theme\'s accent, and fills with the words', async function () {
    var app = await openWith({ theme: theme, dailyGoal: 8, goalBar: true });
    await page_waitForFill(app.page, 0);
    var empty = await barBox(app.page);
    assert.notEqual(empty.display, 'none');
    assert.equal(empty.top, 0);
    assert.equal(empty.left, 0);
    assert.equal(empty.height, 2);
    assert.equal(empty.width, empty.innerWidth, 'across the whole page');
    assert.equal(empty.fillWidth, 0);
    assert.equal(empty.topbarTop, 0, 'it lies over the page and moves nothing');

    await write(app.page, 'one two three four');
    await page_waitForFill(app.page, 0.5);
    var half = await barBox(app.page);
    assert.ok(Math.abs(half.fillWidth - half.width / 2) <= 1, 'half the goal, half the bar: ' + half.fillWidth);
    assert.equal(half.fill, half.accent, 'theme-coloured');
    assert.ok(half.zBar >= 10000, 'above the chrome');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

/** Wait for the fill's width to settle at a share of the bar (it eases). */
function page_waitForFill(page, share) {
  return page.waitForFunction(function (s) {
    var bar = document.getElementById('goalBar').getBoundingClientRect().width;
    var fill = document.getElementById('goalBarFill').getBoundingClientRect().width;
    return Math.abs(fill - bar * s) <= 1;
  }, share);
}

test('on a phone, the bar fits the screen', async function () {
  var app = await openWith({ dailyGoal: 4, goalBar: true }, { viewport: PHONE });
  await write(app.page, 'one two three four five');
  await page_waitForFill(app.page, 1);
  var box = await barBox(app.page);
  assert.equal(box.width, PHONE.width);
  assert.ok(Math.abs(box.fillWidth - PHONE.width) <= 1, 'full, and no wider than the screen');
  var scrollWidth = await app.page.evaluate(function () { return document.documentElement.scrollWidth; });
  assert.ok(scrollWidth <= PHONE.width);
  await app.context.close();
});

test('without the bar switched on, or without a goal, there is no bar', async function () {
  var app = await openWith({ dailyGoal: 4, goalBar: false });
  assert.equal((await barBox(app.page)).display, 'none');
  await app.context.close();
  var noGoal = await openWith({ dailyGoal: 0, goalBar: true });
  assert.equal((await barBox(noGoal.page)).display, 'none');
  await noGoal.context.close();
});

test('the goal reached, confetti falls over the page once, then clears; not again that day', async function () {
  var app = await openWith({ dailyGoal: 3, goalBar: true, goalConfetti: true });
  await write(app.page, 'one two');
  assert.equal(await app.page.$('#goalConfetti'), null, 'not before the goal');

  await write(app.page, ' three');
  var shower = await app.page.evaluate(function () {
    var s = document.getElementById('goalConfetti');
    if (!s) return null;
    var r = s.getBoundingClientRect();
    var pieces = s.querySelectorAll('.wo-confetti-piece');
    return {
      width: r.width, height: r.height, pieces: pieces.length,
      running: pieces[0].getAnimations().length,
      pointer: getComputedStyle(s).pointerEvents
    };
  });
  assert.ok(shower, 'the shower appears');
  assert.equal(shower.width, DESKTOP.width);
  assert.equal(shower.height, DESKTOP.height);
  assert.ok(shower.pieces > 20);
  assert.ok(shower.running > 0, 'the pieces fall');
  assert.equal(shower.pointer, 'none', 'the page can still be clicked and typed in');

  await app.page.waitForSelector('#goalConfetti', { state: 'detached', timeout: 5000 });
  await write(app.page, ' four five six');
  await app.page.waitForTimeout(300);
  assert.equal(await app.page.$('#goalConfetti'), null, 'once a day');

  await app.page.reload();
  await app.page.waitForSelector('.wo-editable');
  await app.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await saved(app.page);
  await write(app.page, 'seven eight');
  assert.equal(await app.page.$('#goalConfetti'), null, 'not again after a reload either');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('with reduced motion asked for, the goal is reached without confetti or the bar easing', async function () {
  var app = await openWith({ dailyGoal: 2, goalBar: true, goalConfetti: true }, { reducedMotion: 'reduce' });
  await write(app.page, 'one two three');
  await app.page.waitForTimeout(300);
  assert.equal(await app.page.$('#goalConfetti'), null);
  var state = await app.page.evaluate(function () {
    var fill = document.getElementById('goalBarFill');
    return { duration: parseFloat(getComputedStyle(fill).transitionDuration), celebrated: window.WriteOnApp.getWritingLog().celebrated };
  });
  assert.ok(state.duration < 0.001, 'no easing');
  assert.ok(state.celebrated, 'the day is marked');
  await app.context.close();
});

// Slice K2: the chain calendar.

/** Today and the day before, as YYYY-MM-DD, local. */
function localKey(daysBack) {
  var d = new Date();
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysBack, 12);
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function chainLog() {
  var log = { days: {}, celebrated: '' };
  log.days[localKey(0)] = { words: 600, drafts: {}, goal: 500 };
  log.days[localKey(1)] = { words: 40, drafts: {}, goal: 500 };
  return log;
}

function calendarBox(page) {
  return page.evaluate(function (keys) {
    var modal = document.querySelector('#chainModal .wo-modal').getBoundingClientRect();
    var grid = document.getElementById('chainGrid').getBoundingClientRect();
    var goal = document.querySelector('[data-day="' + keys[0] + '"]');
    var wrote = document.querySelector('[data-day="' + keys[1] + '"]');
    var probe = document.createElement('span');
    probe.style.color = 'var(--wo-accent)';
    document.body.appendChild(probe);
    var accent = getComputedStyle(probe).color;
    probe.remove();
    var cells = Array.prototype.map.call(document.querySelectorAll('#chainGrid tbody tr:first-child .wo-chain-day'), function (c) {
      return c.getBoundingClientRect();
    });
    return {
      modal: { left: modal.left, right: modal.right, top: modal.top, bottom: modal.bottom },
      grid: { left: grid.left, right: grid.right },
      cells: cells.map(function (r) { return { left: r.left, top: r.top, width: r.width, height: r.height }; }),
      goalBg: getComputedStyle(goal).backgroundColor,
      wroteBg: getComputedStyle(wrote).backgroundColor,
      accent: accent,
      focus: document.activeElement.id,
      innerWidth: window.innerWidth, innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth
    };
  }, [localKey(0), localKey(1)]);
}

async function openCalendar(page) {
  await page.click('#statsPillBtn');
  await page.click('#chainCalendarBtn');
  await page.waitForSelector('#chainModal:not(.wo-hidden)');
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', the chain calendar shows a month in a row of seven, goal days in the accent, writing days lighter', async function () {
    var app = await openWith({ theme: theme, dailyGoal: 500, chainCalendar: true }, { log: chainLog() });
    await openCalendar(app.page);
    var box = await calendarBox(app.page);
    assert.equal(box.focus, 'chainHeading', 'focus moves into the calendar');
    assert.equal(box.cells.length, 7);
    box.cells.forEach(function (c, i) {
      assert.equal(c.top, box.cells[0].top, 'one row');
      assert.ok(c.width >= 24 && c.height >= 24, 'a day big enough to see');
      if (i) assert.ok(c.left > box.cells[i - 1].left, 'Monday to Sunday, left to right');
    });
    assert.equal(box.goalBg, box.accent, 'the goal met: a full mark in the accent');
    assert.notEqual(box.wroteBg, box.goalBg, 'some writing: a lighter mark');
    assert.notEqual(box.wroteBg, 'rgba(0, 0, 0, 0)');
    await app.page.keyboard.press('Escape');
    await app.page.waitForSelector('#chainModal.wo-hidden', { state: 'attached' });
    assert.equal(await app.page.evaluate(function () { return document.activeElement.id; }), 'statsPillBtn', 'focus goes back to the word count');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

test('on a phone, the chain calendar fits the screen', async function () {
  var app = await openWith({ dailyGoal: 500, chainCalendar: true }, { viewport: PHONE, log: chainLog() });
  await app.page.evaluate(function () { document.getElementById('chainCalendarBtn').click(); });
  await app.page.waitForSelector('#chainModal:not(.wo-hidden)');
  var box = await calendarBox(app.page);
  assert.ok(box.modal.left >= 0 && box.modal.right <= PHONE.width, 'within the screen: ' + JSON.stringify(box.modal));
  assert.ok(box.grid.right <= box.modal.right);
  assert.ok(box.cells[6].left + box.cells[6].width <= PHONE.width, 'Sunday is on the screen');
  assert.ok(box.scrollWidth <= PHONE.width, 'no sideways scroll');
  await app.context.close();
});

test('the chain calendar is off until turned on: not in the count popover or the Tools menu', async function () {
  var app = await openWith({ dailyGoal: 500 });
  await app.page.click('#statsPillBtn');
  assert.equal(await app.page.isVisible('#chainCalendarBtn'), false);
  await app.page.click('#toolsMenuBtn');
  assert.equal(await app.page.isVisible('#menuChainCalendar'), false);
  await app.context.close();
  var on = await openWith({ chainCalendar: true });
  await on.page.click('#toolsMenuBtn');
  await on.page.click('#menuChainCalendar');
  await on.page.waitForSelector('#chainModal:not(.wo-hidden)');
  await on.page.click('#closeChainBtn');
  assert.equal(await on.page.evaluate(function () { return document.activeElement.id; }), 'toolsMenuBtn');
  await on.context.close();
});

// Slice K3: sprints and the keep-going nudge.

var MINUTE = 60 * 1000;

function sprintBox(page) {
  return page.evaluate(function () {
    var bar = document.getElementById('sprintBar');
    var fill = document.getElementById('sprintBarFill');
    var b = bar.getBoundingClientRect();
    var probe = document.createElement('span');
    probe.style.color = 'var(--wo-accent)';
    document.body.appendChild(probe);
    var accent = getComputedStyle(probe).color;
    probe.remove();
    return {
      display: getComputedStyle(bar).display,
      top: b.top, bottom: b.bottom, left: b.left, width: b.width, height: b.height,
      fillWidth: fill.getBoundingClientRect().width, fill: getComputedStyle(fill).backgroundColor, accent: accent,
      innerWidth: window.innerWidth, innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth
    };
  });
}

async function startSprint(page, minutes) {
  await page.click('#statsPillBtn');
  await page.click('#sprintBtn');
  await page.waitForSelector('#sprintModal:not(.wo-hidden)');
  await page.click('[data-sprint-minutes="' + minutes + '"]');
  await page.waitForSelector('#sprintBar:not(.wo-hidden)');
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', a sprint runs a slim bar along the very bottom, in the theme\'s accent', async function () {
    var app = await openWith({ theme: theme, sprints: true });
    await startSprint(app.page, 25);
    assert.equal(await app.page.evaluate(function () { return document.activeElement.id; }), 'statsPillBtn', 'focus goes back where it was');
    var box = await sprintBox(app.page);
    assert.notEqual(box.display, 'none');
    assert.equal(box.height, 3);
    assert.equal(box.bottom, box.innerHeight, 'along the very bottom');
    assert.equal(box.left, 0);
    assert.equal(box.width, box.innerWidth);
    assert.equal(box.fill, box.accent, 'theme-coloured');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

test('a sprint runs to its end: the bar fills, then goes, and the result is shown and logged', async function () {
  var app = await openWith({ sprints: true }, { clock: true });
  await app.page.click('.wo-editable');
  await startSprint(app.page, 15);
  await app.page.click('.wo-block:last-child .wo-editable');
  await write(app.page, 'one two three');
  await app.page.clock.fastForward(5 * MINUTE);
  await app.page.waitForFunction(function () { return Number(document.getElementById('sprintBar').getAttribute('aria-valuenow')) >= 33; });
  await app.page.clock.fastForward(10 * MINUTE + 2000);
  await app.page.waitForSelector('#sprintBar.wo-hidden', { state: 'attached' });
  var toast = await app.page.textContent('#toastContainer');
  assert.match(toast, /15-minute sprint: 3 words\./);
  var log = await app.page.evaluate(function () { return JSON.parse(localStorage.getItem('writeon_log_v1')); });
  var day = log.days[Object.keys(log.days)[0]];
  assert.equal(day.sprints.length, 1);
  assert.equal(day.sprints[0].minutes, 15);
  assert.equal(day.sprints[0].words, 3);
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('on a phone, the sprint dialog and its bar fit the screen', async function () {
  var app = await openWith({ sprints: true }, { viewport: PHONE });
  await app.page.evaluate(function () { document.getElementById('sprintBtn').click(); });
  await app.page.waitForSelector('#sprintModal:not(.wo-hidden)');
  var modal = await app.page.evaluate(function () {
    var r = document.querySelector('.wo-sprint-modal').getBoundingClientRect();
    return { left: r.left, right: r.right };
  });
  assert.ok(modal.left >= 0 && modal.right <= PHONE.width, 'within the screen: ' + JSON.stringify(modal));
  await app.page.click('[data-sprint-minutes="45"]');
  var box = await sprintBox(app.page);
  assert.equal(box.width, PHONE.width);
  assert.ok(box.scrollWidth <= PHONE.width, 'no sideways scroll');
  await app.context.close();
});

function nudgeState(page) {
  return page.evaluate(function () {
    var edges = document.getElementById('nudgeEdges');
    var s = getComputedStyle(edges);
    var r = edges.getBoundingClientRect();
    return {
      dim: edges.classList.contains('wo-nudge-dim'),
      pointerEvents: s.pointerEvents,
      transition: s.transitionDuration,
      width: r.width, height: r.height,
      innerWidth: window.innerWidth, innerHeight: window.innerHeight
    };
  });
}

test('after a pause the edges dim slowly over the whole page, clicks go through, and typing brings the page back', async function () {
  var app = await openWith({ nudge: true, nudgeAfter: 30 }, { clock: true });
  await app.page.click('.wo-block:last-child .wo-editable');
  await write(app.page, 'The boats came in');
  await app.page.clock.fastForward(31000);
  await app.page.waitForFunction(function () { return document.getElementById('nudgeEdges').classList.contains('wo-nudge-dim'); });
  var dim = await nudgeState(app.page);
  assert.equal(dim.pointerEvents, 'none', 'it lets every click through');
  assert.equal(dim.transition, '20s', 'it dims slowly');
  assert.equal(dim.width, dim.innerWidth);
  assert.equal(dim.height, dim.innerHeight);
  await app.page.click('.wo-block:last-child .wo-editable');
  await write(app.page, ' late');
  var back = await nudgeState(app.page);
  assert.equal(back.dim, false, 'typing brings the page back');
  var text = await app.page.textContent('.wo-block:last-child .wo-editable');
  assert.match(text, /The boats came in late/, 'nothing deleted');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('with reduced motion asked for, the nudge and the sprint bar do not move: no fading, no easing', async function () {
  var app = await openWith({ nudge: true, nudgeAfter: 30, sprints: true }, { clock: true, reducedMotion: 'reduce' });
  await app.page.click('.wo-block:last-child .wo-editable');
  await write(app.page, 'The boats came in');
  await app.page.clock.fastForward(31000);
  await app.page.waitForFunction(function () { return document.getElementById('nudgeEdges').classList.contains('wo-nudge-dim'); });
  var dim = await nudgeState(app.page);
  assert.ok(parseFloat(dim.transition) < 0.001, 'no fading');
  var fillTransition = await app.page.evaluate(function () { return getComputedStyle(document.getElementById('sprintBarFill')).transitionDuration; });
  assert.ok(parseFloat(fillTransition) < 0.001, 'no easing');
  await app.context.close();
});

// Slice K4: milestones in the calendar, and the weekly recap.

/** The day `days` after the Monday `weeks` weeks before this week's, as YYYY-MM-DD, local. */
function weekKey(weeks, days) {
  var d = new Date();
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) - weeks * 7 + days, 12);
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function recapLog() {
  var log = { days: {}, celebrated: '' };
  log.days[weekKey(1, 1)] = { words: 1200, drafts: { a: 1200 }, goal: 0, sprints: [{ minutes: 25, words: 400, endedAt: 1 }] };
  return log;
}

function recapBox(page) {
  return page.evaluate(function () {
    var card = document.getElementById('recapCard');
    var r = card.getBoundingClientRect();
    var style = getComputedStyle(card);
    return {
      display: style.display, left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      animation: style.animationDuration, border: style.borderTopColor, bg: style.backgroundColor,
      bodyBg: getComputedStyle(document.body).backgroundColor, ink: style.color,
      lines: document.querySelectorAll('#recapLines li').length,
      focus: document.activeElement ? document.activeElement.id : '',
      innerWidth: window.innerWidth, innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth
    };
  });
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', the weekly recap is one card in the corner, over the page, and the dismiss button puts it away', async function () {
    var app = await openWith({ theme: theme, weeklyRecap: true }, { log: recapLog() });
    var box = await recapBox(app.page);
    assert.notEqual(box.display, 'none');
    assert.equal(box.lines, 4);
    assert.ok(box.right <= box.innerWidth && box.bottom <= box.innerHeight, 'on the screen: ' + JSON.stringify(box));
    assert.notEqual(box.ink, box.bg, 'its text shows against it');
    assert.notEqual(box.focus, 'recapDismissBtn', 'it does not take the focus');
    await app.page.click('#recapDismissBtn');
    assert.equal(await app.page.isVisible('#recapCard'), false);
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

test('on a phone, the recap fits the screen; Esc from inside puts it away', async function () {
  var app = await openWith({ weeklyRecap: true }, { log: recapLog(), viewport: PHONE });
  var box = await recapBox(app.page);
  assert.ok(box.left >= 0 && box.right <= PHONE.width, 'within the screen: ' + JSON.stringify(box));
  assert.ok(box.scrollWidth <= PHONE.width, 'no sideways scroll');
  await app.page.focus('#recapDismissBtn');
  await app.page.keyboard.press('Escape');
  assert.equal(await app.page.isVisible('#recapCard'), false);
  await app.context.close();
});

test('the recap fades in, and with reduced motion asked for it simply appears', async function () {
  var moving = await openWith({ weeklyRecap: true }, { log: recapLog() });
  assert.ok(parseFloat((await recapBox(moving.page)).animation) > 0.1, 'a short fade');
  await moving.context.close();
  var still = await openWith({ weeklyRecap: true }, { log: recapLog(), reducedMotion: 'reduce' });
  assert.ok(parseFloat((await recapBox(still.page)).animation) < 0.001, 'no fade');
  await still.context.close();
});

test('a milestone is a small dot at the corner of its day in the calendar', async function () {
  var log = { days: {}, celebrated: '' };
  for (var n = 7; n >= 1; n -= 1) log.days[localKey(n)] = { words: 200, drafts: {}, goal: 0 };
  var app = await openWith({ chainCalendar: true, chainRestDays: [], chainFreezes: 0, milestones: true }, { log: log });
  await openCalendar(app.page);
  var dot = await app.page.evaluate(function (key) {
    var day = document.querySelector('[data-day="' + key + '"]');
    if (!day) return null;
    var after = getComputedStyle(day, '::after');
    return { content: after.content, width: after.width, bg: after.backgroundColor, label: day.getAttribute('aria-label') };
  }, localKey(1));
  if (dot) { // yesterday may sit in last month's page of the calendar
    assert.notEqual(dot.content, 'none');
    assert.equal(dot.width, '7px');
    assert.notEqual(dot.bg, 'rgba(0, 0, 0, 0)');
    assert.match(dot.label, /Milestone: a 7-day chain/);
  }
  assert.equal(await app.page.isVisible('#chainMilestoneLegend'), true);
  await app.context.close();
});

// Where you left off (slice K5): the caret back at the last edit, in focus, and the last line faint
// along the bottom of the window, inside it on a phone, fading in unless reduced motion is asked for.

/** Writes in a draft, opens another, then opens the first again. */
async function leaveAndReturn(page, text) {
  var first = await page.evaluate(function () { return window.WriteOnApp.getState().activeDocId; });
  await write(page, text);
  await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await saved(page);
  await page.evaluate(function (id) { window.WriteOnApp.switchDraft(id); }, first);
}

/** Waits out the note's fade (K7): 0.3 s, so well inside a second. */
function noteGone(page) {
  return page.waitForFunction(function () {
    return getComputedStyle(document.getElementById('leftOffNote')).display === 'none';
  }, null, { timeout: 1000 });
}

function leftOffBox(page) {
  return page.evaluate(function () {
    var note = document.getElementById('leftOffNote');
    var r = note.getBoundingClientRect();
    var active = document.activeElement;
    var sel = window.getSelection();
    var range = document.createRange();
    if (active && active.classList.contains('wo-editable') && sel.rangeCount) {
      range.selectNodeContents(active);
      range.setEnd(sel.focusNode, sel.focusOffset);
    }
    var probe = document.createElement('span');
    probe.style.color = 'var(--wo-ink)';
    document.body.appendChild(probe);
    var ink = getComputedStyle(probe).color;
    probe.remove();
    var s = getComputedStyle(note);
    var button = document.getElementById('leftOffBtn');
    var b = getComputedStyle(button);
    var bar = document.querySelector('.wo-mobile-bar');
    var barRect = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect() : null;
    return {
      display: s.display, opacity: Number(s.opacity), color: b.color, ink: ink,
      transition: parseFloat(s.transitionDuration), pointerEvents: b.pointerEvents,
      buttonHeight: button.getBoundingClientRect().height,
      barTop: barRect ? barRect.top : null,
      text: note.textContent,
      left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      innerWidth: window.innerWidth, innerHeight: window.innerHeight,
      focusInEditable: Boolean(active && active.classList.contains('wo-editable')),
      caretOffset: range.toString().length, editableText: active ? active.textContent : ''
    };
  });
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', a draft opens with the caret at the last edit and the last line faint in the ink colour', async function () {
    var app = await openWith({ theme: theme, leftOff: true });
    await leaveAndReturn(app.page, 'The tide turned. We rowed home');
    await app.page.waitForTimeout(500);
    var box = await leftOffBox(app.page);
    assert.equal(box.focusInEditable, true, 'the caret is in the page, ready to write');
    assert.equal(box.caretOffset, box.editableText.length, 'at the end of what was written');
    assert.notEqual(box.display, 'none');
    assert.match(box.text, /We rowed home/);
    assert.equal(box.color, box.ink, 'the theme\'s ink');
    assert.ok(box.opacity > 0.3 && box.opacity < 0.8, 'faint: ' + box.opacity);
    assert.equal(box.pointerEvents, 'auto', 'a tap on it takes the writer back (K7)');
    assert.ok(box.bottom <= box.innerHeight && box.left >= 0 && box.right <= box.innerWidth, 'inside the window');

    await write(app.page, '.');
    await noteGone(app.page);
    assert.equal((await leftOffBox(app.page)).display, 'none', 'writing puts it away (it fades out first, K7)');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

test('on a phone, a long last line fits the screen', async function () {
  var app = await openWith({ leftOff: true }, { viewport: PHONE });
  await leaveAndReturn(app.page, 'Somewhere past the breakwater the long swell lifted the boat and set it down again and again until nobody spoke');
  await app.page.waitForTimeout(500);
  var box = await leftOffBox(app.page);
  assert.notEqual(box.display, 'none');
  assert.ok(box.left >= 16 - 0.5 && box.right <= box.innerWidth - 16 + 0.5, 'a 16 px gutter each side: ' + box.left + '..' + box.right);
  assert.ok(box.bottom <= box.innerHeight);
  await app.context.close();
});

test('after a reload the open draft starts at the last edit; off, it opens as before', async function () {
  var app = await openWith({ leftOff: true });
  await write(app.page, 'Rain on the slates');
  await app.page.reload();
  await app.page.waitForSelector('.wo-editable');
  await app.page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  var box = await leftOffBox(app.page);
  assert.equal(box.focusInEditable, true);
  assert.equal(box.caretOffset, 'Rain on the slates'.length);
  assert.match(box.text, /Rain on the slates/);
  await app.context.close();

  var off = await openWith({});
  await leaveAndReturn(off.page, 'Rain on the slates');
  var offBox = await leftOffBox(off.page);
  assert.equal(offBox.display, 'none');
  assert.equal(offBox.focusInEditable, false, 'opening a draft leaves the focus where it was, as before');
  await off.context.close();
});

test('the last line fades in, and with reduced motion asked for it simply appears', async function () {
  var moving = await openWith({ leftOff: true });
  await leaveAndReturn(moving.page, 'Gulls');
  assert.ok((await leftOffBox(moving.page)).transition > 0.1);
  await moving.context.close();

  var still = await openWith({ leftOff: true }, { reducedMotion: 'reduce' });
  await leaveAndReturn(still.page, 'Gulls');
  assert.ok((await leftOffBox(still.page)).transition < 0.001);
  await still.context.close();
});

// K7: the note clears itself. A tap on it takes the writer back to the place, typing fades it,
// and it sits clear of the bottom bars, at the iPad's width and a phone's, by touch.

/** The caret moved to the very start of the draft, as a tap elsewhere would leave it. */
function caretToStart(page) {
  return page.evaluate(function () {
    var first = document.querySelector('#editorContainer .wo-editable');
    first.focus();
    var range = document.createRange();
    range.setStart(first, 0);
    range.collapse(true);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
}

[{ name: 'an iPad', viewport: { width: 1180, height: 820 } }, { name: 'a phone', viewport: PHONE }].forEach(function (screen) {
  test('on ' + screen.name + ', a tap on the note takes the writer back to the place; typing fades it; it clears the bottom bar', async function () {
    var app = await openWith({ leftOff: true }, { viewport: screen.viewport, hasTouch: true });
    await leaveAndReturn(app.page, 'The tide turned. We rowed home');
    await app.page.waitForTimeout(500);
    var box = await leftOffBox(app.page);
    assert.notEqual(box.display, 'none');
    assert.ok(box.buttonHeight >= 44, 'a 44 px target: ' + box.buttonHeight);
    assert.ok(box.bottom <= box.innerHeight && box.left >= 0 && box.right <= box.innerWidth, 'inside the window');
    if (box.barTop !== null) assert.ok(box.bottom <= box.barTop, 'above the bottom bar: ' + box.bottom + ' / ' + box.barTop);

    await caretToStart(app.page);
    assert.equal((await leftOffBox(app.page)).caretOffset, 0, 'the caret has moved away');
    await app.page.tap('#leftOffBtn');
    await app.page.waitForTimeout(100);
    box = await leftOffBox(app.page);
    assert.equal(box.focusInEditable, true, 'the caret is in the text');
    assert.equal(box.caretOffset, box.editableText.length, 'back where the writer left off');
    assert.equal(box.display, 'none', 'and the note has gone');

    await app.page.evaluate(function () {
      var app = window.WriteOnApp;
      var here = app.getState().activeDocId;
      app.createNewDraft();
      app.switchDraft(here);
    });
    await app.page.waitForTimeout(500);
    assert.notEqual((await leftOffBox(app.page)).display, 'none', 'shown again on opening');
    await app.page.keyboard.type('!');
    await app.page.waitForTimeout(500);
    assert.equal((await leftOffBox(app.page)).display, 'none', 'typing fades it away');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

test('the note fades out unless reduced motion is asked for', async function () {
  var moving = await openWith({ leftOff: true });
  await leaveAndReturn(moving.page, 'Gulls');
  await moving.page.waitForTimeout(500);
  await moving.page.keyboard.type('!');
  var fading = await moving.page.evaluate(function () {
    var s = getComputedStyle(document.getElementById('leftOffNote'));
    return { display: s.display, transition: parseFloat(s.transitionDuration) };
  });
  assert.notEqual(fading.display, 'none', 'still there while it fades');
  assert.ok(fading.transition > 0.1);
  await moving.page.waitForTimeout(500);
  assert.equal((await leftOffBox(moving.page)).display, 'none', 'then gone');
  await moving.context.close();

  var still = await openWith({ leftOff: true }, { reducedMotion: 'reduce' });
  await leaveAndReturn(still.page, 'Gulls');
  await still.page.keyboard.type('!');
  var at = await still.page.evaluate(function () {
    return parseFloat(getComputedStyle(document.getElementById('leftOffNote')).transitionDuration);
  });
  assert.ok(at < 0.001);
  await still.context.close();
});

// The starter (slice K6): three cards dealt on the page when asked, in a row on a desktop and one
// above another on a phone, in the theme's colours; the first card takes the focus, and Esc gives
// it back to the text.

async function dealStarter(page) {
  await page.click('#starterBtn');
  await page.waitForSelector('#starterDeal:not(.wo-hidden)');
}

function starterBox(page) {
  return page.evaluate(function () {
    function colourOf(value) {
      var probe = document.createElement('span');
      probe.style.color = value;
      document.body.appendChild(probe);
      var c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    }
    var deal = document.getElementById('starterDeal');
    var cards = Array.prototype.map.call(document.querySelectorAll('#starterCards .wo-starter-card'), function (c) {
      var r = c.getBoundingClientRect();
      var s = getComputedStyle(c);
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, color: s.color, border: s.borderTopColor, transition: parseFloat(s.transitionDuration), pressed: c.getAttribute('aria-pressed') };
    });
    var active = document.activeElement;
    return {
      display: getComputedStyle(deal).display,
      cards: cards,
      ink: colourOf('var(--wo-ink)'),
      accent: colourOf('var(--wo-accent)'),
      hintColor: getComputedStyle(deal.querySelector('.wo-starter-hint')).color,
      focusOnCard: Boolean(active && active.classList.contains('wo-starter-card')),
      focusInEditable: Boolean(active && active.classList.contains('wo-editable')),
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth
    };
  });
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', the starter deals three cards in a row in the ink colour; a picked card is outlined in the accent; Esc gives the focus back', async function () {
    var app = await openWith({ theme: theme, starter: true });
    await dealStarter(app.page);
    var box = await starterBox(app.page);
    assert.notEqual(box.display, 'none');
    assert.equal(box.cards.length, 3);
    assert.equal(box.focusOnCard, true, 'the first card has the focus');
    assert.ok(Math.abs(box.cards[0].top - box.cards[2].top) < 1, 'in a row');
    assert.ok(box.cards[0].right <= box.cards[1].left && box.cards[1].right <= box.cards[2].left);
    box.cards.forEach(function (c) { assert.equal(c.color, box.ink, 'the theme\'s ink'); });
    assert.equal(box.hintColor, box.ink, 'small text in the ink, for contrast');

    await app.page.keyboard.press('Enter');
    var picked = await starterBox(app.page);
    assert.equal(picked.cards[0].pressed, 'true', 'Enter on a card picks it');
    assert.equal(picked.cards[0].border, picked.accent);

    await app.page.keyboard.press('Escape');
    var away = await starterBox(app.page);
    assert.equal(away.display, 'none');
    assert.equal(away.focusInEditable, true, 'back in the text');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

test('on a phone, the starter\'s cards stand one above another and fit the screen', async function () {
  var app = await openWith({ starter: true }, { viewport: PHONE });
  await app.page.evaluate(function () { document.getElementById('starterBtn').click(); });
  await app.page.waitForSelector('#starterDeal:not(.wo-hidden)');
  var box = await starterBox(app.page);
  assert.equal(box.cards.length, 3);
  assert.ok(box.cards[0].bottom <= box.cards[1].top && box.cards[1].bottom <= box.cards[2].top, 'stacked');
  box.cards.forEach(function (c) { assert.ok(c.left >= 0 && c.right <= box.innerWidth, 'inside the screen'); });
  assert.ok(box.scrollWidth <= box.innerWidth, 'no sideways scroll');
  await app.context.close();
});

// K6b: with an AI key set, a fourth card asks AI for three more. It takes the theme's ink, fits a
// phone, and its answer's first card takes the focus. The provider is stubbed by a route: nothing
// leaves the machine.

var AI_STARTERS = JSON.stringify({
  choices: [{ message: { content: JSON.stringify([
    { title: 'The site visit', topic: 'What a site visit shows that drawings don’t.', first: 'We walked in.', shape: 'Arrive → see', kind: 'work' },
    { title: 'Slow tools', topic: 'Why slower tools make better work.', first: 'Fast is overrated.', shape: 'Claim → case', kind: 'thinking' },
    { title: 'Morning walk', topic: 'Your walk to work, in ten lines.', first: 'It was dark.', shape: 'Ten lines', kind: 'warm-up' }
  ]) } }]
});

async function withAiKey(page) {
  await page.route('https://api.openai.com/**', function (route) {
    route.fulfill({ status: 200, contentType: 'application/json', body: AI_STARTERS });
  });
  await page.evaluate(function () {
    var s = window.WriteOnApp.getState().settings;
    s.provider = 'openai';
    s.apiKey = 'test-key';
  });
}

['light', 'jason-midnight'].forEach(function (theme) {
  test('in ' + theme + ', with a key set, a fourth card asks AI in the ink colour; its three come in with the first focused', async function () {
    var app = await openWith({ theme: theme, starter: true });
    await withAiKey(app.page);
    await dealStarter(app.page);
    var box = await starterBox(app.page);
    assert.equal(box.cards.length, 4);
    assert.equal(box.cards[3].color, box.ink);
    await app.page.click('#starterAskAi');
    await app.page.waitForSelector('[data-starter-id^="ai-"]');
    var more = await starterBox(app.page);
    assert.equal(more.cards.length, 7, 'three dealt, three from AI and the card that asks');
    assert.equal(more.focusOnCard, true);
    assert.equal(await app.page.evaluate(function () { return document.activeElement.getAttribute('data-starter-id'); }), 'ai-the-site-visit');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

test('on a phone, the card that asks AI fits the screen below the others', async function () {
  var app = await openWith({ starter: true }, { viewport: PHONE });
  await withAiKey(app.page);
  await app.page.evaluate(function () { document.getElementById('starterBtn').click(); });
  await app.page.waitForSelector('#starterAskAi');
  var box = await starterBox(app.page);
  assert.equal(box.cards.length, 4);
  assert.ok(box.cards[2].bottom <= box.cards[3].top, 'stacked below');
  assert.ok(box.cards[3].left >= 0 && box.cards[3].right <= box.innerWidth, 'inside the screen');
  assert.ok(box.scrollWidth <= box.innerWidth, 'no sideways scroll');
  await app.context.close();
});

test('the starter\'s cards ease their outline, and with reduced motion asked for they do not', async function () {
  var moving = await openWith({ starter: true });
  await dealStarter(moving.page);
  assert.ok((await starterBox(moving.page)).cards[0].transition > 0.1);
  await moving.context.close();

  var still = await openWith({ starter: true }, { reducedMotion: 'reduce' });
  await dealStarter(still.page);
  assert.ok((await starterBox(still.page)).cards[0].transition < 0.001);
  await still.context.close();
});
