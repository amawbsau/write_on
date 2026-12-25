'use strict';

// What making a channel copy, changing a draft's channel and leaving a group store (stream #188,
// app-split step 6 part 17: src/channels-ui.js): the stored drafts, byte for byte, with the clock
// held. Written on the code as it stood in app.js, before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var NOW = 1800000000000;

function draft(id, types, meta) {
  var words = { h1: 'Retrofit that pays', p: 'Our clients see 75% lower bills.' };
  var blocks = types.map(function (type, i) { return { id: id + '-b' + i, type: type, variants: [words[type]], activeVariant: 0 }; });
  return { id: id, title: 'Retrofit that pays', updatedAt: 2, overflow: [{ id: 'o1', text: 'Set aside.', createdAt: 1 }], meta: meta, blocks: blocks };
}

var META = {
  clearWriting: true, brief: { oneThing: 'Retrofit pays for itself' }, folder: 'Clients', tags: ['retrofit'],
  experiments: [{ id: 'x1', belief: 'They will pay' }], overflowNotes: 'Ring them.'
};

async function run(docs, act) {
  var ctx = appDom.open({ drafts: docs, beforeParse: function (win) { win.Date.now = function () { return NOW; }; } });
  try {
    await appDom.settle(ctx);
    ctx.App.toggleLabDrawer(true);
    act(ctx);
    await appDom.settle(ctx);
    return ctx.win.localStorage.getItem(appDom.KEYS.docs);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function press(ctx, scope, label) {
  Array.from(byId(ctx, scope).querySelectorAll('button')).filter(function (b) { return b.textContent === label; })[0].click();
}

var CASES = {
  'a channel copy of a draft that starts with its title': [[draft('doc-a', ['h1', 'p'], META)], function (ctx) {
    press(ctx, 'channelsMake', '+ LinkedIn post');
  }],
  'a channel copy made from Source, of a draft with no title paragraph': [[draft('doc-a', ['p'], META)], function (ctx) {
    byId(ctx, 'sourceToggleBtn').click();
    press(ctx, 'channelsMake', '+ Email');
  }],
  'another channel chosen': [[draft('doc-a', ['h1', 'p'], META)], function (ctx) {
    var pick = byId(ctx, 'channelsThisSelect');
    pick.value = 'web';
    pick.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  }],
  'a group left': [[draft('doc-a', ['h1', 'p'], Object.assign({ sibling: { group: 'g-1', channel: 'web' } }, META))], function (ctx) {
    byId(ctx, 'channelsLeaveBtn').click();
  }]
};

var STORED = {
  'a channel copy of a draft that starts with its title':
    '{"activeDocId":"doc_mywpiww0_5","docs":[{"id":"doc_mywpiww0_5","title":"Retrofit that pays · LinkedIn post","updatedAt":1800000000000,"filePath":null,"blocks":[{"id":"blk_mywpiww0_6","type":"h1","ghosted":false,"variants":["Retrofit that pays · LinkedIn post"],"activeVariant":0},{"id":"blk_mywpiww0_3","type":"p","ghosted":false,"variants":["Our clients see 75% lower bills."],"activeVariant":0}],"overflow":[{"id":"ov_mywpiww0_4","text":"Set aside.","createdAt":1800000000001}],"meta":{"targetWords":0,"botOptions":{},"overflowNotes":"Ring them.","images":{},"ghostPost":null,"sessionStats":{"drafted":0,"ghosted":0,"settled":0},"historySnapshots":[],"brief":{"audience":"","audienceOwn":"","awareness":"","problem":"","oneThing":"Retrofit pays for itself","proof":"","callToAction":"","tone":""},"clearWriting":true,"folder":"Clients","tags":["retrofit"],"sibling":{"group":"g-doc-a","channel":"linkedin"}},"createdAt":1800000000000,"editedAt":1800000000000},{"id":"doc-a","title":"Retrofit that pays","updatedAt":2,"overflow":[{"id":"o1","text":"Set aside.","createdAt":1}],"meta":{"clearWriting":true,"brief":{"oneThing":"Retrofit pays for itself"},"folder":"Clients","tags":["retrofit"],"experiments":[{"id":"x1","belief":"They will pay"}],"overflowNotes":"Ring them.","targetWords":0,"botOptions":{},"images":{},"sessionStats":{"drafted":0,"ghosted":0,"settled":0},"historySnapshots":[{"id":"hist_mywpiww0_1","label":"Initial draft","timestamp":1800000000000,"words":9,"blocksJson":"[{\\"id\\":\\"doc-a-b0\\",\\"type\\":\\"h1\\",\\"variants\\":[\\"Retrofit that pays\\"],\\"activeVariant\\":0},{\\"id\\":\\"doc-a-b1\\",\\"type\\":\\"p\\",\\"variants\\":[\\"Our clients see 75% lower bills.\\"],\\"activeVariant\\":0}]"}],"sibling":{"group":"g-doc-a","channel":""}},"blocks":[{"id":"doc-a-b0","type":"h1","variants":["Retrofit that pays"],"activeVariant":0},{"id":"doc-a-b1","type":"p","variants":["Our clients see 75% lower bills."],"activeVariant":0}],"editedAt":2}]}',
  'a channel copy made from Source, of a draft with no title paragraph':
    '{"activeDocId":"doc_mywpiww0_6","docs":[{"id":"doc_mywpiww0_6","title":"Retrofit that pays · Email","updatedAt":1800000000000,"filePath":null,"blocks":[{"id":"blk_mywpiww0_4","type":"p","ghosted":false,"variants":["Our clients see 75% lower bills."],"activeVariant":0}],"overflow":[{"id":"ov_mywpiww0_5","text":"Set aside.","createdAt":1800000000001}],"meta":{"targetWords":0,"botOptions":{},"overflowNotes":"Ring them.","images":{},"ghostPost":null,"sessionStats":{"drafted":0,"ghosted":0,"settled":0},"historySnapshots":[],"brief":{"audience":"","audienceOwn":"","awareness":"","problem":"","oneThing":"Retrofit pays for itself","proof":"","callToAction":"","tone":""},"clearWriting":true,"folder":"Clients","tags":["retrofit"],"sibling":{"group":"g-doc-a","channel":"email"}},"createdAt":1800000000000,"editedAt":1800000000000},{"id":"doc-a","title":"Retrofit that pays","updatedAt":1800000000000,"filePath":null,"blocks":[{"id":"blk_mywpiww0_2","type":"p","ghosted":false,"variants":["Our clients see 75% lower bills."],"activeVariant":0}],"overflow":[{"id":"ov_mywpiww0_3","text":"Set aside.","createdAt":1800000000001}],"meta":{"targetWords":0,"botOptions":{},"overflowNotes":"Ring them.","images":{},"ghostPost":null,"sessionStats":{"drafted":0,"ghosted":0,"settled":0},"historySnapshots":[],"brief":{"audience":"","audienceOwn":"","awareness":"","problem":"","oneThing":"Retrofit pays for itself","proof":"","callToAction":"","tone":""},"clearWriting":true,"folder":"Clients","tags":["retrofit"],"experiments":[{"id":"x1","belief":"They will pay","test":"","measure":"","decide":"","result":""}],"sibling":{"group":"g-doc-a","channel":""}},"editedAt":2}]}',
  'another channel chosen':
    '{"activeDocId":"doc-a","docs":[{"id":"doc-a","title":"Retrofit that pays","updatedAt":1800000000000,"overflow":[{"id":"o1","text":"Set aside.","createdAt":1}],"meta":{"clearWriting":true,"brief":{"oneThing":"Retrofit pays for itself"},"folder":"Clients","tags":["retrofit"],"experiments":[{"id":"x1","belief":"They will pay"}],"overflowNotes":"Ring them.","targetWords":0,"botOptions":{},"images":{},"sessionStats":{"drafted":0,"ghosted":0,"settled":0},"historySnapshots":[{"id":"hist_mywpiww0_1","label":"Initial draft","timestamp":1800000000000,"words":9,"blocksJson":"[{\\"id\\":\\"doc-a-b0\\",\\"type\\":\\"h1\\",\\"variants\\":[\\"Retrofit that pays\\"],\\"activeVariant\\":0},{\\"id\\":\\"doc-a-b1\\",\\"type\\":\\"p\\",\\"variants\\":[\\"Our clients see 75% lower bills.\\"],\\"activeVariant\\":0}]"}],"sibling":{"group":"g-doc-a","channel":"web"}},"blocks":[{"id":"doc-a-b0","type":"h1","variants":["Retrofit that pays"],"activeVariant":0},{"id":"doc-a-b1","type":"p","variants":["Our clients see 75% lower bills."],"activeVariant":0}],"editedAt":2}]}',
  'a group left':
    '{"activeDocId":"doc-a","docs":[{"id":"doc-a","title":"Retrofit that pays","updatedAt":1800000000000,"overflow":[{"id":"o1","text":"Set aside.","createdAt":1}],"meta":{"clearWriting":true,"brief":{"oneThing":"Retrofit pays for itself"},"folder":"Clients","tags":["retrofit"],"experiments":[{"id":"x1","belief":"They will pay"}],"overflowNotes":"Ring them.","targetWords":0,"botOptions":{},"images":{},"sessionStats":{"drafted":0,"ghosted":0,"settled":0},"historySnapshots":[{"id":"hist_mywpiww0_1","label":"Initial draft","timestamp":1800000000000,"words":9,"blocksJson":"[{\\"id\\":\\"doc-a-b0\\",\\"type\\":\\"h1\\",\\"variants\\":[\\"Retrofit that pays\\"],\\"activeVariant\\":0},{\\"id\\":\\"doc-a-b1\\",\\"type\\":\\"p\\",\\"variants\\":[\\"Our clients see 75% lower bills.\\"],\\"activeVariant\\":0}]"}]},"blocks":[{"id":"doc-a-b0","type":"h1","variants":["Retrofit that pays"],"activeVariant":0},{"id":"doc-a-b1","type":"p","variants":["Our clients see 75% lower bills."],"activeVariant":0}],"editedAt":2}]}'
};

Object.keys(CASES).forEach(function (name) {
  test('stored byte for byte: ' + name, async function () {
    var got = await run(CASES[name][0], CASES[name][1]);
    assert.equal(got, STORED[name]);
  });
});
