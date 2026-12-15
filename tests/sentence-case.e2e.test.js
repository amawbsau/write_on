'use strict';

// Slice DR12 of issue #21 (design review 2, finding 7): every label in the app is in sentence
// case and uses plain names. With the menus, the palette, Publish, Time-Lapse, the Lab and each
// Settings tab open, every button, menu item, label, heading, option, title and aria-label of the
// app's own interface (not the draft's text) has no word in Title Case after its first, unless
// the word is a proper name on the allow-list below, and never says "Settle", "Option" or "Chord".
// Built like DR4's name test (tests/one-name.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

// Proper names, products, keys and the app's own places (Lab, Overflow, Drafts and the rest are
// names, as Tools and Settings are): capitals that belong.
var PROPER = [
  'Write_On', 'Ghost', 'LinkedIn', 'Ollama', 'Google', 'Gemini', 'Markdown', 'HTML', 'PDF', 'URL', 'URN', 'API', 'AI',
  'OAuth', 'CORS', 'LaTeX', 'Tufte', 'CriticMarkup', 'Caddy', 'Nginx', 'Charter', 'Georgia', 'Inter', 'Ctrl', 'Shift',
  'Alt', 'Cmd', 'Esc', 'Enter', 'Return', 'Tab', 'Mac', 'Windows', 'iPad', 'Safari', 'Electron', 'WordNet', 'Midnight',
  'Gwilym', 'Lab', 'Overflow', 'Drafts', 'Library', 'Finished', 'Tools', 'Settings', 'Publish', 'Edits', 'Review', 'I', 'OK'
];

// Names of more than one word, and words that are names only here ("Word" the program).
var NAMED = [
  /Word \(\.docx\)/g, /Azure OpenAI/g, /Strunk & White/g, /Ries & Trout/g, /Source Sans/g, /Alegreya Sans/g, /Today['’]s Ink/g, /Time-Lapse/g,
  /Plain English( Campaign)?/g, /The Economist/g, /Problem · Agitate · Solve/g, /Before · After · Bridge/g, /Diagnosis · Policy · Actions/g
];

function chromeOnly(node) {
  // The draft's own text (the page, its title line, the takes) and the welcome content are not labels.
  return !node.closest('script, style, template, #editor, .wo-page, .wo-block, #docTitleInput, .wo-take-list, ' +
    '#overflowList, #draftList, .wo-drafts-list, #outlineList, #timelapsePreview, #publishPreview, #ghostPreview, ' +
    '#liPreview, .wo-preview, #findResults, #handInk, .wo-finding-quote, .wo-lab-findings, #labFindings');
}

// A control's words, its parts apart and its key hint left out.
function words(node) {
  var parts = [];
  var walker = node.ownerDocument.createTreeWalker(node, 4);
  for (var t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.parentElement.closest('kbd')) parts.push(t.nodeValue);
  }
  return parts.join('\n');
}

function labels(doc) {
  var out = [];
  var sel = 'button, [role="menuitem"], [role="tab"], label, h1, h2, h3, h4, option, summary, legend, ' +
    '.wo-lab-section-title > span, .wo-popover-head > span';
  Array.prototype.forEach.call(doc.querySelectorAll(sel), function (n) {
    if (chromeOnly(n)) out.push(words(n));
  });
  Array.prototype.forEach.call(doc.querySelectorAll('[title], [aria-label]'), function (n) {
    if (!chromeOnly(n)) return;
    ['title', 'aria-label'].forEach(function (a) { if (n.hasAttribute(a)) out.push(n.getAttribute(a)); });
  });
  return out.map(function (s) { return s.replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim(); }).filter(Boolean);
}

var BANNED = /\b(Settle|Option|Chord)\b/;

// Words after the first in Title Case that aren't proper names. A word right after ":", "—",
// "·", "(" or a full stop starts a new phrase and may be capitalised.
function titleCaseWords(label) {
  var plain = NAMED.reduce(function (s, re) { return s.replace(re, 'name'); }, label);
  var phrases = plain.split(/[\n:—·.?!(/•›▸→…"“”;]|\s[-–]\s/);
  var bad = [];
  phrases.forEach(function (phrase) {
    var list = phrase.trim().split(/[\s+]+/).filter(function (w) { return /[A-Za-z]/.test(w); });
    list.slice(1).forEach(function (w) {
      var bare = w.replace(/^[^A-Za-z_]+|[^A-Za-z_0-9'’-]+$/g, '').replace(/['’]s$/, '');
      if (!/^[A-Z][a-z]/.test(bare) || PROPER.indexOf(bare) >= 0) return;
      bad.push(bare);
    });
  });
  return bad;
}

function offenders(all) {
  var seen = {};
  return all.filter(function (label) {
    if (seen[label]) return false;
    seen[label] = true;
    return BANNED.test(label) || titleCaseWords(label).length > 0;
  });
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 20); });
}

async function everyLabel() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, width: 1400 });
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;
  var seen = labels(doc);
  doc.getElementById('toolsMenuBtn').click();
  doc.getElementById('fileMenuBtn').click();
  doc.querySelector('.wo-alt').click();
  await settle();
  seen = seen.concat(labels(doc));
  var editable = doc.querySelector('.wo-block .wo-editable');
  editable.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }));
  seen = seen.concat(labels(doc));
  App.openPublishModal('ghost');
  await settle();
  seen = seen.concat(labels(doc));
  App.openPublishModal('linkedin');
  await settle();
  seen = seen.concat(labels(doc));
  doc.getElementById('settingsBtn').click();
  Array.prototype.forEach.call(doc.querySelectorAll('#settingsSections [role="tab"]'), function (tab) {
    tab.click();
    seen = seen.concat(labels(doc));
  });
  var Commands = win.WriteOnCommands;
  Commands.COMMANDS.forEach(function (c) { seen.push(c.label); });
  await appDom.closeApp(dom);
  return seen;
}

test('every label is in sentence case, names things plainly and never says Settle, Option or Chord', async function () {
  assert.deepEqual(offenders(await everyLabel()), []);
});

test('the review\'s labels read as finding 7 asked', function () {
  var html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'template.html'), 'utf8');
  [
    '>Restore this version<', '>Back to now<', '>Copy as HTML for Ghost<', '>Built-in only (offline)<', '>Load models<',
    '>Exchange code<', '>Connections only<', '>Echoes: a word repeated nearby<', '>Trim preview<', '>Keep phrase<',
    '>Delete paragraph<', '>Open Publish<'
  ].forEach(function (label) { assert.ok(html.indexOf(label) >= 0, label); });
  assert.match(html, /<h2 id="publishHeading">Publish<\/h2>/);
});

test('the sentence-case check flags Title Case and lets proper names and new phrases through', function () {
  assert.deepEqual(titleCaseWords('Restore This State'), ['This', 'State']);
  assert.deepEqual(titleCaseWords('Copy as HTML for Ghost'), []);
  assert.deepEqual(titleCaseWords('Echoes: a word repeated nearby'), []);
  assert.deepEqual(titleCaseWords('Google Gemini key'), []);
  assert.ok(BANNED.test('Settle Active Option'));
  assert.deepEqual(offenders(['Keep this take', 'Return Live', 'Keep this take']), ['Return Live']);
});
