'use strict';

// F6 of stream #259, in real Chromium at 1440 px with a mouse and 390 px by touch: the page's text
// size reaches the menus and dialogs, a step at a time, as it reached the bar in P7 (ED-13).
// One page a width, taken through every place: the File and Tools menus (the More sheet on a
// phone), the right-click and paragraph menus, the popovers, Settings and Publish… tab by tab, the
// Library, the Lab's and Overflow's cards, the foot of the draft and the Lab's "Back to writing".
// Each place is opened once and measured at 19, 21 and 23 px of page text without closing it:
// its words are 1 px and then 2 px larger, never smaller; at the largest nothing leaves its place
// or the window, nothing scrolls sideways, no control's words wrap that did not wrap before, and
// no control is smaller to press than it was. Then the note a returning writer gets once, at the
// foot of the window, clear of "You left off at". Rules and wiring: december-f6.e2e.test.js.
//
// Q2 (OQ-06 A) finished it: the places F6 left and those made since are walked the same way
// (laterPlaces, and the recap and the arrival line at the end), and every walk is made in the plain
// light theme, the cream theme and Midnight blue. tests/text-size.test.js holds the stylesheets to
// it; tests/helpers/text-size.js measures. F6_DEBUG=1 says what each place had; F6_ONLY=<part of a
// name> walks only those of the later places; WRITE_ON_SHOTS=<folder> keeps pictures at 19 and 23 px.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;
var wrongWith = require('./helpers/text-size.js').wrongWith;
var textSize = require('./helpers/text-size.js').textSize;

var app = staticPage({ firstRun: true });

var LINE = 'Most mornings I walk to work the long way, along the canal, and it costs me eleven minutes I could spend at my desk.';
var DRAFT = '# The case for the slow walk\n\n' +
  'The {first || >opening || plainest} line of the piece, with {~~a hidden aside ~~}and a few very plain words after it.\n\n' +
  LINE + ' ' + LINE + '\n\n' + LINE + ' It was written by the council in order to be read.\n' +
  '\n\n<!-- overflow-notes -->\n\n<!-- references -->\n\n```bibtex\n' +
  '@article{smith2020, author = {Smith, Jane and Jones, Bob}, title = {The Big Question of the Slow Walk and What It Costs}, journal = {Journal of Things}, year = 2020}\n\n' +
  '@book{doe2019, author = {Doe, John}, title = {A Book}, publisher = {Press}, year = 2019}\n```\n';

async function open(viewport, touch, stored) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  await context.addInitScript(function (s) {
    if (localStorage.getItem('writeon_docs_v1')) return;
    var d = { id: 'd1', title: 'Kept', blocks: [{ id: 'b0', type: 'h1', variants: ['Kept'], activeVariant: 0 }, { id: 'b1', type: 'p', variants: ['A line kept from before.'], activeVariant: 0 }] };
    localStorage.setItem('writeon_docs_v1', JSON.stringify({ activeDocId: 'd1', docs: [d] }));
    if (s) localStorage.setItem('writeon_settings_v1', JSON.stringify(s));
  }, stored || null);
  var page = await context.newPage();
  page.setDefaultTimeout(10000);
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('html[data-booted="true"] .wo-editable');
  return { context: context, page: page, errors: errors };
}

/** The draft the places are measured on: a take, ghosted words, things for the Lab to find, two cards set aside. */
function seed(page) {
  return page.evaluate(function (md) {
    var App = window.WriteOnApp;
    var d = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'The case for the slow walk' });
    d.overflow = [{ id: 'c1', text: 'A card set aside for later.' }, { id: 'c2', text: 'Another card.' }];
    App.getState().docs.unshift(d);
    App.switchDraft(d.id);
  }, DRAFT);
}

/** Esc until nothing is open; the text size back to the usual. */
async function closeAll(page) {
  for (var i = 0; i < 3; i += 1) await page.keyboard.press('Escape');
  await page.evaluate(function () {
    var App = window.WriteOnApp;
    if (App.getState().labOpen) document.getElementById('labToggleBtn').click();
    if (!document.getElementById('mobileActions').classList.contains('wo-hidden')) document.getElementById('mobileMoreBtn').click(); // Esc is a key; the sheet closes by its button
    ['draftsSidebar', 'overflowDrawer', 'outlineDrawer'].forEach(function (id) {
      var d = document.getElementById(id);
      if (!d.classList.contains('wo-hidden')) d.querySelector('[aria-label^="Close"], .wo-icon-btn').click();
    });
  });
}

