'use strict';

// The cut, removal 19, as drawn: a writer who had chosen another typeface, marker and line length sees
// the look's own in each of the four themes and in each cut theme, and what they chose stays stored:
// offline, and on the hosted app with an account the page keeps in step with.
var test = require('node:test');
var assert = require('node:assert/strict');
var kit = require('./helpers/chromium.js');
var runInvite = require('../server/invite.js').run;

var offline = kit.staticPage();
var hosted = kit.hostedApp();

var HAD = { font: 'mono', highlight: 'superscript', lineLength: 'wide' };
var CREAM = { face: 'Inter (embedded)', marker: 'squiggle', size: 19 };
var IVORY = { face: 'Alegreya Sans (embedded)', marker: 'dotted', size: 21 };
var THEMES = {
  'tock-light': CREAM, 'tock-dark': CREAM, 'gwilym-light': IVORY, 'gwilym-dark': IVORY,
  light: CREAM, dark: CREAM, 'jason-midnight': CREAM, 'fizzy-light': CREAM, 'fizzy-dark': CREAM
};

/** Stored before the page is first opened, and left alone after. */
function seed(context, settings) {
  return context.addInitScript(function (s) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', s);
  }, JSON.stringify(settings));
}

function kept(page) {
  return page.evaluate(function () {
    var s = JSON.parse(localStorage.getItem('writeon_settings_v1'));
    return { font: s.font, highlight: s.highlight, lineLength: s.lineLength };
  });
}

/** The face a paragraph is drawn in, the marker its take has, and the width of the text column. */
async function drawn(context, page) {
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  var root = (await cdp.send('DOM.getDocument')).root;
  var node = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#editorContainer .wo-block[data-type="p"] .wo-editable' });
  var fonts = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId })).fonts.filter(function (f) { return f.isCustomFont; });
  await cdp.detach();
  var look = await page.evaluate(function () {
    var take = document.querySelector('#editorContainer .wo-alt');
    var s = getComputedStyle(take);
    var dots = getComputedStyle(take.querySelector('.wo-alt-dots')).display !== 'none';
    var count = getComputedStyle(take.querySelector('.wo-alt-badge')).display !== 'none';
    return {
      marker: /svg/.test(s.backgroundImage) && dots && !count ? 'squiggle' : s.borderBottomStyle === 'dotted' && count && !dots ? 'dotted' : 'neither',
      sheet: document.getElementById('pageView').getBoundingClientRect().width
    };
  });
  return { face: fonts.map(function (f) { return f.familyName + ' (embedded)'; }).join(), marker: look.marker, sheet: look.sheet };
}

function assertLook(seen, look, where) {
  assert.equal(seen.face, look.face, where);
  assert.equal(seen.marker, look.marker, where);
  assert.ok(Math.abs(seen.sheet - (28.2 * look.size + 130)) < 0.1, where + ': ' + seen.sheet);
}

test('offline: every theme is drawn in its own typeface and marker at one line length, whatever was chosen', async function () {
  for (var theme of Object.keys(THEMES)) {
    var context = await offline.browser.newContext({ viewport: { width: 1440, height: 900 } });
    await seed(context, Object.assign({ theme: theme, fontSize: THEMES[theme].size }, HAD));
    var page = await context.newPage();
    await page.goto(offline.baseUrl);
    await page.waitForSelector('html[data-booted]');
    assertLook(await drawn(context, page), THEMES[theme], theme);
    assert.deepEqual(await kept(page), HAD, theme);
    await context.close();
  }
});

test('on the hosted app, signed in: the choices are as stored after a sync, a setting changed, a theme picked and a reload, and are never sent', async function () {
  var person = await kit.watched(hosted.browser, hosted.origin, { passkeys: true, context: { viewport: { width: 1440, height: 900 } } });
  var page = person.page;
  var sent = [];
  page.on('request', function (r) { if (r.method() !== 'GET') sent.push({ path: new URL(r.url()).pathname, body: r.postData() || '' }); });
  await seed(person.context, Object.assign({ theme: 'light', fontSize: 19 }, HAD));
  await page.goto(runInvite(hosted.env, [], function () {}).url);
  await page.waitForSelector('html[data-booted]');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await page.fill('#accountName', 'Writer');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  assert.deepEqual(await kept(page), HAD, 'after signing in');

  // A setting that follows the account, changed here, and the account's own, changed elsewhere.
  await page.click('#settingsTab-goals');
  await page.fill('#settingDailyGoal', '300');
  await page.press('#settingDailyGoal', 'Tab');
  await page.waitForFunction(function () { return fetch('/api/settings/goals').then(function (r) { return r.json(); }).then(function (a) { return Boolean(a.goals) && a.goals.dailyGoal === 300; }); });
  assert.deepEqual(await kept(page), HAD, 'after a sync');
  assertLook(await drawn(person.context, page), CREAM, 'a stored light');

  await page.click('#settingsTab-appearance');
  await page.locator('#settingTheme .wo-choice', { hasText: 'Light, ivory with red' }).click();
  await page.waitForSelector('html[data-theme="gwilym-light"]:not(.wo-look-easing)');
  assert.deepEqual(await kept(page), HAD, 'after picking a theme');
  await page.reload();
  await page.waitForSelector('html[data-booted]');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  assertLook(await drawn(person.context, page), IVORY, 'the theme picked');
  assert.deepEqual(await kept(page), HAD, 'after a reload');

  assert.ok(sent.some(function (r) { return r.path === '/api/settings/goals'; }), 'the goals went to the account');
  assert.deepEqual(sent.filter(function (r) { return /superscript|"lineLength"|"font"/.test(r.body); }), [], 'the choices did not');
  assert.deepEqual(person.seen.problems, []);
  await person.context.close();
});
