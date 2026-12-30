'use strict';

// One idea, many channels is cut (stream #420, removal 7; docs/CUT.md), in jsdom: the Lab has no
// Channels section, a channel copy made before is an ordinary draft, and its link to the others
// (meta.sibling, ADR 0022) is carried untouched.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

// As stored before the cut; a field and a channel the app never knew are carried too.
var LINK = { group: 'g-doc-a', channel: 'linkedin', later: 1 };
var ON = { clearWriting: true, brief: { oneThing: 'Retrofit pays for itself' } };

function draft(id, title, text, sibling) {
  return {
    id: id, title: title, updatedAt: 2, overflow: [],
    meta: Object.assign({ sibling: sibling }, ON),
    blocks: [{ id: id + '-b0', type: 'p', variants: [text], activeVariant: 0 }]
  };
}

function drafts() {
  return [
    draft('doc-b', 'Retrofit · LinkedIn post', 'Our clients see 75% lower bills.', LINK),
    draft('doc-a', 'Retrofit', 'Our clients see 80% lower bills.', { group: 'g-doc-a', channel: '' })
  ];
}

async function stored(ctx) {
  await appDom.settle(ctx);
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs;
}

function plain(v) {
  return JSON.parse(JSON.stringify(v)); // out of the page's realm
}

test('the Lab has no Channels section, and a channel copy is an ordinary draft in the Library', async function () {
  var ctx = appDom.open({ drafts: drafts() });
  try {
    ctx.App.toggleLabDrawer(true);
    assert.equal(byId(ctx, 'labChannels'), null);
    assert.equal(ctx.doc.querySelector('[id^="channels"]'), null);
    assert.equal(ctx.win.WriteOnChannels, undefined);
    byId(ctx, 'draftsMenuBtn').click();
    assert.match(byId(ctx, 'draftsList').textContent, /Retrofit · LinkedIn post/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('its link stays through a trip to Source view and back, with the words changed there', async function () {
  var ctx = appDom.open({ drafts: drafts() });
  try {
    byId(ctx, 'sourceToggleBtn').click();
    var source = byId(ctx, 'sourceTextarea');
    assert.match(source.value, /75% lower/);
    assert.doesNotMatch(source.value, /sibling|g-doc-a/, 'the link is not in the text');
    source.value = source.value.replace('75%', '70%');
    source.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    byId(ctx, 'sourceToggleBtn').click();
    assert.deepEqual(plain(ctx.App.getDoc().meta.sibling), LINK);
    var docs = await stored(ctx);
    assert.match(JSON.stringify(docs[0].blocks), /70% lower/);
    assert.deepEqual(docs[0].meta.sibling, LINK);
    assert.deepEqual(docs[1].meta.sibling, { group: 'g-doc-a', channel: '' });
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