function show(page, id) {
  return page.waitForSelector('#' + id + ':not(.wo-hidden)');
}

/** The places both widths have, each opened as a writer opens it; `press` clicks or taps. */
function rightClickPlaces(page) {
  return [
    { name: 'the right-click menu on a take', sel: '#contextMenu', open: async function () {
      await page.evaluate(function () {
        var alt = document.querySelector('#editorContainer .wo-alt');
        var r = alt.getBoundingClientRect();
        alt.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 4, clientY: r.top + 4 }));
      });
      await show(page, 'contextMenu');
    } },
    { name: 'the right-click menu on plain text', sel: '#contextMenu', open: async function () {
      await page.evaluate(function () {
        var p = document.querySelectorAll('#editorContainer .wo-block[data-type="p"] .wo-editable')[1];
        var r = p.getBoundingClientRect();
        p.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 8 }));
      });
      await show(page, 'contextMenu');
    } }
  ];
}

function sharedPlaces(page, press) {
  var settingsTabs = ['appearance', 'writing', 'goals', 'checks', 'ai', 'publishing', 'shortcuts', 'drafts'];
  var places = [
    { name: 'the paragraph menu', sel: '#blockMenu', open: async function () {
      await page.evaluate(function () {
        var blocks = document.querySelectorAll('#editorContainer .wo-block[data-type="p"]');
        blocks[1].querySelector('.wo-gutter-btn').click();
      });
      await show(page, 'blockMenu');
    } },
    { name: 'a take\'s popover', sel: '#altPopover', open: async function () {
      await page.evaluate(function () { document.querySelector('#editorContainer .wo-alt').click(); });
      await show(page, 'altPopover');
    } },
    { name: 'the Library', sel: '#draftsSidebar', open: async function () {
      await page.evaluate(function () { document.getElementById('draftsMenuBtn').click(); });
      await show(page, 'draftsSidebar');
    } },
    { name: 'Overflow', sel: '#overflowDrawer', open: async function () {
      await page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(true); });
      await show(page, 'overflowDrawer');
    } },
    { name: 'the Lab', sel: '#labDrawer', open: async function () {
      await page.evaluate(function () { document.getElementById('pageFootReviewBtn').click(); }); // Review is one move (FW-09)
      await show(page, 'labDrawer');
      await page.waitForSelector('#labDrawer .wo-lab-back');
    } },
    { name: 'the foot of the draft', sel: '#pageFoot', open: async function () {
      await page.evaluate(function () { window.WriteOnApp.setViewMode('write', true); });
      await show(page, 'pageFoot');
    } }
  ];
  settingsTabs.forEach(function (tab, i) {
    places.push({ name: 'Settings › ' + tab, sel: '#settingsModal .wo-modal', keep: i < settingsTabs.length - 1, open: async function () {
      if (i === 0) await page.evaluate(function () { document.getElementById('settingsBtn').click(); });
      await show(page, 'settingsModal');
      await page.evaluate(function (id) { document.getElementById(id).click(); }, 'settingsTab-' + tab);
    } });
  });
  ['pubTabFile', 'pubTabBlog', 'pubTabLinkedin', 'pubTabPage'].forEach(function (tab, i) {
    places.push({ name: 'Publish… › ' + tab, sel: '#publishModal .wo-modal', keep: i < 3, open: async function () {
      if (i === 0) await press('#publishModalBtn');
      await show(page, 'publishModal');
      await page.evaluate(function (id) { document.getElementById(id).click(); }, tab);
    } });
  });
  return places;
}

function clickId(page, id) {
  return page.evaluate(function (i) { document.getElementById(i).click(); }, id);
}

/** A command, run as the palette, a menu or its key runs it. */
function run(page, id) {
  return page.evaluate(function (cmd) {
    window.WriteOnApp.runCommand(window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === cmd; })[0]);
  }, id);
}

/**
 * The places F6 left (its decision 9) and those made since, which Q2 reached (OQ-06 A): the Lab
 * guide and the walkthrough bars, Time-Lapse, the Outline, the calendar, the Starter, the tour's
 * cards, the find bar, citations, the Sources tab with a card and its form, the finished page's
 * line, the selection toolbar, Ideas and the skim. The weekly recap and the arrival line are
 * there from the launch, so they have tests of their own below; versions, the Readwise picker and
 * Connections need the server (tests/history.journey.test.js, tests/readwise.journey.test.js);
 * the Board needs its bundle (tests/board.journey.test.js).
 */
