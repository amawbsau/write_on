'use strict';

// Settings in sections and the Publish Studio's fit (slice 8 of
// docs/reviews/2026-12-11-ui-slices.md, mockup 5), in jsdom: the section list and its panels,
// switches beside their labels, Close. Painting and layout are checked in Chromium.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

// DR6 (issue #21): Writing split into Writing, Goals & habits and Checks.
var SECTIONS = ['Appearance', 'Writing', 'Goals & habits', 'Checks', 'Suggestions & AI', 'Publishing', 'Shortcuts', 'Library & backup'];

function open() {
  var ctx = appDom.open();
  ctx.doc.getElementById('settingsBtn').click();
  return ctx;
}

function shown(doc, node) {
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
}

function tabs(doc) {
  // The tabs shown: Account is the last only on the hosted app (slice U10), not on this page.
  return Array.prototype.slice.call(doc.querySelectorAll('#settingsSections [role="tab"]:not(.wo-hidden)'));
}

function shownPanels(doc) {
  return Array.prototype.filter.call(doc.querySelectorAll('#settingsModal [role="tabpanel"]'), function (p) {
    return shown(doc, p);
  });
}

test('Settings lists its sections and shows one at a time, Appearance first', async function () {
  var ctx = open();
  var list = tabs(ctx.doc);
  assert.deepEqual(list.map(function (t) { return t.textContent.trim(); }), SECTIONS);
  assert.equal(ctx.doc.getElementById('settingsSections').getAttribute('role'), 'tablist');
  assert.equal(list[0].getAttribute('aria-selected'), 'true');
  assert.equal(shownPanels(ctx.doc).length, 1);
  assert.equal(shownPanels(ctx.doc)[0].getAttribute('aria-labelledby'), list[0].id);

  list.forEach(function (tab, i) {
    tab.click();
    var panels = shownPanels(ctx.doc);
    assert.equal(panels.length, 1, SECTIONS[i] + ' shows one panel');
    assert.equal(panels[0].id, tab.getAttribute('aria-controls'));
    assert.equal(tab.getAttribute('aria-selected'), 'true');
    assert.equal(tab.tabIndex, 0);
    list.forEach(function (other) { if (other !== tab) assert.equal(other.tabIndex, -1); });
  });
  await appDom.closeApp(ctx.dom);
});

test('the arrow keys move along the section list and show each section', async function () {
  var ctx = open();
  var list = tabs(ctx.doc);
  list[0].focus();
  list[0].dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(ctx.doc.activeElement, list[1]);
  assert.equal(shownPanels(ctx.doc)[0].id, list[1].getAttribute('aria-controls'));
  list[1].dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  assert.equal(ctx.doc.activeElement, list[list.length - 1]);
  await appDom.closeApp(ctx.dom);
});

test('each section holds its settings, and the shortcuts list keeps its place', async function () {
  var ctx = open();
  var where = {
    settingTheme: 'Appearance', settingFont: 'Appearance', settingHighlight: 'Appearance', settingFontSize: 'Appearance',
    settingHighContrast: 'Appearance', settingGhostOpacity: 'Appearance', settingMinimalChrome: 'Appearance',
    settingSmartTypography: 'Writing', settingSpellcheck: 'Writing', settingAudio: 'Writing', formatDraftTypographyBtn: 'Writing',
    settingReadAloudVoice: 'Writing', settingSnapshotKeep: 'Writing', settingLeftOff: 'Writing',
    settingDailyGoal: 'Goals & habits', settingGoalBar: 'Goals & habits', settingGoalConfetti: 'Goals & habits',
    settingChainCalendar: 'Goals & habits', settingChainRest1: 'Goals & habits', settingChainFreezes: 'Goals & habits',
    settingChainBy: 'Goals & habits', settingChainWeekDays: 'Goals & habits', settingSprints: 'Goals & habits',
    settingNudge: 'Goals & habits', settingNudgeAfter: 'Goals & habits', settingMilestones: 'Goals & habits',
    settingWeeklyRecap: 'Goals & habits', settingStarter: 'Goals & habits', settingLawWeek: 'Goals & habits',
    settingPhraseListChecks: 'Checks', settingPhraseWatchList: 'Checks', settingPhraseNeverCheck: 'Checks', settingJargonGlossary: 'Checks',
    settingProvider: 'Suggestions & AI', forgetCredentialsBtn: 'Suggestions & AI',
    settingsPublishBtn: 'Publishing', shortcutsList: 'Shortcuts', settingsBackupBtn: 'Library & backup'
  };
  Object.keys(where).forEach(function (id) {
    var panel = ctx.doc.getElementById(id).closest('[role="tabpanel"]');
    var tab = ctx.doc.getElementById(panel.getAttribute('aria-labelledby'));
    assert.equal(tab.textContent.trim(), where[id], id);
  });
  assert.ok(ctx.doc.querySelectorAll('#shortcutsList li').length > 10, 'the shortcuts list is filled');
  await appDom.closeApp(ctx.dom);
});

