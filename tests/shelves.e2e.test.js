'use strict';

// The proof shelf, customer words and swipe file (issue #42, slice CM10), in jsdom. Three tabs in
// the idea tools, each a small store kept on the device as a setting (the owner's "Storage"
// decision): entries are added, edited and deleted there. A claim's card offers the proof shelf
// (and so does the margin note's card, which is the same card); a feature's card offers the
// reader's own words, the brief's problem first. With the checks off, none of it shows.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var SETTINGS_KEY = 'writeon_settings_v1';

var COPY = [
  'We are the best Passivhaus designers in Wales.',
  'The windows are triple glazed with a U-value of 0.8 W/m²K.'
];

function draft(meta) {
  return {
    id: 'doc-a', title: 'Elm Road', updatedAt: 2, overflow: [], meta: meta,
    blocks: COPY.map(function (text, i) { return { id: 'b' + i, type: 'p', variants: [text], activeVariant: 0 }; })
  };
}

function open(meta, settings) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta)] }) };
  if (settings) storage[SETTINGS_KEY] = JSON.stringify(settings);
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function setField(ctx, id, value) {
  var field = byId(ctx, id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function submit(ctx, id) {
  byId(ctx, id).dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

function button(scope, pattern) {
  return Array.prototype.filter.call(scope.querySelectorAll('button'), function (b) { return pattern.test(b.textContent); })[0];
}

function openShelf(ctx, tab) {
  ctx.App.toggleLabDrawer(true);
  byId(ctx, 'labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="' + tab + '"]').click();
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY));
}

function card(ctx, lens) {
  return byId(ctx, 'labFindingsList').querySelector('[data-lens="' + lens + '"]');
}

function items(ctx, id) {
  return Array.prototype.map.call(byId(ctx, id).querySelectorAll('.wo-shelf-text'), function (n) { return n.textContent; });
}

var ON = { clearWriting: true };

var SHELF = [
  { kind: 'testimonial', text: 'We have not put the heating on since October.', source: 'Mrs Patel' },
  { kind: 'certification', text: 'Certified Passivhaus by the PHI, 2024.', source: '' }
];

test('with the checks off, no card offers the shelves, even with a full proof shelf', async function () {
  var ctx = open({}, { proofShelf: SHELF, customerWords: ['cold feet'] });
  try {
    ctx.App.toggleLabDrawer(true);
    assert.equal(ctx.doc.querySelector('.wo-shelf-offer'), null);
    assert.equal(shown(ctx, 'labIdeasBtn'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the proof shelf takes an entry, edits it and deletes it, kept as a setting', async function () {
  var ctx = open(ON);
  try {
    openShelf(ctx, 'proof');
    assert.equal(shown(ctx, 'ideasProof'), true);
    assert.equal(byId(ctx, 'ideasTabProof').getAttribute('aria-selected'), 'true');
    assert.match(byId(ctx, 'proofEmpty').textContent, /empty/i);
    byId(ctx, 'proofKind').value = 'result';
    setField(ctx, 'proofText', 'Measured 0.4 ACH at n50.');
    setField(ctx, 'proofSource', 'Blower door test, 2025');
    submit(ctx, 'proofForm');
    assert.deepEqual(items(ctx, 'proofList'), ['Measured 0.4 ACH at n50.']);
    assert.match(byId(ctx, 'proofList').textContent, /Measured result · Blower door test, 2025/);
    assert.equal(byId(ctx, 'proofText').value, '', 'the form is cleared for the next');
    assert.equal(shown(ctx, 'proofEmpty'), false);
    assert.deepEqual(stored(ctx).proofShelf, [{ kind: 'result', text: 'Measured 0.4 ACH at n50.', source: 'Blower door test, 2025' }]);

    button(byId(ctx, 'proofList'), /^Edit$/).click();
    assert.equal(byId(ctx, 'proofText').value, 'Measured 0.4 ACH at n50.');
    assert.equal(byId(ctx, 'proofSaveBtn').textContent, 'Save');
    setField(ctx, 'proofText', 'Measured 0.35 ACH at n50.');
    submit(ctx, 'proofForm');
    assert.deepEqual(items(ctx, 'proofList'), ['Measured 0.35 ACH at n50.'], 'edited in place, not added');
    assert.equal(byId(ctx, 'proofSaveBtn').textContent, 'Add to the shelf');

    button(byId(ctx, 'proofList'), /^Edit$/).click();
    byId(ctx, 'proofCancelBtn').click();
    assert.equal(byId(ctx, 'proofText').value, '');
    assert.equal(byId(ctx, 'proofSaveBtn').textContent, 'Add to the shelf');

    button(byId(ctx, 'proofList'), /^Delete$/).click();
    assert.deepEqual(items(ctx, 'proofList'), []);
    assert.deepEqual(stored(ctx).proofShelf, []);
    submit(ctx, 'proofForm');
    assert.deepEqual(stored(ctx).proofShelf, [], 'an empty entry is not added');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a claim card offers the proof that shares its words, and adds it after the claim', async function () {
  var ctx = open(ON, { proofShelf: SHELF });
  try {
    ctx.App.toggleLabDrawer(true);
    var claim = card(ctx, 'claims');
    var offer = claim.querySelector('.wo-shelf-offer');
    assert.ok(offer, 'the claim card offers the shelf');
    var offered = Array.prototype.map.call(offer.querySelectorAll('.wo-shelf-text'), function (n) { return n.textContent; });
    assert.deepEqual(offered, ['Certified Passivhaus by the PHI, 2024.', 'We have not put the heating on since October.']);
    button(offer, /^Add after/).click();
    var texts = Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[b.activeVariant]; });
    assert.deepEqual(texts, [COPY[0], 'Certified Passivhaus by the PHI, 2024.', COPY[1]]);
    assert.equal(card(ctx, 'benefits') !== null, true, 'the Lab is still there');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with an empty shelf, the claim card opens the proof shelf to fill it', async function () {
  var ctx = open(ON);
  try {
    ctx.App.toggleLabDrawer(true);
    var offer = card(ctx, 'claims').querySelector('.wo-shelf-offer');
    assert.match(offer.textContent, /proof shelf is empty/i);
    button(offer, /Proof shelf…/).click();
    assert.equal(shown(ctx, 'ideasModal'), true);
    assert.equal(shown(ctx, 'ideasProof'), true);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the margin note’s tidy card offers the proof shelf too', async function () {
  var ctx = open(ON, { proofShelf: SHELF, reviewNotes: 'hand', viewMode: 'review' });
  try {
    var note = Array.prototype.filter.call(ctx.doc.querySelectorAll('#handInk .wo-hand-note'), function (b) {
      return /Says who/.test(b.textContent);
    })[0];
    assert.ok(note, 'a note for the claim');
    note.click();
    assert.ok(byId(ctx, 'handInk').querySelector('.wo-hand-card .wo-shelf-offer'));
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('customer words: pasted notes give recurring phrases to keep; kept words are edited and deleted', async function () {
  var ctx = open({ clearWriting: true, brief: { problem: 'We dread the winter bills' } });
  try {
    openShelf(ctx, 'words');
    assert.match(byId(ctx, 'wordsProblem').textContent, /We dread the winter bills/);
    setField(ctx, 'wordsNotes', 'Cold in the morning. Always cold in the morning. Damp walls, damp walls.');
    var found = byId(ctx, 'wordsRecurring');
    assert.match(found.textContent, /cold in the morning ×2/);
    button(found, /^Keep “cold in the morning”/).click();
    assert.deepEqual(items(ctx, 'wordsList'), ['cold in the morning']);
    setField(ctx, 'wordsText', 'the bills keep going up');
    submit(ctx, 'wordsForm');
    assert.deepEqual(items(ctx, 'wordsList'), ['the bills keep going up', 'cold in the morning']);
    assert.deepEqual(stored(ctx).customerWords, ['the bills keep going up', 'cold in the morning']);
    assert.equal(stored(ctx).wordsNotes, undefined, 'the pasted notes are not kept');

    button(byId(ctx, 'wordsList'), /^Edit$/).click();
    setField(ctx, 'wordsText', 'the bills keep rising');
    submit(ctx, 'wordsForm');
    assert.deepEqual(items(ctx, 'wordsList'), ['the bills keep rising', 'cold in the morning']);
    button(byId(ctx, 'wordsList'), /^Delete$/).click();
    assert.deepEqual(stored(ctx).customerWords, ['cold in the morning']);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a feature’s card offers the reader’s words, the brief’s problem first', async function () {
  var ctx = open({ clearWriting: true, brief: { problem: 'We dread the winter bills' } }, { customerWords: ['cold feet', 'condensation on the windows'] });
  try {
    ctx.App.toggleLabDrawer(true);
    var offer = card(ctx, 'benefits').querySelector('.wo-shelf-offer');
    assert.ok(offer, 'the feature card offers the reader’s words');
    var offered = Array.prototype.map.call(offer.querySelectorAll('.wo-shelf-text'), function (n) { return n.textContent; });
    assert.deepEqual(offered, ['We dread the winter bills', 'condensation on the windows', 'cold feet']);
    button(offer, /Customer words…/).click();
    assert.equal(shown(ctx, 'ideasWords'), true);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the swipe file keeps lines with a note, edits and deletes them, and puts one in Overflow', async function () {
  var ctx = open(ON);
  try {
    openShelf(ctx, 'swipe');
    setField(ctx, 'swipeText', 'At 60 miles an hour the loudest noise comes from the electric clock.');
    setField(ctx, 'swipeNote', 'Ogilvy, Rolls-Royce');
    submit(ctx, 'swipeForm');
    assert.deepEqual(stored(ctx).swipeFile, [{ text: 'At 60 miles an hour the loudest noise comes from the electric clock.', note: 'Ogilvy, Rolls-Royce' }]);
    assert.match(byId(ctx, 'swipeList').textContent, /Ogilvy, Rolls-Royce/);
    button(byId(ctx, 'swipeList'), /^Edit$/).click();
    assert.equal(byId(ctx, 'swipeNote').value, 'Ogilvy, Rolls-Royce');
    setField(ctx, 'swipeNote', 'Ogilvy');
    submit(ctx, 'swipeForm');
    assert.equal(stored(ctx).swipeFile[0].note, 'Ogilvy');
    button(byId(ctx, 'swipeList'), /^Keep in Overflow$/).click();
    assert.equal(ctx.App.getDoc().overflow[0].text, 'At 60 miles an hour the loudest noise comes from the electric clock.');
    button(byId(ctx, 'swipeList'), /^Delete$/).click();
    assert.deepEqual(stored(ctx).swipeFile, []);
    assert.match(byId(ctx, 'swipeEmpty').textContent, /empty/i);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('stored shelves are read back normalised, and junk is dropped', async function () {
  var ctx = open(ON, { proofShelf: [{ kind: 'x', text: ' A ' }, 5], customerWords: 'junk', swipeFile: [{ text: '' }] });
  try {
    var s = ctx.App.getState().settings;
    assert.equal(JSON.stringify(s.proofShelf), '[{"kind":"testimonial","text":"A","source":""}]');
    assert.equal(JSON.stringify(s.customerWords), '[]');
    assert.equal(JSON.stringify(s.swipeFile), '[]');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