function laterPlaces(page, press, touch) {
  var places = [
    { name: 'the Lab guide', sel: '#labGuideOverlay', open: async function () {
      await run(page, 'view.labGuide');
      await show(page, 'labGuideOverlay');
    } },
    { name: 'the trim walkthrough', sel: '#trimWalkthroughBar', open: async function () {
      await run(page, 'view.labGuide');
      await show(page, 'labGuideOverlay');
      await page.evaluate(function () { document.querySelector('.js-guide-trim[data-pct="20"]').click(); });
      await show(page, 'trimWalkthroughBar');
    }, close: function () { return clickId(page, 'trimWalkDoneBtn'); } },
    { name: 'the read-aloud pass', sel: '#earPassBar', open: async function () {
      await run(page, 'tools.readAloud');
      await show(page, 'earPassBar');
    }, close: function () { return clickId(page, 'earStopBtn'); } },
    { name: 'Time-Lapse', sel: '#timelapseBar', open: async function () {
      await run(page, 'tools.timelapse');
      await show(page, 'timelapseBar');
      await clickId(page, 'timelapseCompareBtn');
    }, close: function () { return clickId(page, 'timelapseCloseBtn'); } },
    { name: 'the Outline', sel: '#outlineDrawer', open: async function () {
      await run(page, 'tools.outlinePanel');
      await show(page, 'outlineDrawer');
    } },
    { name: 'the calendar', sel: '#chainModal .wo-modal', open: async function () {
      await page.evaluate(function () { document.getElementById('chainCalendarBtn').click(); });
      await show(page, 'chainModal');
    } },
    { name: 'the find bar', sel: '#findBar', open: async function () {
      await run(page, 'edit.replace');
      await show(page, 'findBar');
      await page.evaluate(function () {
        var input = document.getElementById('findInput');
        input.value = 'the';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    } },
    { name: 'the citation popover', sel: '#citePopover', open: async function () {
      await page.evaluate(function () {
        var p = document.querySelectorAll('#editorContainer .wo-block[data-type="p"] .wo-editable')[1];
        var range = document.createRange();
        range.selectNodeContents(p);
        range.collapse(false);
        p.focus();
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      });
      await run(page, 'insert.citation');
      await show(page, 'citePopover');
      await page.waitForSelector('#citePopover .wo-cite-result');
    } },
    { name: 'References', sel: '#referencesModal .wo-modal', open: async function () {
      await run(page, 'tools.references');
      await show(page, 'referencesModal');
    } },
    { name: 'the Sources tab, a card and its form', sel: '#overflowDrawer', open: async function () {
      await run(page, 'view.sources');
      await show(page, 'sourcesPanel');
      await page.evaluate(function () { document.getElementById('newSourceCardBtn').click(); });
      await page.fill('#sourceCardExcerpt', 'A city walked through is a city read, one street at a time.');
      await page.fill('#sourceCardTitle', 'Wanderlust');
      await page.fill('#sourceCardAuthor', 'Solnit, Rebecca');
      await page.evaluate(function () { document.getElementById('sourceCardSave').click(); });
      await page.waitForSelector('#sourceCardsList .wo-source-card');
      await page.evaluate(function () { document.getElementById('newSourceCardBtn').click(); });
      await page.waitForSelector('#sourceCardForm:not(.wo-hidden)');
    } },
    { name: 'the selection toolbar', sel: '#selectionToolbar', open: async function () {
      var para = page.locator('.wo-editable', { hasText: 'written by the council' });
      if (touch) await para.tap({ position: { x: 6, y: 10 } }); else await para.click({ position: { x: 6, y: 10 } });
      await para.selectText();
      await show(page, 'selectionToolbar');
    } },
    { name: 'the skim', sel: '#skimView', open: async function () {
      await page.evaluate(function () {
        var App = window.WriteOnApp;
        App.getDoc().meta = Object.assign(App.getDoc().meta || {}, { clearWriting: true, brief: { oneThing: 'The slow walk is worth its eleven minutes.' } }); // so the skim has words of its own
        App.setViewMode('skim');
      });
      await page.waitForSelector('#skimView .wo-skim-one');
    }, close: function () { return page.evaluate(function () { window.WriteOnApp.setViewMode('write', true); }); } },
    { name: 'the Starter', sel: '#starterDeal', keep: true, open: async function () {
      await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
      await clickId(page, 'starterBtn');
      await show(page, 'starterDeal');
    } },
    { name: 'the Starter, a card chosen', sel: '#starterDeal', open: async function () {
      await page.evaluate(function () { document.querySelector('#starterCards .wo-starter-card').click(); });
      await page.waitForSelector('#starterDetail:not(.wo-hidden)');
    } },
    { name: 'the tour', sel: '#tourCard', open: async function () {
      await run(page, 'help.tour');
      await show(page, 'tourCard');
    }, more: 'tourNextBtn' },
    { name: 'the finished page\'s line', sel: '#finishedNote', open: async function () {
      await page.evaluate(function () {
        var App = window.WriteOnApp;
        App.switchDraft(App.getState().docs.filter(function (d) { return d.title === 'The case for the slow walk'; })[0].id);
        App.markDraftFinished(App.getState().activeDocId);
      });
      await show(page, 'finishedNote');
    } }
  ];
  var ideasTabs = ['Cards', 'Scaffolds', 'Headlines', 'Ladder', 'Proof', 'Words'];
  var ideas = ideasTabs.map(function (tab, i) {
    return { name: 'Ideas › ' + tab, sel: '#ideasModal .wo-modal', keep: i < ideasTabs.length - 1, open: async function () {
      if (i === 0) {
        await page.evaluate(function () {
          var App = window.WriteOnApp;
          App.getDoc().meta = Object.assign(App.getDoc().meta || {}, { clearWriting: true }); // the Lab offers Ideas… to a draft checked for clear writing
          App.toggleLabDrawer(true);
        });
        await page.waitForSelector('#labIdeasBtn:not(.wo-hidden)');
        await page.evaluate(function () { document.getElementById('labIdeasBtn').click(); });
      }
      await show(page, 'ideasModal');
      await page.evaluate(function (id) { document.getElementById(id).click(); }, 'ideasTab' + tab);
    } };
  });
  places.splice.apply(places, [places.length - 5, 0].concat(ideas)); // before the skim, the Starter, the tour and the finished line, which leave the draft
  if (touch) places.unshift({ name: 'the phone\'s bar', sel: '#mobileBar', open: function () { return show(page, 'mobileBar'); } });
  return places.filter(function (p) { return !process.env.F6_ONLY || p.name.indexOf(process.env.F6_ONLY) !== -1; });
}

// WRITE_ON_SHOTS=<folder> keeps a picture of each place at the largest text, to look at.
var SHOTS = process.env.WRITE_ON_SHOTS || '';
var shots = 0;

async function shot(page, place) {
  if (!SHOTS) return;
  shots += 1;
  var vw = page.viewportSize().width;
  var theme = await page.evaluate(function () { return document.documentElement.getAttribute('data-theme'); });
  var name = require('node:path').join(SHOTS, [theme, vw, String(shots).padStart(3, '0'), place.name.replace(/[^A-Za-z]+/g, '-')].join('_'));
  await page.evaluate(function () { Array.prototype.forEach.call(document.querySelectorAll('#toastContainer .wo-toast'), function (t) { t.remove(); }); }); // a toast of the walk's own making would cover the place
  await page.screenshot({ path: name + '_23.png' });
  await textSize(page, 19);
  await page.screenshot({ path: name + '_19.png' });
  await textSize(page, 23); // as the walk left it: the next place opens at the largest text
}

async function walk(page, places, touch) {
  var wrong = [];
  for (var i = 0; i < places.length; i += 1) {
    await places[i].open();
    wrong = wrong.concat(await wrongWith(page, places[i].name, places[i].sel, touch));
    await shot(page, places[i]);
    // A place of several cards (the tour): each card in turn, while it has a next.
    for (var card = 2; places[i].more && card < 30 && await page.isEnabled('#' + places[i].more) && await page.isVisible('#' + places[i].more); card += 1) {
      await page.evaluate(function (id) { document.getElementById(id).click(); }, places[i].more);
      if (!await page.isVisible(places[i].sel)) break;
      wrong = wrong.concat(await wrongWith(page, places[i].name + ', card ' + card, places[i].sel, touch));
    }
    if (places[i].close) await places[i].close();
    if (!places[i].keep) await closeAll(page);
  }
  return wrong;
}

// In the plain light theme, the cream theme (rounder corners, Inter) and Midnight blue (the widest
// face, with sizes of its own): Q2.
var THEMES = ['light', 'tock-light', 'jason-midnight'];

THEMES.forEach(function (theme) {
  test('in ' + theme + ', wide, with a mouse: every menu, popover, dialog and drawer takes the step, and holds at the largest text', async function () {
    var s = await open({ width: 1440, height: 900 }, false, { theme: theme, viewMode: 'write' });
    try {
      var page = s.page;
      await seed(page);
      var places = [
        { name: 'the File menu', sel: '#fileMenu', open: async function () { await page.click('#fileMenuBtn'); await show(page, 'fileMenu'); } },
        { name: 'the Tools menu', sel: '#toolsMenu', open: async function () { await page.click('#toolsMenuBtn'); await show(page, 'toolsMenu'); } },
        { name: 'the counts', sel: '#statsPopover', open: async function () { await page.click('#statsPillBtn'); await show(page, 'statsPopover'); } }
      ].concat(rightClickPlaces(page), sharedPlaces(page, function (sel) { return page.click(sel); }));
      assert.deepEqual(await walk(page, places, false), []);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });

  test('in ' + theme + ', on a phone, by touch: the More sheet and every place take the step, and nothing is smaller to press', async function () {
    var s = await open({ width: 390, height: 844 }, true, { theme: theme, viewMode: 'write' });
    try {
      var page = s.page;
      await seed(page);
      var places = [
        { name: 'the More sheet', sel: '#mobileActions', open: async function () { await page.evaluate(function () { document.getElementById('mobileMoreBtn').click(); }); await show(page, 'mobileActions'); } },
        { name: 'the File menu', sel: '#fileMenu', open: async function () {
          await page.evaluate(function () { document.getElementById('mobileMoreBtn').click(); });
          await show(page, 'mobileActions');
          await page.evaluate(function () { document.getElementById('mobileFileBtn').click(); });
          await show(page, 'fileMenu');
        } },
        { name: 'the menu the selection toolbar\'s More opens', sel: '#contextMenu', open: async function () {
          var para = page.locator('.wo-editable', { hasText: 'written by the council' });
          await para.tap({ position: { x: 6, y: 10 } });
          await para.selectText();
          await show(page, 'selectionToolbar');
          await page.tap('#selMoreBtn');
          await show(page, 'contextMenu');
        } }
      ].concat(sharedPlaces(page, function (sel) { return page.evaluate(function (q) { document.querySelector(q).click(); }, sel); }));
      assert.deepEqual(await walk(page, places, true), []);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// The note of the first launch after updating (ADR 0067, decision 16), where a writer sees it.
[{ width: 1440, height: 900, touch: false }, { width: 390, height: 844, touch: true }].forEach(function (v) {
  test('a returning writer who never chose a view reads "Showing Write · Review" on one line at ' + v.width + ' px, at the largest text, and Review is one press back', async function () {
    var s = await open({ width: v.width, height: v.height }, v.touch, { theme: 'paper', fontSize: 23 });
    try {
      var page = s.page;
      var toast = page.locator('#toastContainer .wo-toast');
      await toast.waitFor();
      var seen = await page.evaluate(function () {
        var t = document.querySelector('#toastContainer .wo-toast');
        var b = t.querySelector('.wo-toast-act');
        var r = t.getBoundingClientRect();
        var br = b.getBoundingClientRect();
        var hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
        var others = Array.prototype.filter.call(document.querySelectorAll('.wo-left-off-note, #startOffer, .wo-mobile-bar'), function (n) { return n.getClientRects().length > 0; }).map(function (n) {
          var o = n.getBoundingClientRect();
          return { is: n.id || n.className, over: o.left < r.right && r.left < o.right && o.top < r.bottom && r.top < o.bottom };
        });
        return { text: t.firstChild.nodeValue, button: b.textContent, inWindow: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, oneLine: Math.abs(br.top + br.height / 2 - (r.top + r.height / 2)) < 3 && r.height < 44, centred: Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 2, pressable: hit === b, over: others.filter(function (o) { return o.over; }).map(function (o) { return o.is; }), mode: document.documentElement.className.match(/wo-mode-\w+/)[0] };
      });
      assert.deepEqual(seen, { text: 'Showing Write', button: 'Review', inWindow: true, oneLine: true, centred: true, pressable: true, over: [], mode: 'wo-mode-write' });
      if (v.touch) await toast.locator('.wo-toast-act').first().tap(); else await toast.locator('.wo-toast-act').first().click();
      assert.equal(await page.evaluate(function () { return document.documentElement.classList.contains('wo-mode-review') && !document.getElementById('labDrawer').classList.contains('wo-hidden'); }), true, 'Review, with the Lab opened as choosing it does (OQ-04 B)');
      await page.reload();
      await page.waitForSelector('html[data-booted="true"] .wo-editable');
      assert.equal(await page.locator('#toastContainer .wo-toast').count(), 0, 'said once');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// Q2 (OQ-06 A): the places F6 left and those made since, in the plain light theme, the cream theme
// (rounder corners, Inter) and Midnight blue (the widest face, with sizes of its own).
THEMES.forEach(function (theme) {
  test('in ' + theme + ', wide: the places F6 left take the step and hold at the largest text', async function () {
    var s = await open({ width: 1440, height: 900 }, false, { theme: theme, viewMode: 'write', writeFirstTold: true, starter: true, skimView: true });
    try {
      await seed(s.page);
      assert.deepEqual(await walk(s.page, laterPlaces(s.page, null, false), false), []);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });

  test('in ' + theme + ', on a phone by touch: the places F6 left take the step, and nothing is smaller to press', async function () {
    var s = await open({ width: 390, height: 844 }, true, { theme: theme, viewMode: 'write', writeFirstTold: true, starter: true, skimView: true });
    try {
      await seed(s.page);
      assert.deepEqual(await walk(s.page, laterPlaces(s.page, null, true), true), []);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// The two places that are there from the launch: the weekly recap's card and the line a link arrives with.
THEMES.forEach(function (theme) {
  [{ width: 1440, height: 900, touch: false }, { width: 390, height: 844, touch: true }].forEach(function (v) {
    test('in ' + theme + ' at ' + v.width + ' px: the weekly recap and the arrival line take the step and hold', async function () {
      var context = await app.browser.newContext({ viewport: { width: v.width, height: v.height }, hasTouch: v.touch, isMobile: v.touch });
      await context.addInitScript(function (name) {
        if (localStorage.getItem('writeon_settings_v1')) return;
        var now = new Date();
        var lastWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 6, 12);
        var pad = function (n) { return (n < 10 ? '0' : '') + n; };
        var log = { days: {}, celebrated: '' };
        log.days[lastWeek.getFullYear() + '-' + pad(lastWeek.getMonth() + 1) + '-' + pad(lastWeek.getDate())] = { words: 1200, drafts: { a: 1200 }, goal: 0, sprints: [{ minutes: 25, words: 400, endedAt: 1 }] };
        var d = { id: 'd1', title: 'Kept', blocks: [{ id: 'b0', type: 'h1', variants: ['Kept'], activeVariant: 0 }, { id: 'b1', type: 'p', variants: ['A line kept from before.'], activeVariant: 0 }] };
        localStorage.setItem('writeon_docs_v1', JSON.stringify({ activeDocId: 'd1', docs: [d] }));
        localStorage.setItem('writeon_log_v1', JSON.stringify(log));
        localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: name, viewMode: 'write', writeFirstTold: true, weeklyRecap: true }));
      }, theme);
      var page = await context.newPage();
      page.setDefaultTimeout(10000);
      var errors = [];
      page.on('pageerror', function (err) { errors.push(err.message); });
      try {
        await page.goto(app.baseUrl + '#session=90&back=' + encodeURIComponent('https://checkin.example/week?n=52'));
        await page.waitForSelector('html[data-booted="true"] .wo-editable');
        await show(page, 'arrivalOffer');
        var wrong = await wrongWith(page, 'the arrival line', '#arrivalOffer', v.touch);
        await shot(page, { name: 'the arrival line' });
        await page.waitForSelector('#recapCard:not(.wo-hidden)');
        wrong = wrong.concat(await wrongWith(page, 'the weekly recap', '#recapCard', v.touch));
        await shot(page, { name: 'the weekly recap' });
        assert.deepEqual(wrong, []);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  });
});