// DR6 (issue #21): the arrow keys walk only the tabs shown, so the hidden Account tab is skipped
// and Home and End reach the shown ends.
test('the arrow keys skip a hidden tab, and wrap from the last shown tab to the first', async function () {
  var ctx = open();
  var all = Array.prototype.slice.call(ctx.doc.querySelectorAll('#settingsSections [role="tab"]'));
  var list = tabs(ctx.doc);
  assert.ok(all.length > list.length, 'Account is there but hidden on this page');
  var last = list[list.length - 1];
  last.click();
  last.focus();
  last.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(ctx.doc.activeElement, list[0]);
  list[0].dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  assert.equal(ctx.doc.activeElement, last);
  await appDom.closeApp(ctx.dom);
});

// DR6: each new tab's controls work as before: a change in the tab applies and is stored.
test('Goals & habits and Checks each change and store their settings as before', async function () {
  var ctx = open();
  var byId = function (id) { return ctx.doc.getElementById(id); };
  var stored = function () { return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)); };
  byId('settingsTab-goals').click();
  assert.equal(shown(ctx.doc, byId('settingDailyGoal')), true, 'the daily goal is shown in Goals & habits');
  byId('settingDailyGoal').value = '500';
  byId('settingDailyGoal').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  byId('settingSprints').click();
  byId('settingChainCalendar').click();
  byId('settingChainRest1').click();
  assert.equal(stored().dailyGoal, 500);
  assert.equal(stored().sprints, true);
  assert.equal(stored().chainCalendar, true);
  assert.ok(stored().chainRestDays.indexOf(1) !== -1, 'Monday is a rest day');
  byId('settingsTab-checks').click();
  assert.equal(shown(ctx.doc, byId('settingPhraseWatchList')), true, 'the watch list is shown in Checks');
  byId('settingPhraseWatchList').value = 'pivot';
  byId('settingPhraseWatchList').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  byId('settingPhraseWatchList').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.deepEqual(stored().phraseWatchList, ['pivot']);
  byId('settingsTab-writing').click();
  assert.equal(shown(ctx.doc, byId('settingSpellcheck')), true);
  byId('settingSpellcheck').click();
  assert.equal(stored().spellcheck, false);
  await appDom.closeApp(ctx.dom);
});

test('it says changes apply as you make them, and the button that leaves says Close', async function () {
  var ctx = open();
  assert.match(ctx.doc.getElementById('settingsModal').textContent, /Changes apply as you make them/);
  assert.equal(ctx.doc.getElementById('saveSettingsBtn').textContent.trim(), 'Close');
  assert.doesNotMatch(ctx.doc.querySelector('#settingsModal .wo-modal-foot').textContent, /Done/);
  ctx.doc.getElementById('saveSettingsBtn').click();
  assert.equal(shown(ctx.doc, ctx.doc.getElementById('settingsModal')), false);
  await appDom.closeApp(ctx.dom);
});

test('the size slider has a live sample in the page\'s type', async function () {
  var ctx = open();
  var sample = ctx.doc.getElementById('settingFontSizeSample');
  assert.ok(sample && sample.textContent.trim().length > 10);
  assert.equal(sample.closest('[role="tabpanel"]').id, 'settingsPanel-appearance');
  var slider = ctx.doc.getElementById('settingFontSize');
  slider.value = '22';
  slider.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(ctx.doc.documentElement.style.getPropertyValue('--wo-editor-size'), '22px');
  assert.equal(JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)).fontSize, 22);
  await appDom.closeApp(ctx.dom);
});

