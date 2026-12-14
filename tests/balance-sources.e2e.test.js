'use strict';

// Balance the sources (issue #42, slice CM13), in jsdom. With a draft's checks on, GOV.UK's
// buzzwords, a piece with no example, no number and no story (the Heaths, Made to Stick) and a long
// first sentence (Sugarman) are Lab cards like any other; a claim that names no customer, result
// or certification has its card's proof-shelf offer ask who else says so (Cialdini); and the margin
// notes credit Gowers for long sentences and Strunk & White for filler. With the checks off,
// none of it shows.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var COPY = [
  'When you are thinking about how to make your old house warmer and cheaper to run there are lots of things we can deliver for you. We care.',
  'We are the best Passivhaus designers in Wales, and our robust approach puts comfort first.',
  'We listen to what you want and work with you from the start to the end of the project, with care and attention to the details that matter.'
];

function draft(meta, copy) {
  return {
    id: 'doc-a', title: 'Elm Road', updatedAt: 2, overflow: [], meta: meta,
    blocks: (copy || COPY).map(function (text, i) { return { id: 'b' + i, type: 'p', variants: [text], activeVariant: 0 }; })
  };
}

function open(meta, settings, copy) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta, copy)] }) };
  if (settings) storage.writeon_settings_v1 = JSON.stringify(settings);
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  var ctx = { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function cards(ctx, lens) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'));
}

function texts(nodes, selector) {
  return nodes.map(function (n) { return n.querySelector(selector).textContent; });
}

function button(scope, pattern) {
  return Array.from(scope.querySelectorAll('button')).filter(function (b) { return pattern.test(b.textContent); })[0];
}

var ON = { clearWriting: true };

test('with the checks off, no buzzword, concrete or first-sentence card, and no social-proof line', async function () {
  var ctx = open({});
  try {
    assert.deepEqual(cards(ctx, 'buzzwords'), []);
    assert.deepEqual(cards(ctx, 'stick'), []);
    assert.deepEqual(cards(ctx, 'opening'), []);
    assert.equal(ctx.doc.querySelector('.wo-social-proof'), null);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('turned on, the buzzwords, the piece with nothing concrete and the long opener are asked', async function () {
  var ctx = open(ON);
  try {
    var buzz = cards(ctx, 'buzzwords');
    assert.deepEqual(texts(buzz, '.wo-card-text'), [
      '“deliver”: would “make” or “create” do?',
      '“robust”: would “well thought out” or “comprehensive” do?'
    ]);
    var stick = cards(ctx, 'stick');
    assert.equal(stick.length, 1, 'one card for the whole piece');
    assert.match(stick[0].textContent, /No example, no number and no story anywhere in this piece\. Could you add one, so it sticks\?/);
    var opening = cards(ctx, 'opening');
    assert.equal(opening.length, 1);
    assert.match(opening[0].textContent, /The first sentence runs to 26 words\. Its one job is to get the second read: could it be shorter\?/);
    ['buzzwords', 'stick', 'opening'].forEach(function (lens) {
      assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="' + lens + '"]'), lens + ' is in the legend');
    });
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a buzzword can be never checked again, as a phrase can', async function () {
  var ctx = open(ON);
  try {
    button(cards(ctx, 'buzzwords')[0], /^Never check “deliver”$/).click();
    assert.deepEqual(JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1')).phraseNeverCheck, ['deliver']);
    assert.deepEqual(texts(cards(ctx, 'buzzwords'), '.wo-card-text'), ['“robust”: would “well thought out” or “comprehensive” do?']);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a claim that names no customer, result or certification asks who else says so; one that does, not', async function () {
  var ctx = open(ON);
  try {
    var offer = cards(ctx, 'claims')[0].querySelector('.wo-shelf-offer');
    assert.match(offer.querySelector('.wo-social-proof').textContent, /^Who else says so\? Name a client, a measured result or a certificate.*\(Cialdini, social proof\)\.$/);
    assert.ok(button(offer, /Proof shelf…/), 'the shelf is still offered');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
  var named = COPY.slice();
  named[1] = 'Certified by the Passivhaus Institute, we are the best Passivhaus designers in Wales.';
  ctx = open(ON, null, named);
  try {
    var offered = cards(ctx, 'claims')[0].querySelector('.wo-shelf-offer');
    assert.ok(offered, 'the offer stays');
    assert.equal(offered.querySelector('.wo-social-proof'), null);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('by hand, the margin notes credit GOV.UK, the Heaths, Sugarman and Gowers', async function () {
  var ctx = open(ON, { reviewNotes: 'hand', viewMode: 'review' });
  try {
    var tags = Array.from(byId(ctx, 'handInk').querySelectorAll('.wo-hand-note .wo-hand-tag'), function (t) { return t.textContent; });
    ['GOV.UK style guide', 'Heath, Made to Stick', 'Sugarman, the first sentence', 'Gowers, Plain Words'].forEach(function (tag) {
      assert.ok(tags.indexOf(tag) !== -1, tag + ' in ' + tags.join(' | '));
    });
    var long = Array.from(byId(ctx, 'handInk').querySelectorAll('.wo-hand-note')).filter(function (n) {
      return /26 words\. Two sentences\?/.test(n.textContent);
    })[0];
    assert.equal(long.querySelector('.wo-hand-tag').textContent, 'Gowers, Plain Words', 'the long sentence is Gowers’s, not Orwell’s');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