test('every on/off setting is a switch beside its label', async function () {
  var ctx = open();
  ['settingAudio', 'settingHighContrast', 'settingSmartTypography', 'settingSpellcheck', 'settingMinimalChrome', 'settingFramelessWindow'].forEach(function (id) {
    var input = ctx.doc.getElementById(id);
    assert.equal(input.getAttribute('role'), 'switch', id);
    assert.ok(input.classList.contains('wo-switch'), id);
    var label = ctx.doc.querySelector('label[for="' + id + '"]');
    assert.equal(input.nextElementSibling, label, id + ' sits just before its label');
  });
  await appDom.closeApp(ctx.dom);
});

test('Publishing opens Publish Studio, and Library & backup backs up every draft', async function () {
  var ctx = open();
  ctx.doc.getElementById('settingsPublishBtn').click();
  assert.equal(shown(ctx.doc, ctx.doc.getElementById('settingsModal')), false);
  assert.equal(shown(ctx.doc, ctx.doc.getElementById('publishModal')), true);
  ctx.doc.getElementById('closePublishModalBtn').click();

  ctx.doc.getElementById('settingsBtn').click();
  assert.match(ctx.doc.getElementById('settingsBackupBtn').textContent, /Back up all drafts \(\.zip\)/);
  ctx.doc.getElementById('settingsBackupBtn').click();
  await new Promise(function (r) { setTimeout(r, 0); });
  assert.equal(ctx.App.getState().lastExport.kind, 'drafts-zip');
  await appDom.closeApp(ctx.dom);
});

test('Publish Studio\'s API-key placeholder is short', async function () {
  var ctx = open();
  assert.ok(ctx.doc.getElementById('blogApiKeyInput').placeholder.length <= 24);
  await appDom.closeApp(ctx.dom);
});

// Slice 8b: themes as swatches, markers as rendered examples.
var SOURCES = /37signals|jason|gwilym|tufte|marginalia|video|blog/i;

function radios(doc, group) {
  return Array.prototype.slice.call(doc.querySelectorAll('#' + group + ' input[type="radio"]'));
}

function checkedValue(doc, group) {
  var on = doc.querySelector('#' + group + ' input[type="radio"]:checked');
  return on ? on.value : null;
}

function stored(win) {
  return JSON.parse(win.localStorage.getItem(appDom.KEYS.settings));
}

test('Theme is a group of nine swatches named by look; choosing one applies and stores it', async function () {
  var ctx = open();
  var group = ctx.doc.getElementById('settingTheme');
  assert.equal(group.getAttribute('role'), 'radiogroup');
  var list = radios(ctx.doc, 'settingTheme');
  assert.equal(list.length, 9);
  assert.deepEqual(list.map(function (r) { return r.closest('label').textContent.trim(); }),
    ['Light, warm paper', 'Dark, warm paper', 'Dark, midnight blue', 'Light, ivory with red', 'Dark, charcoal with rose',
      'Light, cream with highlighter', 'Dark, umber with highlighter',
      'Light, Fizzy white with blue', 'Dark, Fizzy navy with blue']);
  assert.doesNotMatch(group.textContent, SOURCES);
  list.forEach(function (r) { assert.ok(r.closest('label').querySelector('.wo-swatch'), r.value + ' has a swatch'); });
  assert.equal(checkedValue(ctx.doc, 'settingTheme'), 'light');

  list[2].click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-theme'), 'jason-midnight');
  assert.equal(stored(ctx.win).theme, 'jason-midnight');
  assert.equal(checkedValue(ctx.doc, 'settingTheme'), 'jason-midnight');
  // Slice 15: Midnight blue writes in its own face at the measured 20 px.
  assert.equal(stored(ctx.win).font, 'mono');
  assert.equal(stored(ctx.win).fontSize, 20);
  await appDom.closeApp(ctx.dom);
});

// DR7 (issue #21, the owner's yes of 14 December): three markers, not seven.
test('Marker is a group of three examples named plainly; choosing one applies and stores it', async function () {
  var ctx = open();
  var group = ctx.doc.getElementById('settingHighlight');
  assert.equal(group.getAttribute('role'), 'radiogroup');
  var list = radios(ctx.doc, 'settingHighlight');
  assert.deepEqual(list.map(function (r) { return r.value; }), ['squiggle', 'dotted', 'superscript']);
  assert.deepEqual(list.map(function (r) { return r.closest('label').textContent.replace(/^the older.* version/, '').trim(); }),
    ['Squiggle and dots', 'Dotted underline', 'Small number only']);
  assert.doesNotMatch(group.textContent, SOURCES);
  list.forEach(function (r) {
    var sample = r.closest('label').querySelector('.wo-marker-sample');
    assert.equal(sample.getAttribute('data-hl'), r.value, r.value + ' is marked as the page marks it');
    assert.match(sample.textContent, /^the older.* version$/);
    assert.equal(sample.querySelector('.wo-alt-label').textContent, 'older');
    assert.ok(sample.querySelector('.wo-alt .wo-alt-badge') && sample.querySelector('.wo-alt .wo-alt-dots'));
  });
  assert.equal(checkedValue(ctx.doc, 'settingHighlight'), 'squiggle');

  list[2].click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-hl'), 'superscript');
  assert.equal(stored(ctx.win).highlight, 'superscript');
  await appDom.closeApp(ctx.dom);
});

test('a stored marker no longer offered draws as its nearest and stays stored until another is chosen', async function () {
  var nearest = { sketch: 'squiggle', pencil: 'squiggle', slip: 'dotted', underline: 'dotted' };
  for (var old of Object.keys(nearest)) {
    var ctx = appDom.open({ settings: { theme: 'light', highlight: old } });
    ctx.doc.getElementById('settingsBtn').click();
    assert.equal(ctx.doc.documentElement.getAttribute('data-hl'), nearest[old], old + ' draws as ' + nearest[old]);
    assert.equal(checkedValue(ctx.doc, 'settingHighlight'), nearest[old], 'Settings shows the marker drawn');
    ctx.doc.getElementById('settingFont').value = 'sans';
    ctx.doc.getElementById('settingFont').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.equal(stored(ctx.win).highlight, old, old + ' is kept as stored after another setting is saved');
    ctx.doc.querySelector('#settingHighlight input[value="superscript"]').click();
    assert.equal(stored(ctx.win).highlight, 'superscript', 'choosing a marker replaces it');
    await appDom.closeApp(ctx.dom);
  }
});

test('a theme that brings its own marker checks that marker', async function () {
  var ctx = open();
  ctx.doc.querySelector('#settingTheme input[value="gwilym-light"]').click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-hl'), 'dotted');
  assert.equal(checkedValue(ctx.doc, 'settingHighlight'), 'dotted');
  assert.equal(stored(ctx.win).highlight, 'dotted');
  await appDom.closeApp(ctx.dom);
});

// Slice L2: nothing a person sees names the owner, the owner's blog or anyone else; publishing
// names the person's own blog by its host, or "your blog" until they enter one.
var PEOPLE = /gwilym|jason|fried/i;

function visibleText(doc) {
  var parts = [doc.title];
  var walker = doc.createTreeWalker(doc.body, 4);
  for (var node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement.closest('script, style, template')) parts.push(node.nodeValue);
  }
  Array.prototype.forEach.call(doc.querySelectorAll('[title], [placeholder], [aria-label], [alt]'), function (n) {
    ['title', 'placeholder', 'aria-label', 'alt'].forEach(function (a) { if (n.hasAttribute(a)) parts.push(n.getAttribute(a)); });
  });
  return parts.join('\n');
}

function stubBlog(calls, siteTitle) {
  return function (win) {
    appDom.stubBrowserServices(win);
    win.scriptableAPI = {
      httpRequest: async function (url) {
        calls.push(url);
        if (url.indexOf('/images/upload/') !== -1) return { ok: true, status: 200, text: '{"images":[{"url":"https://x/i.png"}]}' };
        if (url.indexOf('/site/') !== -1) return { ok: true, status: 200, text: JSON.stringify({ site: { title: siteTitle, url: 'https://notes.example.com' } }) };
        return { ok: true, status: 201, text: JSON.stringify({ posts: [{ id: 'p1', updated_at: '2026-12-13T00:00:00Z', status: 'draft', url: 'https://notes.example.com/p1/' }] }) };
      }
    };
  };
}

test('no visible text in the page names the owner, their blog or anyone else', async function () {
  var ctx = open();
  ctx.App.openPublishModal('blog');
  ctx.doc.getElementById('blogCorsDetails').open = true;
  var text = visibleText(ctx.doc);
  assert.doesNotMatch(text, PEOPLE);
  assert.doesNotMatch(Array.prototype.map.call(ctx.doc.querySelectorAll('#settingFont option'), function (o) { return o.textContent; }).join(' '), SOURCES);
  await appDom.closeApp(ctx.dom);
});

test('a new person\'s Blog URL is empty and its example neutral; Send asks for a URL and sends nothing', async function () {
  var calls = [];
  var dom = appDom.open({ beforeParse: stubBlog(calls, 'Notes') }).dom;
  var doc = dom.window.document;
  dom.window.WriteOnApp.openPublishModal('blog');
  var url = doc.getElementById('blogSiteUrlInput');
  assert.equal(url.value, '');
  assert.equal(url.placeholder, '', 'no placeholder standing in for help (ED-15)');
  assert.equal(doc.getElementById('blogSiteUrlHelp').textContent, 'Where your Ghost blog lives, such as https://your-blog.example');
  assert.equal(doc.getElementById('pubTabBlog').textContent, 'Your blog (Ghost)');
  assert.equal(doc.getElementById('sendBlogBtn').textContent, 'Send to your blog');
  assert.equal(doc.querySelector('#blogStatusSelect option[value="draft"]').textContent, 'Draft on your blog');
  assert.match(doc.getElementById('publishModalBtn').title, /^Publish to your blog or LinkedIn/);

  doc.getElementById('blogApiKeyInput').value = 'key1:00112233445566778899aabbccddeeff';
  doc.getElementById('sendBlogBtn').click();
  await new Promise(function (r) { setTimeout(r, 20); });
  assert.deepEqual(calls, [], 'nothing sent');
  var result = doc.getElementById('blogPublishResult');
  assert.equal(result.classList.contains('wo-hidden'), false);
  assert.match(result.textContent, /your blog's Ghost URL/);
  assert.equal(doc.activeElement, url, 'the Blog URL field asks for it');
  assert.equal(doc.getElementById('sendBlogBtn').textContent, 'Send to your blog');

  doc.getElementById('testBlogBtn').click();
  await new Promise(function (r) { setTimeout(r, 20); });
  assert.deepEqual(calls, []);
  // Under its field, not beside the button (ED-06 A; tests/publish-address.e2e.test.js).
  assert.match(doc.getElementById('blogSiteUrlError').textContent, /your blog's Ghost URL/);
  assert.equal(doc.getElementById('blogConnStatus').textContent, '');
  await appDom.closeApp(dom);
});

test('a saved Blog URL keeps working, and the studio and its toast name the blog by its host', async function () {
  var calls = [];
  var dom = appDom.open({
    beforeParse: stubBlog(calls, 'Notes'),
    settings: { ghost: { siteUrl: 'https://notes.example.com', adminApiKey: '', proxyUrl: '' } }
  }).dom;
  var doc = dom.window.document;
  dom.window.WriteOnApp.openPublishModal('blog');
  assert.equal(doc.getElementById('blogSiteUrlInput').value, 'https://notes.example.com');
  assert.equal(doc.getElementById('pubTabBlog').textContent, 'notes.example.com (Ghost)');
  assert.equal(doc.getElementById('sendBlogBtn').textContent, 'Send to notes.example.com');
  assert.equal(doc.querySelector('#blogStatusSelect option[value="draft"]').textContent, 'Draft on notes.example.com');

  doc.getElementById('blogApiKeyInput').value = 'key1:00112233445566778899aabbccddeeff';
  doc.getElementById('sendBlogBtn').click();
  await new Promise(function (r) { setTimeout(r, 50); });
  assert.ok(calls.length > 0 && calls.every(function (u) { return u.indexOf('https://notes.example.com/ghost/api/admin/') === 0; }), 'sent to the saved blog');
  assert.match(doc.getElementById('blogPublishResult').textContent, /Saved Draft on notes\.example\.com!/);
  assert.match(doc.getElementById('toastContainer').textContent, /Saved Ghost draft/);
  assert.equal(doc.getElementById('sendBlogBtn').textContent, 'Send to notes.example.com');

  var url = doc.getElementById('blogSiteUrlInput');
  url.value = 'blog.example.org';
  url.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(doc.getElementById('sendBlogBtn').textContent, 'Send to blog.example.org');
  assert.equal(doc.getElementById('pubTabBlog').textContent, 'blog.example.org (Ghost)');
  url.value = '';
  url.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(doc.getElementById('sendBlogBtn').textContent, 'Send to your blog');
  await appDom.closeApp(dom);
});
